import { runReadCode } from './read-code.js';
import { RouterActivity } from './activity.js';
import { AgentError, authorizationRequired, upstreamError, checkUpstreamResponse, upstreamDiagnostics, transientUpstreamRead } from './agent-errors.js';
import { initializeInventory, syncProjects, setDefaults, purgeConnection } from './discovery.js';
import { CATALOG, permissions, validatePermissions, validateWorkspacePermissions, validateConnectionPermissions, connectionPermissionEdits, operation, allowed, requirePermissions, prepareArguments, checkOwnership, resultOf, channelClient, regionSupports } from './permissions.js';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { webflowFetch, session, endpoint, regionOrigin } from './oauth.js';

export function parseSiteList(response) {
  checkUpstreamResponse(response);
  for (const item of response.content || []) {
    if (item.type !== 'text') continue;
    let parsed; try { parsed = JSON.parse(item.text); } catch { continue; }
    for (const block of Array.isArray(parsed) ? parsed : [parsed]) {
      if (block.action !== 'list_sites') continue;
      if (block.error || !Array.isArray(block.result?.sites)) throw new Error('Webflow rejected the site listing');
      return { sites: block.result.sites.map(s => {
        if (typeof s.id !== 'string' || typeof s.displayName !== 'string') throw new Error('Unexpected site response');
        return { id: s.id, name: s.displayName, shortName: s.shortName || '', workspaceId: s.workspaceId || null, ...(s.workspaceName || s.workspace?.displayName || s.workspace?.name ? { workspaceName:s.workspaceName || s.workspace?.displayName || s.workspace?.name } : {}) };
      }), pagination: block.result.pagination || {} };
    }
  }
  throw new Error('Unrecognized Webflow site response; no data released');
}

export async function listAuthorizedSites(client, identity) {
  const sites = []; let offset = 0;
  for (let page = 0; page < 100; page++) {
    const result = parseSiteList(await client.callTool({ name: 'data_sites_read_tool', arguments: {
      ...identity, actions: [{ label: 'Read authorized sites', list_sites: { detail: 'summary', limit: 100, offset } }]
    } }));
    sites.push(...result.sites);
    if (!result.pagination.hasMore) return sites;
    if (!result.sites.length) throw new Error('Invalid pagination');
    offset += result.sites.length;
  }
  throw new Error('Site listing exceeded pagination limit');
}

export async function openUpstream(provider) {
  const client = new Client({ name: 'mcp-router', version: '0.7.4' });
  const transport = new StreamableHTTPClientTransport(new URL(provider.serverUrl || endpoint()), {
    authProvider: provider, fetch: webflowFetch(provider.region),
    reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1000, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1 }
  });
  try {
    await client.connect(transport);
    const identity = { agent_id: `router|local-poc|${randomUUID().slice(0, 6)}`, session_id: 'start', context: 'The local MCP Router is connecting to Webflow using the user-selected connection and authorization channel.' };
    const guide = await client.callTool({ name: 'webflow_guide_tool', arguments: identity });
    checkUpstreamResponse(guide);
    const session = JSON.stringify(guide).match(/ses_[A-Za-z0-9]+/);
    if (!session) throw new Error('Webflow did not issue a session');
    identity.session_id = session[0];
    const guideText = guide.content.filter(block => block.type === 'text').map(block => block.text).join('\n');
    const categories = new Set(Array.from(guideText.matchAll(/^---- ([a-z_]+):/gm), match => match[1]));
    const categoryGuides = new Map();
    async function categoryGuide(category) {
      if (!categories.has(category)) throw new Error('Guide category unavailable on this channel');
      if (!categoryGuides.has(category)) {
        const result = checkUpstreamResponse(await client.callTool({name:'webflow_guide_tool', arguments:{...identity,categories:[category]}}));
        categoryGuides.set(category,result);
      }
      return categoryGuides.get(category);
    }
    return {
      call: async (name, args) => checkUpstreamResponse(await client.callTool({ name, arguments: { ...args, ...identity } })),
      guide, categoryGuide,
      instructions: client.getInstructions(),
      async listTools() {
        const tools = [], cursors = new Set(); let cursor;
        for (let page = 0; page < 100; page++) {
          const result = await client.listTools(cursor ? { cursor } : {});
          tools.push(...result.tools);
          if (!result.nextCursor) return tools;
          if (cursors.has(result.nextCursor)) throw new Error('Invalid tool pagination');
          cursor = result.nextCursor; cursors.add(cursor);
        }
        throw new Error('Tool discovery incomplete');
      },
      listSites: () => listAuthorizedSites(client, identity),
      close: () => client.close()
    };
  } catch (error) { await client.close().catch(() => {}); throw error; }
}

export class Router {
  constructor(store, oauth, { open = openUpstream, confirmAction } = {}) {
    this.store = store; this.oauth = oauth; this.open = open;
    this.confirmAction = confirmAction;
    this.locks = new Map(); this.preparations = new Map();
    this.inventoryRetries = new Map();
    initializeInventory(store);
    this.activity = new RouterActivity(store);
  }
  async resyncDueProjects(now = Date.now()) {
    // Check eligibility again under the connection lock in sites().
    for (const c of Object.values(this.store.data.connections)) {
      for (const channel of ['stable', 'beta']) {
        if (this.locks.has(c.id)) continue;
        await this.sites(c.id, { channel, automatic: true, now }).catch(() => {});
      }
    }
    for (const key of this.inventoryRetries.keys()) {
      if (!this.store.data.connections[key.split(':')[0]]) this.inventoryRetries.delete(key);
    }
  }
  startProjectResync() {
    if (this.inventoryTimer) return;
    const tick = () => {
      if (this.inventoryRunning) return;
      this.inventoryRunning = this.resyncDueProjects().catch(() => {}).finally(() => { this.inventoryRunning = null; });
    };
    this.inventoryTimer = setInterval(tick, 60_000);
    this.inventoryTimer.unref();
    tick();
  }
  stopProjectResync() {
    clearInterval(this.inventoryTimer);
    this.inventoryTimer = null;
  }
  reorderConnections(ids) {
    const existing=Object.values(this.store.data.connections).filter(c=>!c.deletedAt).map(c=>c.id);
    if(!Array.isArray(ids)||ids.length!==existing.length||new Set(ids).size!==ids.length||ids.some(id=>!existing.includes(id)))throw new Error('Connections changed. Reopen the order dialog and try again.');
    this.store.data.settings.connectionOrder=[...ids];
    this.store.audit('connection_order_saved');
  }
  setDefaultChannel(channel) { endpoint(channel); this.store.data.settings.defaultChannel=channel; this.store.audit('default_channel_saved',{channel}); }
  setReadCodeEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Invalid settings');
    this.store.data.settings.readCodeEnabled = enabled;
    this.store.data.settings.readCodeRevision = (this.store.data.settings.readCodeRevision || 0) + 1;
    this.store.audit('read_code_setting_saved', { enabled });
  }
  setDisabledProjectDiscovery(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Invalid settings');
    this.store.data.settings.discoverDisabledProjects = enabled;
    this.store.audit('disabled_project_discovery_saved', { enabled });
  }
  setDefaultPermissions(value) { setDefaults(this.store, value); }
  async serial(id, action) {
    const previous = this.locks.get(id) || Promise.resolve();
    const next = previous.catch(() => {}).then(action);
    this.locks.set(id, next);
    try { return await next; } finally { if (this.locks.get(id) === next) this.locks.delete(id); }
  }
  createConnection(name, region = 'us') {
    regionOrigin(region);
    const autoName = name === undefined || name === '';
    if (autoName) name = `Connection ${Object.keys(this.store.data.connections).length + 1}`;
    if (typeof name !== 'string' || !name.trim() || name.length > 60) throw new Error('Use a connection name of 1–60 characters');
    const id = randomUUID();
    this.store.data.connections[id] = { id, name: name.trim(), namingPending: autoName, sourceName:null, nameOverride:autoName ? null : name.trim(), enabled: true, accessMode: 'managed', status: 'needs_authorization', sites: [], region };
    this.store.audit('connection_created', { connectionId: id }); return id;
  }
  setConnection(id, enabled) {
    if (typeof enabled !== 'boolean') throw new Error('enabled must be boolean');
    const c = this.store.connection(id);
    if (c.enabled !== enabled) c.accessRevision = (c.accessRevision || 0) + 1;
    c.enabled = enabled;
    this.store.audit('connection_toggled', { connectionId: id, enabled });
  }
  project(id, capability = 'site:read', recovery = false) {
    const p = Object.hasOwn(this.store.data.projects, id) ? this.store.data.projects[id] : null;
    if (!p || p.deletedAt || !p.enabled || !this.store.connection(p.connectionId).enabled) throw new AgentError('project_access_denied', 'Project access denied. Enable the project and its connection in MCP Router.');
    if (p.available === false && !recovery) throw authorizationRequired('Project is no longer available. Reauthorize if access should be restored; deleted sites cannot be recovered this way.');
    if (this.store.connection(p.connectionId).accessMode === 'direct') throw new AgentError('direct_mode_required', 'This connection uses Direct Webflow mode. Use list_direct_connections, get_direct_tools and call_direct_tool; managed project permissions do not apply.');
    if (capability) requirePermissions(p, [capability]);
    return p;
  }
  saveProject({ id = randomUUID(), name, connectionId, siteId, enabled = false, read = true, ...unknown }) {
    if (Object.keys(unknown).length || typeof name !== 'string' || !name.trim() || name.length > 80 || typeof enabled !== 'boolean' || typeof read !== 'boolean') throw new Error('Invalid project policy; writes are unsupported');
    const c = this.store.connection(connectionId);
    if (!c.sites.some(s => s.id === siteId)) throw new Error('Site is not in this connection’s verified site list');
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id)) throw new Error('Invalid project ID');
    if (this.store.data.projects[id]?.deletedAt) throw new Error('Restore the deleted project before editing it');
    this.store.data.projects[id] = { id, name: name.trim(), connectionId, siteId, enabled, read };
    this.store.audit('project_policy_saved', { projectId: id, enabled, read }); return id;
  }
  edit(kind, id, updates) {
    if (!['connections', 'projects'].includes(kind) || !Object.hasOwn(this.store.data[kind], id)) throw new Error('Unknown item');
    const item = this.store.data[kind][id];
    if (item.deletedAt) throw new Error('Item is deleted');
    const allowed = kind === 'projects' ? ['name', 'enabled', 'read', 'permissions', 'useDefaultName', 'favourite', 'channel'] : ['name', 'useDefaultName', 'dismissNaming', 'workspacePermissions', 'connectionPermissions', 'permissionEdits', 'accessMode'];
    if (!updates || Object.keys(updates).some(k => !allowed.includes(k))) throw new Error('Unsupported permission or field');
    if ('accessMode' in updates && !['managed', 'direct'].includes(updates.accessMode)) throw new Error('Invalid access mode');
    if ('channel' in updates && !(kind==='projects'?['inherit','stable','beta']:['stable','beta']).includes(updates.channel)) throw new Error('Invalid MCP channel');
    if ('name' in updates && (typeof updates.name !== 'string' || !updates.name.trim() || updates.name.length > 80)) throw new Error('Invalid name');
    if ('dismissNaming' in updates && updates.dismissNaming !== true) throw new Error('Invalid naming dismissal');
    if ('useDefaultName' in updates && typeof updates.useDefaultName !== 'boolean') throw new Error('Invalid name mode');
    if (updates.useDefaultName && 'name' in updates) throw new Error('Choose default name or override');
    for (const key of ['enabled', 'read', 'favourite']) if (key in updates && typeof updates[key] !== 'boolean') throw new Error('Invalid permission');
    if ('permissions' in updates) { updates.permissions = validatePermissions(updates.permissions); updates.read = !!updates.permissions['site:read']; }
    else if ('read' in updates && item.permissions) updates.permissions = { ...item.permissions, 'site:read': updates.read };
    if ('connectionPermissions' in updates) updates.connectionPermissions=validateConnectionPermissions(updates.connectionPermissions);
    if ('workspacePermissions' in updates) updates.workspacePermissions=validateWorkspacePermissions(updates.workspacePermissions,item.sites||[]);
    if ('permissionEdits' in updates) {
      if ('workspacePermissions' in updates || 'connectionPermissions' in updates) throw new Error('Choose one permission update format');
      Object.assign(updates, connectionPermissionEdits(item, updates.permissionEdits));
      delete updates.permissionEdits;
    }
    if (kind === 'projects' && ('permissions' in updates || 'read' in updates || updates.enabled === true)) item.usesDefaultPermissions = false;
    if ('name' in updates) { item.nameOverride = updates.name.trim(); if (kind === 'projects') item.sourceName ||= item.name; }
    if (updates.useDefaultName && kind === 'connections' && !item.sourceName) throw new Error('Webflow has not provided a workspace name');
    if (updates.useDefaultName) { item.nameOverride = null; item.name = item.sourceName || item.name; }
    if (kind === 'connections' && ('name' in updates || updates.useDefaultName || updates.dismissNaming)) item.namingPending = false;
    delete updates.dismissNaming;
    delete updates.useDefaultName;
    if ('accessMode' in updates && updates.accessMode !== (item.accessMode || 'managed')) {
      item.accessRevision = (item.accessRevision || 0) + 1;
      for (const [key, proof] of this.preparations) if (this.store.data.projects[proof.projectId]?.connectionId === id) this.preparations.delete(key);
    }
    Object.assign(item, updates, 'name' in updates ? { name: updates.name.trim() } : {});
    this.store.audit('item_edited', { kind, id });
  }
  remove(kind, id) {
    if (kind === 'projects') throw new Error('Projects are managed by connection discovery and cannot be deleted');
    if (!['connections', 'projects'].includes(kind) || !Object.hasOwn(this.store.data[kind], id)) throw new Error('Unknown item');
    purgeConnection(this.store,id);
    this.activity.forgetConnection(id);
    this.store.audit('connection_deleted_permanently', {id});
  }
  restore() { throw new Error('Deleted connections cannot be restored'); }
  async sites(id, { refresh = false, channel = this.store.data.settings.defaultChannel || 'stable', automatic = false, afterAuthorization = false, ownerInitiated = false, now = Date.now(), onDispatch } = {}) {
    return this.serial(id, async () => {
      const key = `${id}:${channel}`;
      let inventoryFresh = false;
      if (automatic) {
        const connection = this.store.data.connections[id];
        const grant = channel === 'stable' ? connection : connection?.beta;
        const retry = this.inventoryRetries.get(key);
        if (!connection?.enabled || connection.deletedAt || !grant?.tokens ||
            connection.pending || connection.beta?.pending) return;
        if (retry && retry.lastChecked !== grant.lastChecked) this.inventoryRetries.delete(key);
        else if (retry && now < retry.nextAttempt) return;
        const checked = Date.parse(grant.lastChecked);
        inventoryFresh = grant.status === 'connected' && !grant.inventoryPending && Number.isFinite(checked) && now - checked < 60 * 60_000;
        const expires = Date.parse(grant.expiresAt);
        refresh = !!grant.tokens.refresh_token && Number.isFinite(expires) && expires <= now + 5 * 60_000;
        if (inventoryFresh && !refresh) return;
      }
      const c = this.store.connection(id), auth=session(this.store,id,channel);
      if (!c.enabled && !afterAuthorization && !ownerInitiated) throw new AgentError('project_access_denied', 'Connection disabled. Enable it in MCP Router.');
      if (!auth.tokens) throw authorizationRequired();
      let client;
      try {
        if (refresh) await this.oauth.refresh(id,channel);
        if (automatic && inventoryFresh) {
          this.inventoryRetries.delete(key);
          return;
        }
        onDispatch?.();
        client = await this.open(this.oauth.provider(id,false,channel));
        const sites = await client.listSites();
        if ((!c.enabled && !afterAuthorization && !ownerInitiated) || c.deletedAt) throw new Error('Connection was disabled during the request');
        if(channel==='stable')c.stableSites=sites; else {c.stableSites ||= c.sites || []; auth.sites=sites;}
        c.sites=[...new Map([...(c.stableSites||[]),...(c.beta?.sites||[])].map(s=>[s.id,s])).values()];
        auth.lastChecked=new Date().toISOString(); auth.inventoryPending=false; auth.status='connected'; auth.lastError=null; auth.status = 'connected'; c.lastError = null;
        syncProjects(this.store, id);
        this.inventoryRetries.delete(key);
        this.store.audit('connection_read_succeeded', { connectionId: id, siteCount: sites.length });
        return sites;
      } catch (error) {
        if (automatic) {
          const failures = Math.min((this.inventoryRetries.get(key)?.failures || 0) + 1, 8);
          this.inventoryRetries.set(key, { failures, lastChecked: auth.lastChecked,
            nextAttempt: Date.now() + Math.min(60_000 * 2 ** (failures - 1), 15 * 60_000) });
        }
        auth.status = 'check_failed';
        c.lastError = upstreamError(error).feedback.code === 'reauthorization_required'
          ? 'Webflow authorization is required for this channel.'
          : 'Connection check failed. Retry later; reauthorization is not confirmed.';
        const category = ['InvalidGrantError', 'InvalidClientError', 'UnauthorizedError', 'StreamableHTTPError', 'InvalidScopeError'].includes(error.constructor?.name) ? error.constructor.name : 'upstream_or_transport_error';
        this.store.audit('connection_read_failed', { connectionId: id, channel, category });
        throw upstreamError(error);
      } finally { await client?.close().catch(() => {}); }
    });
  }
  async verify(ids) {
    if (!Array.isArray(ids) || ids.length !== 2 || new Set(ids).size !== 2) throw new Error('Select exactly two different connections');
    const [a, b] = ids.map(id => this.store.connection(id));
    if (!a.client?.client_id || !b.client?.client_id || a.client.client_id === b.client.client_id) throw new Error('Two separate OAuth clients must be authorized first');
    const steps = [];
    for (const id of [a.id, b.id, a.id]) {
      try { await this.sites(id); steps.push({ connectionId: id, action: 'read_sites', passed: true }); }
      catch { steps.push({ connectionId: id, action: 'read_sites', passed: false }); }
    }
    const report = { checkedAt: new Date().toISOString(), independentClients: true, passed: steps.every(s => s.passed), steps,
      limitation: 'This checks current coexistence only. Refresh both connections and restart the daemon to test persistence and token rotation.' };
    this.store.audit('isolation_check', { passed: report.passed });
    return report;
  }
  channel(p) { return p.channel && p.channel!=='inherit' ? p.channel : this.store.data.settings.defaultChannel || 'stable'; }
  async agentContext() {
    const projects = await this.call('list_projects');
    const contexts = [];
    for (const project of projects) {
      if (!project.capabilities.includes('agent_instructions:read')) continue;
      try {
        const policy = JSON.stringify([this.project(project.id,null),this.channel(this.project(project.id,null))]);
        contexts.push({policy,context:await this.extendedCall('get_project_guidance', { projectId: project.id })});
      }
      catch { /* A failed grant must never fall back to another connection or cached guidance. */ }
    }
    // A project may be revoked while metadata for a later project is being fetched.
    return { contexts:contexts.filter(({policy,context})=>{
      try {
        const p=this.project(context.projectId,null);
        return policy===JSON.stringify([p,this.channel(p)]) && !!session(this.store,p.connectionId,this.channel(p)).tokens;
      } catch { return false; }
    }).map(({context})=>context) };
  }
  // Owner dashboard diagnostic only; never expose this through MCP tool dispatch.
  async testProject(args) {
    if (Object.keys(args).length !== 1 || typeof args.projectId !== 'string') throw new Error('Invalid test arguments');
    const check = () => {
      const p = this.store.data.projects[args.projectId];
      if (!p || p.deletedAt || p.available === false || !permissions(p)['site:read']) throw new Error('Project access denied');
      const c = this.store.connection(p.connectionId);
      if (!c.enabled || c.deletedAt) throw new Error('Connection disabled');
      if (!session(this.store, p.connectionId, this.channel(p)).tokens) throw authorizationRequired();
      return p;
    };
    const p = structuredClone(check());
    const channel = this.channel(p);
    const signature = project => JSON.stringify([project.connectionId, project.siteId, this.channel(project), permissions(project)]);
    const initial = signature(p);
    const sites = await this.sites(p.connectionId, { channel });
    const current = check();
    if (signature(current) !== initial) throw new Error('Project policy changed during test');
    const site = sites.find(site => site.id === p.siteId);
    if (!site) throw authorizationRequired('Project site is no longer authorized. Reconnect and include this project.');
    this.store.audit('project_connection_test', { projectId: p.id, connectionId: p.connectionId });
    return site;
  }

  async extendedCall(name,args) {
    const fields={get_project_guidance:['projectId','categories'],get_project_operations:['projectId','operationId'],prepare_project:['projectId','categories'],read_webflow:['projectId','operationId','params','pageId'],write_webflow:['projectId','operationId','params','pageId','preparationId']}[name];
    if(Object.keys(args).some(k=>!fields.includes(k)) || typeof args.projectId!=='string')throw new Error('Invalid arguments');
    if (args.categories !== undefined && (!Array.isArray(args.categories) || args.categories.length > 20 || args.categories.some(category => typeof category !== 'string' || !/^[a-z_]{1,32}$/.test(category)))) throw new Error('Invalid guide categories');
    const p=structuredClone(this.project(args.projectId,null));
    const workspacePolicy=()=>{
      const c=this.store.connection(p.connectionId),channel=this.channel(p);
      const sites=channel==='beta'?c.beta?.sites:(c.stableSites||c.sites);
      const workspaceId=sites?.find(site=>site.id===p.siteId)?.workspaceId;
      return {accessRevision:c.accessRevision||0,connectionPermissions:c.connectionPermissions||{},workspaceId,permissions:workspaceId&&Object.hasOwn(c.workspacePermissions||{},workspaceId)?c.workspacePermissions[workspaceId]:{}};
    };
    const signature=()=>JSON.stringify([this.project(p.id,null),this.channel(p),workspacePolicy()]);
    const initial=signature();
    const recheck=()=>{if(signature()!==initial)throw new Error('Project policy changed during request');};
    const region=this.store.connection(p.connectionId).region;
    const available=op=>(!op.channels || op.channels.includes(this.channel(p))) && regionSupports(op,region);
    const selectedOperation=id=>{const op=operation(id,this.channel(p));if(!regionSupports(op,region))throw new AgentError('region_unsupported','Webflow Analyze, Optimize and AEO are not available for workspaces hosted in the EU. Do not retry or treat this as missing permissions.');if(!available(op))throw new Error('Operation unavailable on the selected MCP channel');return op;};
    const requireOperation=op=>{
      if(op.scope==='connection') {
        if(workspacePolicy().connectionPermissions[op.permission]!==true)throw new AgentError('router_permission_denied','Open Connection permissions and enable the required action under Discovery and app creation.');
        requirePermissions(p,op.extraPermissions);
      }else if(op.scope==='workspace') {
        const policy = workspacePolicy();
        if (!policy.workspaceId) throw new AgentError('router_permission_denied', 'Webflow has not identified a workspace for this project on the selected channel. Use site operations for this project.');
        if(policy.permissions[op.permission]!==true)throw new AgentError('router_permission_denied',`Open Connection permissions and enable the required ${op.title} permission under Workspace actions for this workspace.`);
        requirePermissions(p,op.extraPermissions);
      }else requirePermissions(p,[op.permission,...op.extraPermissions]);
    };
    if(name==='get_project_operations') {
      const operations=CATALOG.filter(op=>available(op)&&allowed(p,op,workspacePolicy().permissions,workspacePolicy().connectionPermissions));
      if(args.operationId){const op=selectedOperation(args.operationId);requireOperation(op);return {...op,notes:'Site IDs are selected by the router. Supply pageId separately for page tools. Workspace operations can affect every site in the workspace and require an explicit grant for that workspace in Connection permissions. Discovery and standalone app creation require separate grants for this connection. Standalone creation can deploy to a new site and has no workspace selector. Read project instructions with prepare_project before writes.'};}
      return operations.map(({id,title,mode,permission,extraPermissions,page,scope})=>({id,area:title,mode,permission,extraPermissions,requiresPageId:page,...(scope?{scope,...(scope==='workspace'?{workspaceId:workspacePolicy().workspaceId}:{})}:{})}));
    }
    if(['prepare_project','get_project_guidance'].includes(name))requirePermissions(p,['agent_instructions:read']);
    const op=['prepare_project','get_project_guidance'].includes(name)?null:selectedOperation(args.operationId);
    if(op) {
      requireOperation(op);
      if((name==='read_webflow' && op.mode!=='read') || (name==='write_webflow' && op.mode==='read'))throw new Error(`Wrong execution tool. Use ${op.mode==='read'?'read_webflow':'write_webflow'} for this operation.`);
    }
    const prepared=op?prepareArguments(op,args.params||{},p.siteId,args.pageId):null;
    if (op && (prepared.value.locale_id !== undefined || prepared.value.locale_tag !== undefined)) {
      if (op.id === 'data_element_tool.set_image_asset') requirePermissions(p, ['localization:write']);
      if (op.tool === 'audit_tools') requirePermissions(p, ['localization:read']);
    }
    if(op?.scope==='workspace'&&prepared.value.workspace_id!==workspacePolicy().workspaceId)throw new Error('Resource does not belong to this project');
    return this.serial(p.connectionId,async()=>{
      recheck();let client, finishActivity, stage='upstream_connect';
      // Only preparation/guidance reads are retried, never project operations.
      const read = async (nextStage, fn) => {
        stage=nextStage;
        try { return await fn(); } catch(error) {
          if(op || !transientUpstreamRead(error))throw error;
          this.store.audit('preparation_read_retry',{projectId:p.id,operationId:name,stage,...upstreamDiagnostics(error)});
          await new Promise(resolve=>setTimeout(resolve,250));
          recheck();
          return fn();
        }
      };
      try {
        const channel=this.channel(p);
        if(!session(this.store,p.connectionId,channel).tokens)throw authorizationRequired();
        finishActivity = this.activity.begin(p.connectionId, p.id);
        client=channelClient(await read('upstream_connect',()=>this.open(this.oauth.provider(p.connectionId,false,channel))),channel);
        stage='project_authorization';
        if(channel==='beta' && !(await client.listSites()).some(s=>s.id===p.siteId))throw authorizationRequired('Project is not authorized on Beta. Reconnect and include this project.');
        let guidance;
        if(name==='get_project_guidance' || name==='prepare_project') {
          const permitted = CATALOG.filter(candidate=>available(candidate)&&allowed(p,candidate,workspacePolicy().permissions,workspacePolicy().connectionPermissions));
          const tools = (await read('tool_discovery',()=>client.listTools?.()) || []).filter(tool=>permitted.some(candidate=>(candidate.channelTools?.[channel]||candidate.tool)===tool.name))
            .map(({name,title,description})=>({name,title,description,operationIds:permitted.filter(candidate=>(candidate.channelTools?.[channel]||candidate.tool)===name).map(candidate=>candidate.id)}));
          recheck();
          const categories = new Set(args.categories || []);
          if (client.categoryGuide && permitted.some(candidate => candidate.area === 'libraries')) categories.add('libraries');
          const categoryGuides = {};
          for (const category of categories) categoryGuides[category] = await read('category_guide',()=>client.categoryGuide(category));
          recheck();
          guidance={projectId:p.id,channel,instructions:client.instructions || '',tools,categoryGuides};
          if(name==='get_project_guidance') {
            finishActivity(true);
            this.store.save();
            return {...guidance,guide:client.guide};
          }
        }
        if(name==='prepare_project') {
          const instructions=[],skills=[];let offset=0;
          for(let page=0;page<100;page++) {
            const result=await read('instruction_search',async()=>resultOf(await client.call('data_agent_instructions_tool',{actions:[{label:'Read project instructions',search_instructions:{site_id:p.siteId,limit:100,offset}}]}),'search_instructions'));
            if(!Array.isArray(result.instructions))throw new Error('Instruction discovery failed');
            for(const rule of result.instructions.filter(x=>!x.isDraft && x.enabled!==false)) {
              if(typeof rule.path!=='string')throw new Error('Instruction path unavailable');
              // Only explicitly identified skills are deferred. Legacy/unknown kinds
              // and anything under rules/ remain mandatory to avoid hiding a rule.
              if(rule.kind==='skill' && !rule.path.startsWith('rules/')) {
                skills.push({path:rule.path,name:typeof rule.name==='string'?rule.name:rule.path,
                  description:typeof rule.description==='string'?rule.description:''});
                continue;
              }
              const content=await read('instruction_read',async()=>{
                const response=await client.call('data_agent_instructions_tool',{actions:[{label:'Read enabled instruction',read_instruction:{site_id:p.siteId,path:rule.path,resolve_references:false}}]});
                resultOf(response,'read_instruction');return response;
              });
              instructions.push({path:rule.path,content});
            }
            offset+=result.instructions.length;
            if(offset>=(result.pagination?.total??offset) && result.pagination?.hasMore!==true)break;
            if(!result.instructions.length||page===99)throw new Error('Instruction discovery incomplete');
          }
          recheck();const preparationId=randomUUID();
          for(const [id,v] of this.preparations)if(v.expires<Date.now())this.preparations.delete(id);
          this.preparations.set(preparationId,{projectId:p.id,policy:initial,expires:Date.now()+600000});
          finishActivity(true);
          this.store.save();
          return {preparationId,expiresInSeconds:600,upstream:guidance,guide:client.guide,instructions,skills,notice:'Read and follow all returned rules. Skills are an index, not loaded bodies. Before acting, select relevant skills (including references required by the rules), discover the data_agent_instructions_tool.read_instruction schema with get_project_operations, then fetch each selected path with read_webflow. Preparation does not verify that skills have been read. Webflow tool names and descriptions are upstream guidance; execute only permitted operation IDs through read_webflow/write_webflow using the router schema. This preparation is bound to the current project policy.'};
        }
        const requirePreparation = () => {
          if (op.mode === 'read') return;
          const proof=this.preparations.get(args.preparationId);
          if(!proof||proof.projectId!==p.id||proof.policy!==initial||proof.expires<Date.now())throw new Error('Run prepare_project and read its instructions before writing');
        };
        requirePreparation();
        stage='resource_ownership';
        const verified = {};
        const filterResponse=await checkOwnership(client,op,prepared.value,p.siteId,args.pageId,verified);
        if (op.id === 'data_site_restore_tool.restore_site_backup' || op.id === 'data_aeo_brand_presences_tool.archive_topic') {
          recheck();
          stage = 'owner_confirmation';
          if (!this.confirmAction) throw new AgentError('confirmation_required', 'This action requires confirmation in the MCP Router desktop app. No change was made.');
          const {backup_id, workspace_id, brand_presence_id, topic_id} = prepared.value;
          const approved = await this.confirmAction({
            action:op.action, project:p.name, siteId:p.siteId, backupId:backup_id, workspaceId:workspace_id,
            brandId:brand_presence_id, topicId:topic_id, ...verified
          });
          if (approved !== true) throw new AgentError('confirmation_declined', 'The user did not confirm this action. No change was made. Do not retry automatically.');
        }
        let verifyRecipients;
        if (op.id === 'data_libraries_tool.push_library_updates') {
          const recipients = prepared.value.site_ids;
          if (!recipients?.length || new Set(recipients).size !== recipients.length) throw new AgentError('invalid_arguments','Name each library push destination explicitly in site_ids.');
          const liveSites = await client.listSites();
          const workspace = liveSites.find(site => site.id === p.siteId)?.workspaceId;
          verifyRecipients = () => {
            for (const siteId of recipients) {
              const target = Object.values(this.store.data.projects).find(candidate => !candidate.deletedAt && candidate.connectionId === p.connectionId && candidate.siteId === siteId);
              if (!workspace || siteId === p.siteId || !target || !liveSites.some(site => site.id === siteId && site.workspaceId === workspace) || this.channel(target) !== channel) throw new Error('Resource does not belong to this project');
              this.project(target.id,'libraries:write');
            }
          };
          verifyRecipients();
        }
        recheck();
        requirePreparation();
        this.store.audit('operation_started',{projectId:p.id,operationId:op.id,mode:op.mode});
        stage='operation_call';
        const response=await client.call(op.tool,prepared.args);
        recheck();
        verifyRecipients?.();
        checkUpstreamResponse(response);
        const scopedResponse=filterResponse?filterResponse(response):response;
        finishActivity(true);
        this.store.audit('operation_completed',{projectId:p.id,operationId:op.id,mode:op.mode});
        return scopedResponse;
      } catch(error) {
        const safe=upstreamError(error);
        finishActivity?.(false);
        this.store.audit('operation_failed',{projectId:p.id,operationId:op?.id||name,stage,errorCode:safe.feedback.code,...upstreamDiagnostics(safe)});
        // Do not log or expose provider error payloads; they can include request content.
        if(['Operation permission denied','Resource does not belong to this project','Project policy changed during request','Run prepare_project and read its instructions before writing'].includes(error.message))throw error;
        throw new AgentError(safe.feedback.code,safe.message,{...safe.feedback,stage});
      } finally {await client?.close().catch(()=>{});}
    });
  }
  listDirectConnections() {
    return Object.values(this.store.data.connections)
      .filter(c => !c.deletedAt && c.enabled && c.accessMode === 'direct')
      .map(c => ({connectionId:c.id, name:c.name, accessMode:'direct', ...(c.region==='eu'?{region:'eu'}:{}),
        channels:['stable','beta'].map(channel=>({channel, authorized:!!(channel==='stable'?c:c.beta)?.tokens})),
        notice:'Webflow authorization determines access. Router project switches and project, workspace and account permission settings do not apply. This may include other sites and workspaces.'}));
  }
  async directCall(name, args) {
    return this.serial(args.connectionId, () => this.directCallLocked(name, args));
  }
  async directCallLocked(name, args) {
    const fields = name === 'get_direct_tools' ? ['connectionId','channel','toolName'] : ['connectionId','channel','toolName','arguments'];
    if (Object.keys(args).some(key=>!fields.includes(key)) || typeof args.connectionId !== 'string' || !['stable','beta'].includes(args.channel) || ('toolName' in args && (typeof args.toolName !== 'string' || !args.toolName)) ||
        (name === 'call_direct_tool' && (typeof args.toolName !== 'string' || !args.toolName || !args.arguments || typeof args.arguments !== 'object' || Array.isArray(args.arguments)))) throw new Error('Invalid arguments');
    const check = () => {
      const c = this.store.connection(args.connectionId);
      if (!c.enabled || c.accessMode !== 'direct') throw new AgentError('direct_access_denied','Direct Webflow access is not enabled for this connection. The user must choose its access mode in MCP Router.');
      if (!(args.channel === 'stable' ? c : c.beta)?.tokens) throw new AgentError('reauthorization_required','Webflow authorization is required for the selected MCP channel.',{nextStep:'Open this connection’s Reconnect Webflow menu in MCP Router and authorize the selected channel. Do not switch grants.'});
      return c.accessRevision || 0;
    };
    const revision = check();
    const recheck = () => { if (check() !== revision) throw new AgentError('connection_policy_changed','Connection access changed during the request. Discover tools again before continuing.'); };
    const finishActivity = this.activity.begin(args.connectionId);
    let client;
    try {
      client = await this.open(this.oauth.provider(args.connectionId, false, args.channel));
      recheck();
      const tools = await client.listTools();
      recheck();
      if (args.toolName && !tools.some(tool=>tool.name === args.toolName)) throw new AgentError('invalid_operation','This tool is not in the current Webflow tool list. Call get_direct_tools again.');
      if (name === 'get_direct_tools') {
        const result = {connectionId:args.connectionId, channel:args.channel, accessMode:'direct',
        ...(args.toolName ? {tool:tools.find(tool=>tool.name===args.toolName)} : {tools:tools.map(({name,title,description})=>({name,...(title?{title}:{}),...(description?{description}:{})}))}),
        instructions:client.instructions, guide:client.guide,
        notice:'Pass toolName to get_direct_tools to retrieve its full live input schema, then use call_direct_tool. The router supplies agent_id, session_id and context. Read Webflow guidance and use the instruction tools to load enabled project rules and relevant skills before work. No router project, workspace or account permission settings or ownership checks apply. Webflow authorization is the boundary. Never switch channels to bypass a failure; never automatically retry an ambiguous write.'};
        finishActivity(true);
        this.store.save();
        return result;
      }
      // Forward current upstream arguments without the managed catalog or project injection.
      // Webflow validates its live schema; identity fields remain controlled by openUpstream.
      recheck();
      this.store.audit('direct_operation_started',{connectionId:args.connectionId,channel:args.channel});
      const response = await client.call(args.toolName, args.arguments);
      recheck();
      checkUpstreamResponse(response);
      finishActivity(true);
      this.store.audit('direct_operation_completed',{connectionId:args.connectionId,channel:args.channel});
      return response;
    } catch (error) {
      const safe = upstreamError(error);
      finishActivity(false);
      this.store.audit('direct_operation_failed',{connectionId:args.connectionId,channel:args.channel,errorCode:safe.feedback.code});
      if (safe.feedback.code === 'reauthorization_required') throw new AgentError(safe.feedback.code,safe.feedback.message,{nextStep:'Open this connection’s Reconnect Webflow menu in MCP Router and authorize the selected channel. Do not switch grants or automatically replay a write.'});
      if (safe.feedback.code === 'upstream_failure') throw new AgentError('upstream_failure','Direct Webflow request failed.',{...upstreamDiagnostics(safe),nextStep:'Refresh the live schema with get_direct_tools and check the selected connection in MCP Router. Inspect whether a write completed before retrying; do not automatically replay it.'});
      if (safe.feedback.code === 'upstream_access_denied') throw new AgentError('upstream_access_denied','Webflow denied Direct access.',{nextStep:'Check the Webflow role and selected authorization. A denial does not prove reauthorization is needed. Do not switch grants.'});
      throw safe;
    } finally { await client?.close().catch(()=>{}); }
  }
  async call(name, args = {}) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Invalid arguments');
    if (name === 'list_direct_connections' && !Object.keys(args).length) return this.listDirectConnections();
    if (['get_direct_tools','call_direct_tool'].includes(name)) return this.directCall(name,args);
    if (name === 'request_reauthorization') {
      if (Object.keys(args).length !== 1 || typeof args.projectId !== 'string') throw new Error('Invalid arguments');
      const p = this.project(args.projectId, null, true);
      if (!this.requestAuthorization) throw new AgentError('reauthorization_unavailable', 'Open MCP Router and reconnect the selected grant.');
      return this.requestAuthorization(p.id, this.channel(p));
    }
    if (name === 'get_agent_context' && !Object.keys(args).length) return this.agentContext();
    if (name === 'list_projects') {
      if (Object.keys(args).some(key => key !== 'query') ||
          ('query' in args && (typeof args.query !== 'string' || !args.query.trim() || args.query.length > 80))) throw new Error('Invalid project search');
      const query = args.query?.trim().toLowerCase();
      const projects = Object.values(this.store.data.projects).filter(p => {
        const connection = this.store.data.connections[p.connectionId];
        return !p.deletedAt && (p.available !== false || p.enabled) && connection?.enabled && !connection.deletedAt &&
          (!query || p.name.toLowerCase().includes(query));
      });
      const region = p => this.store.connection(p.connectionId).region === 'eu' ? {region:'eu'} : {};
      const direct = projects.filter(p=>this.store.connection(p.connectionId).accessMode==='direct').map(p=>({id:p.id,name:p.name,...region(p),siteId:p.siteId,connectionId:p.connectionId,accessMode:'direct',capabilities:[],nextStep:'Use list_direct_connections, get_direct_tools and call_direct_tool. Saved project permissions and enable switches do not apply.'}));
      const managed = projects.filter(p=>this.store.connection(p.connectionId).accessMode!=='direct');
      const approved = managed.filter(p => p.enabled && Object.values(permissions(p)).some(Boolean))
        .map(p => ({ id:p.id, name:p.name, ...region(p), capabilities: Object.entries(permissions(p)).filter(([,v])=>v).map(([k])=>k) }));
      const disabled = query && this.store.data.settings.discoverDisabledProjects !== false
        ? managed.filter(p => !p.enabled).sort((a,b) => a.name.localeCompare(b.name)).slice(0, 20)
          .map(p => ({ name:p.name, status:'disabled', nextStep:'Ask the user to enable this project in MCP Router before accessing it.' }))
        : [];
      return [...approved, ...direct, ...disabled];
    }
    if (name === 'read_webflow_code') return runReadCode(this,args);
    if (['get_project_guidance','get_project_operations','prepare_project','read_webflow','write_webflow'].includes(name)) return this.extendedCall(name,args);
    if (name !== 'read_project_site' || Object.keys(args).length !== 1 || typeof args.projectId !== 'string') {
      this.store.audit('tool_denied'); throw new Error('Tool or arguments denied; this POC supports project site reads only');
    }
    const p = { ...this.project(args.projectId) };
    const channel=this.channel(p);
    let finishActivity;
    try {
      const sites = await this.sites(p.connectionId, { channel, onDispatch: () => { finishActivity = this.activity.begin(p.connectionId, p.id); } });
      const current = this.project(p.id);
      if (this.channel(current)!==channel || current.connectionId !== p.connectionId || current.siteId !== p.siteId) throw new Error('Project mapping changed during request');
      const site = sites.find(s => s.id === p.siteId);
      if (!site) throw authorizationRequired('Project site is no longer authorized. Reconnect and include this project.');
      finishActivity(true);
      this.store.audit('project_site_read', { projectId: p.id, connectionId: p.connectionId });
      return site;
    } catch (error) {
      if (finishActivity) {
        finishActivity(false);
        this.store.save();
      }
      throw error;
    }
  }
}

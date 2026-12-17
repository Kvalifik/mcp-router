import { AgentError, checkUpstreamResponse } from './agent-errors.js';
import fs from 'node:fs';
import Ajv from 'ajv';
import { checkProjectResources } from './project-resources.js';
export const CATALOG = JSON.parse(fs.readFileSync(new URL('./catalog.json', import.meta.url)));
export const PERMISSIONS = [...new Set(['site:read', ...CATALOG.filter(o=>!o.scope).flatMap(o => [o.permission, ...o.extraPermissions])])];
export const CONNECTION_PERMISSIONS = ['workspace_discovery:read','standalone_apps:write'];
export function validateConnectionPermissions(value) {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.entries(value).some(([k,v])=>!CONNECTION_PERMISSIONS.includes(k)||typeof v!=='boolean'))throw new Error('Invalid connection permissions');
  return {...value};
}
export const WORKSPACE_PERMISSIONS = ['workspace_members:read','workspace_members:write','workspace_members:delete','workspace_aeo:read','workspace_aeo:write','workspace_aeo:move','workspace_aeo:archive'];
export const GROUPS = [...new Map(CATALOG.filter(o=>!o.scope).map(o => [o.area, { area: o.area, title: o.title, modes: [...new Set(CATALOG.filter(x => x.area === o.area).map(x => x.mode))] }])).values()];
export function permissions(p) { return p.permissions || { 'site:read': !!p.read }; }
export function validatePermissions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.entries(value).some(([k,v]) => !PERMISSIONS.includes(k) || typeof v !== 'boolean')) throw new Error('Invalid project permissions');
  return { ...value };
}
const ajv = new Ajv({ strict: false, validateFormats: false, allErrors: false });
const validators = new WeakMap();
export function operation(id, channel='stable') { const op=CATALOG.find(o=>o.id===id); if(!op)throw new Error('Unknown operation');const {channelSchemas,...selected}=op;return {...selected,schema:channelSchemas?.[channel]||op.schema}; }
// Webflow lists these tools for EU workspaces, but Analyze, Optimize and AEO do
// not run there. Reject them rather than return empty data that looks real.
const EU_UNAVAILABLE = new Set(['data_analyze_tool','data_optimize_tool','data_aeo_tool','data_recommendations_tool','data_aeo_brand_presences_tool']);
export const regionSupports = (op, region = 'us') => region !== 'eu' || !EU_UNAVAILABLE.has(op.tool);
// Webflow may rename a tool on one channel. Calls keep the catalog's family name
// (operation IDs, grants and ownership checks) and resolve the upstream tool here.
export function upstreamTool(tool, args, channel) {
  const actions=Array.isArray(args?.actions)?args.actions:[];
  const names=new Set(actions.map(entry=>{
    const action=entry&&typeof entry==='object'?Object.keys(entry).find(key=>key!=='label'):undefined;
    return CATALOG.find(op=>op.tool===tool&&op.action===action)?.channelTools?.[channel]||tool;
  }));
  if(names.size>1)throw new Error('Actions must use one upstream tool');
  return names.size?[...names][0]:tool;
}
export function channelClient(client, channel) {
  return new Proxy(client,{get(target,key){
    if(key==='call')return (name,args)=>target.call(upstreamTool(name,args,channel),args);
    const value=target[key];return typeof value==='function'?value.bind(target):value;
  }});
}
export function allowed(p,op,workspace={},connection={}) { const grants=permissions(p);return (op.scope==='connection'?connection[op.permission]===true:op.scope==='workspace'?workspace[op.permission]===true:grants[op.permission]===true)&&op.extraPermissions.every(key=>grants[key]===true); }
export function validateWorkspacePermissions(value, sites) {
  if(!value || typeof value!=='object'||Array.isArray(value))throw new Error('Invalid workspace permissions');
  const known=new Set(sites.map(s=>s.workspaceId).filter(Boolean));
  for(const [workspace,grants] of Object.entries(value)) {
    if(!known.has(workspace)||['__proto__','constructor','prototype'].includes(workspace)||!grants||typeof grants!=='object'||Array.isArray(grants)||Object.entries(grants).some(([key,v])=>!WORKSPACE_PERMISSIONS.includes(key)||typeof v!=='boolean'))throw new Error('Invalid workspace permissions');
  }
  return structuredClone(value);
}
// A connection may expose a different set of sites after its next inventory refresh.
// Apply only the switches the owner edited, validating their targets against the current inventory.
export function connectionPermissionEdits(connection, edits) {
  if (!edits || typeof edits !== 'object' || Array.isArray(edits) || Object.keys(edits).some(key => !['connection', 'workspaces'].includes(key))) {
    throw new Error('Invalid permission edits');
  }
  const changes = {};
  if (Object.hasOwn(edits, 'connection')) {
    const grants = validateConnectionPermissions(edits.connection);
    if (Object.keys(grants).length) changes.connectionPermissions = {...connection.connectionPermissions, ...grants};
  }
  if (Object.hasOwn(edits, 'workspaces')) {
    const workspaces = validateWorkspacePermissions(edits.workspaces, connection.sites || []);
    if (Object.keys(workspaces).length) {
      changes.workspacePermissions = {...connection.workspacePermissions};
      for (const [id, grants] of Object.entries(workspaces)) {
        changes.workspacePermissions[id] = {...changes.workspacePermissions[id], ...grants};
      }
    }
  }
  return changes;
}
export function requirePermissions(p, keys) {
  const grants=permissions(p);
  const missing=[...new Set(keys)].filter(key=>grants[key]!==true);
  if(!missing.length)return;
  const labels=missing.map(key=>{
    const [area,mode]=key.split(':');
    return `${GROUPS.find(group=>group.area===area)?.title || area} → ${mode[0].toUpperCase()+mode.slice(1)}`;
  });
  throw new AgentError('router_permission_denied', `Missing project permissions: ${labels.join(', ')}. Ask the user to enable these in MCP Router using the sliders button next to the project, then save changes.`);
}
export function prepareArguments(op, params, siteId, pageId) {
  if (!params || typeof params!=='object' || Array.isArray(params)) throw new Error('Invalid operation parameters');
  const value=structuredClone(params);
  if(op.tool==='data_apps_tool'&&op.action==='create_app'&&op.scope!=='connection'&&(value.folder_id!==undefined||value.site_specific_access!==undefined))throw new Error('Use create_standalone_app with the standalone app grant in Connection permissions');
  function inject(schema) {
    if(schema.properties) for(const key of ['site_id','siteId']) if(key in schema.properties) {
      if(value[key]!==undefined && value[key]!==siteId)throw new Error('Cross-project site denied');value[key]=siteId;
    }
    for(const variant of schema.anyOf||schema.oneOf||[])inject(variant);
  }
  inject(op.schema);
  let validate=validators.get(op.schema);if(!validate){validate=ajv.compile(op.schema);validators.set(op.schema,validate);}
  if(!validate(value)) throw new Error('Parameters do not match the operation schema');
  if(op.action==='list_site_branches' && value.statusGroup!=='merged' && (value.limit!==undefined || value.cursor!==undefined))throw new Error('Release history pagination requires statusGroup=merged');
  const args = op.direct ? value : {actions:[op.builder ? value : {label:'Project operation', [op.action]:value}]};
  if(op.topSite)args[op.topSite]=siteId;
  if(op.page){if(typeof pageId!=='string'||!pageId)throw new Error('pageId is required');args.pageId=pageId;}
  return {args,value};
}
// A structured envelope is required for ownership checks; unfamiliar responses fail closed.
export function resultOf(response, action) {
  checkUpstreamResponse(response);
  for(const c of response?.content||[]) {if(c.type!=='text')continue;let data;try{data=JSON.parse(c.text);}catch{continue;}
    for(const block of Array.isArray(data)?data:[data]) if(block.action===action) {
      if(block.error || block.result==null)throw new Error('Webflow action failed');return block.result;
    }
  }
  throw new Error('Unrecognized Webflow response');
}
const lists = {
  collection: ['data_cms_tool','get_collection_list','siteId','collections'],
  page: ['data_pages_tool','list_pages','site_id','pages'],
  asset: ['data_assets_tool','list_assets','site_id','assets'],
  folder: ['data_assets_tool','list_asset_folders','site_id','assetFolders'],
  form: ['data_forms_tool','list_forms','site_id','forms'],
  webhook: ['data_webhook_tool','list_webhooks','site_id','webhooks']
};
export async function checkOwnership(client, op, value, siteId, pageId, verified = {}) {
  const cache=new Map();
  async function owns(kind,id) {
    if(typeof id!=='string'||!id)throw new Error('Invalid resource ID');
    if(!cache.has(kind)) {
      const [tool,action,key,field]=lists[kind], ids=new Set();let offset=0;
      for(let page=0;page<100;page++) {
        const params={[key]:siteId};if(!['collection','webhook'].includes(kind))Object.assign(params,{limit:100,offset});
        const result=resultOf(await client.call(tool,{actions:[{label:'Verify project resource ownership',[action]:params}]}),action);
        const rows=Array.isArray(result)?result:result[field] || (kind==='folder'?result.folders:null);
        if(!Array.isArray(rows))throw new Error('Cannot verify resource ownership');
        rows.forEach(row=>{if(typeof row.id==='string')ids.add(row.id);});
        const pg=result.pagination;offset+=rows.length;
        if(!pg || pg.hasMore===false || (Number.isFinite(pg.total)&&offset>=pg.total) || (pg.hasMore!==true&&rows.length<100))break;
        if(!rows.length || page===99)throw new Error('Ownership listing incomplete');
      }
      cache.set(kind,ids);
    }
    if(!cache.get(kind).has(id))throw new Error('Resource does not belong to this project');
  }
  if(op.page)await owns('page',pageId);
  if(op.area==='interactions') {
    // IX3 is site-scoped even though its envelope also requires a page. Never
    // treat that page alone as proof that IDs in the payload belong to the site.
    async function interactionOwns(kind,id) {
      if(typeof id!=='string'||!id)throw new Error('Invalid resource ID');
      if(!cache.has(kind)) {
        const ids=new Set();let offset=0;
        for(let page=0;page<100;page++) {
          const action=kind==='interaction'?'list_interactions':'get_all_components';
          const params=kind==='interaction'?{limit:200,offset}:{};
          const result=resultOf(await client.call(kind==='interaction'?'data_interactions_tool':'data_component_tool',{
            siteId,pageId,actions:[{label:'Verify project resource ownership',[action]:params}]
          }),action);
          const rows=Array.isArray(result)?result:result[kind==='interaction'?'interactions':'components'];
          if(!Array.isArray(rows)||rows.some(row=>typeof row?.id!=='string'))throw new Error('Cannot verify resource ownership');
          rows.forEach(row=>ids.add(row.id));offset+=rows.length;
          const pg=result.pagination;
          if(pg?.nextCursor || (kind==='component'&&(pg?.hasMore || pg?.total>rows.length)))throw new Error('Ownership listing incomplete');
          if(kind==='component' || pg?.hasMore===false || (Number.isFinite(pg?.total)&&offset>=pg.total) || (!pg?.hasMore&&rows.length<200))break;
          if(!rows.length||page===99)throw new Error('Ownership listing incomplete');
        }
        cache.set(kind,ids);
      }
      if(!cache.get(kind).has(id))throw new Error('Resource does not belong to this project');
    }
    if(value.id)await interactionOwns('interaction',value.id);
    if(value.visibleOnPageId)await owns('page',value.visibleOnPageId);
    async function targets(node) {
      if(!node||typeof node!=='object')return;
      if(Object.hasOwn(node,'libraryProfileId'))throw new Error('Library interaction targets are unsupported');
      if(node.type==='pages') {
        if(!Array.isArray(node.value)||!node.value.length)throw new Error('Invalid interaction page scope');
        for(const id of node.value)await owns('page',id);
      }
      if(Object.hasOwn(node,'componentId'))await interactionOwns('component',node.componentId);
      if(node.extensionKey==='wf:inst') {
        if(!Array.isArray(node.value)||node.value.length!==2||node.value.some(id=>typeof id!=='string'||!id))throw new Error('Invalid interaction instance target');
        // A component scope uses component IDs; otherwise the first tuple item
        // is a page ID. Updates can retain their existing component scope.
        if(cache.get('page')?.has(node.value[0]))await owns('page',node.value[0]);
        else await interactionOwns('component',node.value[0]);
      }
      for(const child of Object.values(node))await targets(child);
    }
    await targets(value);
  }
  if(op.tool==='data_component_props_tool' && ['get_slot_default','add_to_slot_default','remove_from_slot_default','reset_slot_to_default','clear_slot'].includes(op.action)) {
    const read = async (tool,action,params) => resultOf(await client.call(tool,{siteId,pageId,actions:[{label:'Verify project slot ownership',[action]:params}]}),action);
    const result=await read('data_component_tool','get_all_components',{options:{includeProps:true}});
    const components=Array.isArray(result)?result:result.components;
    if(!Array.isArray(components) || result.pagination?.hasMore || result.pagination?.nextCursor || result.pagination?.total>components.length)throw new Error('Cannot verify component ownership');
    const component = id => {
      const found=components.find(row=>row.id===id);
      if(!found)throw new Error('Resource does not belong to this project');
      return found;
    };
    if(value.component_id) {
      const owner=component(value.component_id);
      if(!Array.isArray(owner.props) || !owner.props.some(prop=>prop.id===value.slot_prop_id && prop.type==='slot'))throw new Error('Slot does not belong to this component');
      if(value.child_component_id)component(value.child_component_id);
      if(op.action==='remove_from_slot_default') {
        const defaults=await read(op.tool,'get_slot_default',{component_id:value.component_id,slot_prop_id:value.slot_prop_id});
        const roots=Array.isArray(defaults)?defaults:defaults.elements;
        if(!Array.isArray(roots) || defaults.pagination?.hasMore || defaults.pagination?.nextCursor || !roots.some(root=>root.id?.element===value.element_id))throw new Error('Element does not belong to this slot');
      }
    } else {
      if(value.scope_component_id)component(value.scope_component_id);
      if(value.element_id.component!==pageId)component(value.element_id.component);
      // An exact element ID pair must occur in a tree rooted in this verified
      // page/component. Never trust the context page to scope a foreign ID.
      const contains = tree => {
        if(!tree || typeof tree!=='object')return false;
        if(tree.id?.component===value.element_id.component && tree.id?.element===value.element_id.element)return true;
        return Object.values(tree).some(contains);
      };
      const tree=await read('data_element_tool','get_all_elements',{depth:-1,...(value.scope_component_id?{scope_component_id:value.scope_component_id}:{})});
      let found=contains(tree);
      if(!found && !value.scope_component_id && value.element_id.component!==pageId)found=contains(await read('data_element_tool','get_all_elements',{depth:-1,scope_component_id:value.element_id.component}));
      if(!found)throw new Error('Element does not belong to this project');
    }
  }
  if(op.area==='firewall' && (value.domains || value.previousDomains)) {
    const state=resultOf(await client.call('data_enterprise_tool',{actions:[{label:'Verify firewall domain ownership',get_waf_rules:{site_id:siteId}}]}),'get_waf_rules');
    if(!state?.byDomain || typeof state.byDomain!=='object' || Array.isArray(state.byDomain))throw new Error('Cannot verify firewall domains');
    for(const domain of [...(value.domains||[]),...(value.previousDomains||[])])if(!Object.hasOwn(state.byDomain,domain))throw new Error('Domain does not belong to this project');
  }
  if(op.action==='set_component_instance_prop_values') {
    const targets=[...new Set((value.values||[]).flatMap(v=>v.selected_item_ids||[]))];
    if(targets.length) {
      // Check the bounded requested ID set across this site's collections, not
      // every CMS item. Upstream separately enforces the prop's own collection.
      const result=resultOf(await client.call('data_cms_tool',{actions:[{label:'Verify CMS selection ownership',get_collection_list:{siteId}}]}),'get_collection_list');
      const collections=Array.isArray(result)?result:result.collections;
      if(!Array.isArray(collections)||collections.some(c=>typeof c?.id!=='string')||result.pagination?.hasMore||result.pagination?.nextCursor||result.pagination?.total>collections.length)throw new Error('Cannot verify CMS collections');
      const remaining=new Set(targets);
      for(const collection of collections) {
        for(let offset=0;offset<targets.length;offset+=100) {
          const selected=targets.slice(offset,offset+100);
          const response=resultOf(await client.call('data_cms_tool',{actions:[{label:'Verify CMS selection ownership',list_collection_items:{collection_id:collection.id,request:{limit:100,filter:{id:{in:selected}}}}}]}),'list_collection_items');
          if(!Array.isArray(response?.items))throw new Error('Cannot verify CMS items');
          for(const item of response.items)if(typeof item?.id==='string')remaining.delete(item.id);
        }
        if(!remaining.size)break;
      }
      if(remaining.size)throw new Error('CMS item does not belong to this project');
    }
  }
  if(value.site_branch_id || value.cms_branch_id) {
    const readBranches = async params => {
      const result=resultOf(await client.call('data_releases_read_tool',{actions:[{label:'Verify project Release ownership',list_site_branches:{site_id:siteId,...params}}]}),'list_site_branches');
      const branches=Array.isArray(result)?result:result.branches || result.siteBranches;
      if(!Array.isArray(branches) || branches.some(branch=>typeof branch?.id!=='string'))throw new Error('Cannot verify resource ownership');
      return {branches,pagination:result.pagination};
    };
    const current=await readBranches({});
    if(current.pagination?.hasMore || current.pagination?.nextCursor)throw new Error('Cannot verify resource ownership');
    let found=current.branches.some(branch=>value.cms_branch_id?branch.cmsBranchId===value.cms_branch_id:branch.id===value.site_branch_id);
    // Only read-only history operations support merged Releases. Never make
    // archived branches eligible for working-page or lifecycle mutations.
    if(!found && op.tool==='data_releases_read_tool' && ['list_site_branch_changes','get_site_branch','get_site_branch_review','list_site_branch_review_events'].includes(op.action)) {
      let cursor;const seen=new Set();
      for(let page=0;page<100;page++) {
        const {branches,pagination}=await readBranches({statusGroup:'merged',limit:100,...(cursor?{cursor}:{})});
        const more=pagination?.hasMore===true;
        const next=pagination?.nextCursor;
        if((more && (typeof next!=='string' || !next || seen.has(next))) || (!more && next))throw new Error('Release ownership listing incomplete');
        found=branches.some(branch=>value.cms_branch_id?branch.cmsBranchId===value.cms_branch_id:branch.id===value.site_branch_id);
        if(found || !more)break;
        if(page===99)throw new Error('Release ownership listing incomplete');
        seen.add(next);cursor=next;
      }
    }
    if(!found)throw new Error('Resource does not belong to this project');
  }
  if(op.tool==='data_releases_write_tool' && op.action==='update_site_branch_from_main' && value.resolutions?.length) {
    const preview=resultOf(await client.call('data_releases_read_tool',{actions:[{label:'Verify Release conflicts',preview_site_branch_update:{site_id:siteId,site_branch_id:value.site_branch_id}}]}),'preview_site_branch_update');
    if(!Array.isArray(preview?.report?.conflicts) || value.resolutions.some(r=>!preview.report.conflicts.some(c=>c.type===r.type&&c.id===r.id)))throw new Error('Conflict does not belong to this Release');
  }
  // A Release working page is not in the main page list. Find it in this site's
  // open Releases; never accept a main-site page or another site's Release.
  let walked=value;
  if(op.tool==='data_releases_write_tool' && op.action==='delete_site_branch_page') {
    if(typeof value.page_id!=='string'||!value.page_id)throw new Error('Invalid resource ID');
    const listing=resultOf(await client.call('data_releases_read_tool',{actions:[{label:'Verify project Release ownership',list_site_branches:{site_id:siteId}}]}),'list_site_branches');
    const branches=Array.isArray(listing)?listing:listing?.branches || listing?.siteBranches;
    if(!Array.isArray(branches)||branches.some(branch=>typeof branch?.id!=='string')||listing.pagination?.hasMore||listing.pagination?.nextCursor)throw new Error('Cannot verify resource ownership');
    let found=false;
    for(const branch of branches) {
      for(let offset=0,page=0;!found;page++) {
        if(page===100)throw new Error('Ownership listing incomplete');
        const result=resultOf(await client.call('data_pages_tool',{actions:[{label:'Verify Release page ownership',list_pages:{site_id:siteId,site_branch_id:branch.id,limit:100,offset}}]}),'list_pages');
        const rows=Array.isArray(result)?result:result?.pages;
        if(!Array.isArray(rows))throw new Error('Cannot verify resource ownership');
        found=rows.some(row=>row?.id===value.page_id);offset+=rows.length;
        const pg=result.pagination;
        if(!pg || pg.hasMore===false || (Number.isFinite(pg.total)&&offset>=pg.total) || (pg.hasMore!==true&&rows.length<100))break;
        if(!rows.length)throw new Error('Ownership listing incomplete');
      }
      if(found)break;
    }
    if(!found)throw new Error('Resource does not belong to this project');
    const {page_id,...rest}=value;walked=rest;
  }
  const filterResponse=await checkProjectResources(client,op,value,siteId,owns,resultOf,verified);
  async function walk(node,parent='') {
    if(!node||typeof node!=='object')return;
    for(const [key,v] of Object.entries(node)) {
      if(op.scope==='workspace'&&key==='site_access')continue; // Verified against the live workspace above.
      if(['siteId','site_id'].includes(key)&&v!==siteId)throw new Error('Cross-project site denied');
      if(['page_id','pageId','duplicateOf','origin_page_id','link_to_page_id'].includes(key)&&v)await owns('page',v);
      if(['collection_id','collectionId','binding_collection_id'].includes(key)&&v && !['variable'].includes(op.area))await owns('collection',v);
      if(['asset_id','image_asset_id','link_to_asset_id'].includes(key)&&v)await owns('asset',v);
      if(key==='asset_ids'&&op.area!=='libraries'&&Array.isArray(v))for(const id of v)await owns('asset',id);
      if(['folder_id','parent_folder'].includes(key)&&v && !(op.scope==='connection'&&op.area==='standalone_apps'))await owns('folder',v);
      if(key==='form_id'&&v)await owns('form',v);
      if(key==='webhook_id'&&v)await owns('webhook',v);
      if(parent==='pages' && ['id','pageId','page_id'].includes(key))await owns('page',v);
      await walk(v,Array.isArray(node)?parent:key);
    }
  }
  await walk(walked);
  return filterResponse;
}

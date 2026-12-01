import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { Store } from '../src/store.js';
import { OAuthManager, Provider } from '../src/oauth.js';
import { Router, listAuthorizedSites, parseSiteList } from '../src/router.js';
import { createDashboard } from '../src/server.js';

test('scheduled inventory sync respects freshness, grant isolation and disabled connections', async t => {
  const { router, store, a, b } = fixture(t);
  const now = Date.now();
  const stable = store.connection(a);
  stable.status = 'connected';
  stable.lastChecked = new Date(now).toISOString();
  stable.beta = { tokens: { access_token: 'synthetic-beta' }, sites: [] };
  store.connection(b).enabled = false;
  const channels = [];
  router.open = async provider => ({
    listSites: async () => { channels.push(provider.channel); return [{ id: 'synthetic-site', name: 'Example' }]; },
    close: async () => {}
  });
  await router.resyncDueProjects(now);
  assert.deepEqual(channels, ['beta']);
  assert.equal(stable.lastChecked, new Date(now).toISOString());
  assert.equal(Object.values(store.data.projects)[0].enabled, false);
  await router.resyncDueProjects(now);
  assert.deepEqual(channels, ['beta']);
  stable.lastChecked = new Date(now - 3_600_000).toISOString();
  await router.resyncDueProjects(now);
  assert.deepEqual(channels, ['beta', 'stable']);
});

test('scheduled sync backs off failures, preserves inventory and recovers', async t => {
  const { router, store, a, b } = fixture(t);
  store.connection(b).enabled = false;
  const before = structuredClone(store.connection(a).sites);
  let attempts = 0;
  router.open = async () => { attempts++; throw new Error('Synthetic outage'); };
  await router.resyncDueProjects();
  assert.equal(attempts, 1);
  assert.deepEqual(store.connection(a).sites, before);
  const retry = router.inventoryRetries.get(`${a}:stable`);
  assert.ok(retry.nextAttempt - Date.now() <= 60_000);
  await router.resyncDueProjects(retry.nextAttempt - 1);
  assert.equal(attempts, 1);
  await router.resyncDueProjects(retry.nextAttempt);
  assert.equal(attempts, 2);
  assert.equal(router.inventoryRetries.get(`${a}:stable`).failures, 2);
  router.open = async () => ({ listSites: async () => before, close: async () => {} });
  await router.sites(a);
  assert.equal(router.inventoryRetries.size, 0);
});

test('token refresh preserves verified readiness on both channels', async t => {
  const { router, store, a } = fixture(t);
  const c = store.connection(a);
  c.status = 'connected';
  c.beta = { tokens: { access_token: 'synthetic-beta' }, status: 'connected' };
  for (const channel of ['stable', 'beta']) {
    const grant = channel === 'stable' ? c : c.beta;
    router.oauth.provider(a, false, channel).saveTokens({ access_token: 'synthetic-rotated', token_type: 'Bearer' });
    assert.equal(grant.status, 'connected');
    grant.inventoryPending = true;
    router.oauth.provider(a, false, channel).saveTokens({ access_token: 'synthetic-new', token_type: 'Bearer' });
    assert.equal(grant.status, 'authorized');
  }
});

test('pending and failed checks recover despite a recent successful inventory', async t => {
  const { router, store, a, b, calls } = fixture(t);
  store.connection(b).enabled = false;
  const grant = store.connection(a);
  for (const status of ['authorized', 'check_failed', 'connected']) {
    grant.lastChecked = new Date().toISOString();
    grant.status = status;
    grant.inventoryPending = status === 'connected';
    await router.resyncDueProjects();
    assert.equal(grant.status, 'connected');
    assert.equal(grant.inventoryPending, false);
  }
  assert.deepEqual(calls, [a, a, a]);
});

test('scheduled sync skips busy, unauthorised and authorizing connections', async t => {
  const { router, store, a, b, calls } = fixture(t);
  delete store.connection(b).tokens;
  store.connection(a).pending = { state: 'synthetic' };
  await router.resyncDueProjects();
  delete store.connection(a).pending;
  let release;
  const busy = router.serial(a, () => new Promise(resolve => { release = resolve; }));
  await Promise.resolve();
  await router.resyncDueProjects();
  assert.deepEqual(calls, []);
  release(); await busy;
  await router.resyncDueProjects();
  assert.deepEqual(calls, [a]);
  assert.equal(store.connection(b).beta, undefined);
});

function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wfr-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new Store(dir), oauth = new OAuthManager(store, 'http://127.0.0.1:43127', options);
  const calls = [];
  const router = new Router(store, oauth, { open: async provider => ({
    listSites: async () => { calls.push(provider.id); return [{ id: provider.id, name: `Site ${provider.c.name}`, workspaceId: provider.id }]; },
    close: async () => {}
  }) });
  const a = router.createConnection('A'), b = router.createConnection('B');
  for (const id of [a, b]) {
    const c = store.connection(id); c.tokens = { access_token: `secret-${id}`, refresh_token: `refresh-${id}`, token_type: 'Bearer' };
    c.sites = [{ id, name: `Site ${c.name}` }];
  }
  return { dir, store, oauth, router, calls, a, b };
}

test('encrypted vault persists two isolated OAuth grants, without secrets in summaries', t => {
  const { dir, store, a, b } = fixture(t); store.save();
  const raw = fs.readFileSync(path.join(dir, 'vault.enc')).toString();
  assert.ok(!raw.includes('secret-'));
  if(process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'vault.enc')).mode & 0o777, 0o600);
  const loaded = new Store(dir);
  assert.equal(loaded.connection(a).tokens.access_token, `secret-${a}`);
  assert.equal(loaded.connection(b).tokens.access_token, `secret-${b}`);
  assert.ok(!JSON.stringify(loaded.summary()).includes('secret-'));
  assert.ok(!JSON.stringify(loaded.summary()).includes('refresh-'));
});

test('permission checks block disabled, unknown, cross-project and write requests', async t => {
  const { router, a, b, calls } = fixture(t);
  router.saveProject({ id: 'project-a', name: 'A', connectionId: a, siteId: a, enabled: true });
  router.saveProject({ id: 'project-b', name: 'B', connectionId: b, siteId: b });
  assert.deepEqual((await router.call('list_projects')).map(p => p.id), ['project-a']);
  assert.equal((await router.call('read_project_site', { projectId: 'project-a' })).id, a);
  for (const args of [{ projectId: 'project-b' }, { projectId: 'unknown' }, { projectId: 'project-a', siteId: b }, { projectId: 'project-a', actions: [{ publish_site: {} }] }]) {
    await assert.rejects(router.call('read_project_site', args));
  }
  await assert.rejects(router.call('publish_site', { projectId: 'project-a' }));
  assert.throws(() => router.saveProject({ name: 'Cross site', connectionId: a, siteId: b }));
  assert.throws(() => router.saveProject({ name: 'Write', connectionId: a, siteId: a, write: true }));
  assert.deepEqual(calls, [a]);
  router.setConnection(a, false);
  await assert.rejects(router.call('read_project_site', { projectId: 'project-a' }));
  assert.deepEqual(await router.call('list_projects'), []);
});

test('revoking read permission during an upstream request blocks the response', async t => {
  const { router, store, a } = fixture(t);
  router.saveProject({ id: 'project-a', name: 'A', connectionId: a, siteId: a, enabled: true });
  router.open = async () => ({ listSites: async () => {
    store.data.projects['project-a'].read = false; return [{ id: a, name: 'A' }];
  }, close: async () => {} });
  await assert.rejects(router.call('read_project_site', { projectId: 'project-a' }), error => ['project_access_denied','router_permission_denied'].includes(error.feedback?.code));
});

test('OAuth callback rejects swapped connection, wrong browser, expired state and replay', async t => {
  let exchanges = 0;
  const { oauth, store, a, b } = fixture(t, { authFn: async (provider, options) => {
    if (options.authorizationCode) { exchanges++; provider.saveTokens({ access_token: 'new', token_type: 'Bearer' }); return 'AUTHORIZED'; }
    provider.saveCodeVerifier('verifier'); provider.redirectToAuthorization(new URL(`https://mcp.webflow.com/oauth/authorize?state=${provider.state()}`)); return 'REDIRECT';
  } });
  const aa = await oauth.begin(a), bb = await oauth.begin(b);
  const stateA = store.connection(a).pending.state, stateB = store.connection(b).pending.state;
  await assert.rejects(oauth.complete(b, { state: stateA, code: 'A', browserNonce: bb.browserNonce }));
  await assert.rejects(oauth.complete(a, { state: stateA, code: 'A', browserNonce: 'wrong' }));
  store.connection(b).pending.createdAt = 0;
  await assert.rejects(oauth.complete(b, { state: stateB, code: 'B', browserNonce: bb.browserNonce }));
  await oauth.complete(a, { state: stateA, code: 'A', browserNonce: aa.browserNonce });
  await assert.rejects(oauth.complete(a, { state: stateA, code: 'A', browserNonce: aa.browserNonce }));
  assert.equal(exchanges, 1);
});

test('refresh rotation stays isolated and parallel refreshes are serialized', async t => {
  let active = 0, maxActive = 0, n = 0;
  const { router, store, a, b } = fixture(t, { authFn: async provider => {
    active++; maxActive = Math.max(active, maxActive);
    await new Promise(resolve => setTimeout(resolve, 10));
    provider.saveTokens({ access_token: `rotated-${++n}`, refresh_token: `rotated-refresh-${n}`, token_type: 'Bearer', expires_in: 3600 });
    active--; return 'AUTHORIZED';
  } });
  const originalB = JSON.stringify(store.connection(b).tokens);
  await Promise.all([router.sites(a, { refresh: true }), router.sites(a, { refresh: true })]);
  assert.equal(maxActive, 1); assert.equal(n, 2);
  assert.equal(store.connection(a).tokens.access_token, 'rotated-2');
  assert.equal(JSON.stringify(store.connection(b).tokens), originalB);
});

test('upstream revocation of A leaves B usable and never falls back to B credentials', async t => {
  const { router, store, a, b } = fixture(t);
  router.open = async provider => {
    if (provider.id === a) throw new Error('invalid_grant with secret upstream payload');
    return { listSites: async () => [{ id: b, name: 'B' }], close: async () => {} };
  };
  await assert.rejects(router.sites(a), error => error.feedback?.code === 'upstream_failure');
  assert.equal((await router.sites(b))[0].id, b);
  assert.ok(!JSON.stringify(store.summary()).includes('secret upstream'));
});

test('duplicate upstream client registration is rejected', t => {
  const { store, a, b } = fixture(t);
  new Provider(store, a, 'http://127.0.0.1:43127').saveClientInformation({ client_id: 'shared' });
  assert.throws(() => new Provider(store, b, 'http://127.0.0.1:43127').saveClientInformation({ client_id: 'shared' }));
});

test('authorized site inventory pages through the selected channel’s site-list tool', async () => {
  for (const [channel, expectedTool] of [['stable', 'data_sites_tool'], ['beta', 'data_sites_read_tool']]) {
    const offsets = [];
    const client = { async callTool({ name, arguments: args }) {
      assert.equal(name, expectedTool);
      const { offset } = args.actions[0].list_sites;
      offsets.push(offset);
      const sites = [{ id: String(offset), displayName: 'Example' }];
      return { content: [{ type: 'text', text: JSON.stringify({
        action: 'list_sites', result: { sites, pagination: { hasMore: offset === 0 } }
      }) }] };
    } };
    const sites = await listAuthorizedSites(client, {}, channel);
    assert.deepEqual(offsets, [0, 1]);
    assert.deepEqual(sites.map(site => site.id), ['0', '1']);
  }
});

test('site parser accepts actual Webflow envelope and rejects errors and unfamiliar results', () => {
  const response = { content: [{ type: 'text', text: JSON.stringify({ action: 'list_sites', result: { sites: [{ id: 'site-a', displayName: 'A', workspaceId: 'w' }], pagination: { hasMore: false } } }) }] };
  assert.equal(parseSiteList(response).sites[0].id, 'site-a');
  assert.throws(() => parseSiteList({ isError: true }));
  assert.throws(() => parseSiteList({ content: [{ type: 'text', text: '{"sites":[]}' }] }));
});

test('dashboard enforces host, origin and CSRF while allowing same-origin management', async t => {
  const { router, oauth } = fixture(t);
  const server = createDashboard(router, oauth, 'http://127.0.0.1:43129', {managementToken:'test-owner'});
  server.listen(43129, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const root = 'http://127.0.0.1:43129';
  assert.equal((await fetch(`${root}/api/state`, { headers: { Origin: 'https://evil.example' } })).status, 403);
  const wrongHostStatus = await new Promise((resolve, reject) => {
    http.get(`${root}/api/state`, { headers: { Host: 'evil.example' } }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(wrongHostStatus, 403);
  assert.equal((await fetch(root + '/api/activity?view=weeks')).status, 403);
  assert.equal((await fetch(root + '/api/activity?view=ranges')).status, 403);
  assert.equal((await fetch(root + '/api/activity?view=period&period=300')).status, 403);
  const owner = {headers:{Cookie:'router_session=test-owner'}};
  assert.equal((await fetch(root + '/assets/missing-font.woff2')).status, 403);
  assert.equal((await fetch(root + '/assets/missing-font.woff2', owner)).status, 404);
  assert.equal((await fetch(root + '/assets/unknown.ext', owner)).status, 403);
  assert.equal((await fetch(root + '/api/activity?view=unknown', owner)).status, 400);
  assert.equal((await fetch(root + '/api/activity?view=period&period=10', owner)).status, 400);
  const detail = await (await fetch(root + '/api/activity?view=period&period=300', owner)).json();
  assert.equal(detail.period, 300);
  assert.equal(detail.intervalSeconds, 30);
  assert.ok(detail.intervals.length === 11 && detail.intervals.every(bar => bar.calls === 0 && !bar.sources.length));
  const pulse = await (await fetch(root + '/api/activity?view=pulse', owner)).json();
  assert.deepEqual(pulse.bins, Array(13).fill(0));
  assert.deepEqual(pulse.sources, []);
  const ranges = await (await fetch(root + '/api/activity?view=ranges', owner)).json();
  assert.deepEqual(ranges.ranges[900], {firstBin:Math.floor(ranges.asOf / 75000) - 12, bins:Array(13).fill(0), sources:[]});
  const { csrf } = await (await fetch(`${root}/api/state`, {headers:{Cookie:'router_session=test-owner'}})).json();
  assert.equal((await fetch(`${root}/api/connections`, { method: 'POST', headers: { Cookie:'router_session=test-owner', Origin: root, 'Content-Type': 'application/json' }, body: '{"name":"C"}' })).status, 403);
  assert.equal((await fetch(`${root}/api/connections`, { method: 'POST', headers: { Cookie:'router_session=test-owner', Origin: root, 'Content-Type': 'application/json', 'X-Router-CSRF': csrf }, body: '{"name":"C"}' })).status, 200);
});

test('desktop OAuth handoff sets browser cookie and consumes one-use launch link', async t => {
  const { router, oauth, a } = fixture(t, { authFn: async provider => {
    provider.saveCodeVerifier('test-verifier');
    provider.redirectToAuthorization(new URL('https://mcp.webflow.com/oauth/authorize?state=' + provider.state()));
    return 'REDIRECT';
  } });
  const root = 'http://127.0.0.1:43130';
  const server = createDashboard(router, oauth, root, {managementToken:'test-owner'});
  server.listen(43130, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const { csrf } = await (await fetch(root + '/api/state', {headers:{Cookie:'router_session=test-owner'}})).json();
  const response = await fetch(`${root}/api/connections/${a}/authorize`, { method: 'POST', headers: { Cookie:'router_session=test-owner', Origin: root, 'Content-Type': 'application/json', 'X-Router-CSRF': csrf }, body: '{}' });
  const { url } = await response.json();
  assert.ok(url.startsWith(root + '/oauth/launch/'));
  const launched = await fetch(url, { redirect: 'manual' });
  assert.equal(launched.status, 303);
  assert.ok(launched.headers.get('location').startsWith('https://mcp.webflow.com/oauth/authorize'));
  assert.ok(launched.headers.get('set-cookie').includes('HttpOnly; SameSite=Lax'));
  assert.equal((await fetch(url, { redirect: 'manual' })).status, 400);
});

test('renaming keeps OAuth credentials and project mappings unchanged', async t => {
  const { router, store, a } = fixture(t);
  router.saveProject({ id: 'p', name: 'Before', connectionId: a, siteId: a, enabled: true });
  const tokens = JSON.stringify(store.connection(a).tokens);
  router.edit('connections', a, { name: 'Workspace renamed' });
  router.edit('projects', 'p', { name: 'Project renamed' });
  assert.equal(JSON.stringify(store.connection(a).tokens), tokens);
  assert.equal((await router.call('list_projects'))[0].name, 'Project renamed');
  assert.equal(store.data.projects.p.siteId, a);
  assert.throws(() => router.edit('projects', 'p', { write: true }));
  assert.throws(() => router.edit('projects', 'p', { siteId: 'other' }));
});

test('permission editor enforces read denial and distinguishes enabled from permission', async t => {
  const { router, a } = fixture(t);
  router.saveProject({ id: 'p', name: 'P', connectionId: a, siteId: a, enabled: true });
  router.edit('projects', 'p', { read: false });
  assert.deepEqual(await router.call('list_projects'), []);
  await assert.rejects(router.call('read_project_site', { projectId: 'p' }));
  router.edit('projects', 'p', { read: true, enabled: false });
  await assert.rejects(router.call('read_project_site', { projectId: 'p' }));
  router.edit('projects', 'p', { enabled: true });
  assert.equal((await router.call('read_project_site', { projectId: 'p' })).id, a);
});

test('project deletion is rejected and permanent connection deletion preserves other grants', async t => {
  const { router, store, a, b, dir } = fixture(t);
  router.saveProject({ id: 'p', name: 'P', connectionId: a, siteId: a, enabled: true });
  const bToken = store.connection(b).tokens.access_token;
  assert.throws(() => router.remove('projects', 'p'), /cannot be deleted/);
  assert.throws(() => router.restore('projects', 'p'), /cannot be restored/);
  assert.equal(store.data.projects.p.enabled, true);
  assert.equal(store.summary().projects.length, 1);
  assert.equal(store.summary().trash, undefined);
  router.remove('connections', a);
  assert.deepEqual(await router.call('list_projects'), []);
  await assert.rejects(router.sites(a));
  await assert.rejects(router.call('read_project_site', { projectId: 'p' }));
  assert.equal(store.summary().projects.length, 0);
  assert.equal(store.connection(b).tokens.access_token, bToken);
  assert.equal(store.data.connections[a],undefined);
  assert.equal(store.data.projects.p,undefined);
  assert.throws(()=>router.restore('connections',a),/cannot be restored/);
  const reloaded=new Store(dir);
  assert.equal(reloaded.data.connections[a],undefined);

});


test('OAuth browser redirects use a safe result page while dashboard cross-site checks remain enforced',async t=>{
 const {router,store,a}=fixture(t);let fail=false;
 const oauth={complete:async()=>{if(fail)throw new Error('rejected');}};
 const root='http://127.0.0.1:43131',server=createDashboard(router,oauth,root);
 server.listen(43131,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 // Node fetch overwrites Sec-Fetch-Mode, so use HTTP directly to model browser redirects.
 const request=(pathname,headers={})=>new Promise((resolve,reject)=>{http.get(root+pathname,{headers},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));}).on('error',reject);});
 const cross={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
 const callback=await request(`/oauth/callback/${a}?code=test&state=test`,cross);assert.equal(callback.status,303);assert.match(callback.headers.location,/^\/oauth\/result\/[A-Za-z0-9_-]{43}$/);
 const result=await request(callback.headers.location,cross);assert.equal(result.status,200);assert.match(result.body,/Webflow connected/);assert.ok(!result.body.includes('secret-'));assert.ok(!result.body.includes('csrf'));assert.ok(!result.body.includes('Open router dashboard'));assert.match(result.body,/close this tab/);
 assert.equal((await request('/?oauth=success',cross)).status,403);assert.equal((await request('/api/state',cross)).status,403);assert.equal((await request(callback.headers.location,{...cross,Origin:'https://evil.example'})).status,403);
 assert.equal((await request('/oauth/result/not-a-ticket',cross)).status,410);
 fail=true;const rejected=await request(`/oauth/callback/${a}`,cross);const failure=await request(rejected.headers.location,cross);assert.match(failure.body,/Authorization could not be completed/);
});

test('new connection naming waits for discovery and is shared across Stable and Beta', async t => {
  for (const channel of ['stable', 'beta']) {
    const { router, store } = fixture(t);
    const id = router.createConnection();
    const c = store.connection(id);
    const summary = () => store.summary().connections.find(item => item.id === id);
    assert.equal(summary().needsName, false);
    const grant = channel === 'stable' ? c : (c.beta = {});
    grant.tokens = { access_token: 'synthetic' };
    grant.inventoryPending = true;
    grant.status = 'connected';
    assert.equal(summary().needsName, false);
    router.open = async () => ({ listSites: async () => [{ id: 'example', name: 'Example project' }], close: async () => {} });
    await router.sites(id, { channel });
    assert.equal(summary().needsName, true);
    assert.equal(summary().sites[0].name, 'Example project');
    assert.equal(new Store(store.dir).summary().connections.find(item => item.id === id).needsName, true);
    router.edit('connections', id, channel === 'stable' ? { name: 'My connection' } : { dismissNaming: true });
    const other = channel === 'stable' ? (c.beta = {}) : c;
    other.tokens = { access_token: 'synthetic-other' };
    await router.sites(id, { channel: channel === 'stable' ? 'beta' : 'stable' });
    assert.equal(summary().needsName, false);
    await router.sites(id, { channel });
    assert.equal(summary().needsName, false);
    delete c.namingPending;
    assert.equal(summary().needsName, false, 'legacy connections are not prompted');
    assert.throws(() => router.edit('connections', id, { dismissNaming: false }));
  }
});


test('disabled project search is default-on, minimal, bounded, and never grants access', async t => {
  const { router, store, dir, a, b, calls } = fixture(t);
  router.saveProject({ id:'enabled', name:'Example live', connectionId:a, siteId:a, enabled:true });
  router.saveProject({ id:'disabled', name:'Example draft', connectionId:a, siteId:a });
  router.saveProject({ id:'hidden', name:'Example hidden', connectionId:b, siteId:b });
  router.setConnection(b, false);
  assert.deepEqual((await router.call('list_projects')).map(p => p.id), ['enabled']);
  const results = await router.call('list_projects', {query:'  EXAMPLE  '});
  assert.equal(results.length, 2);
  assert.deepEqual(results[1], {name:'Example draft', status:'disabled', nextStep:'Ask the user to enable this project in MCP Router before accessing it.'});
  assert.deepEqual(await router.call('list_projects', {query:'missing'}), []);
  await assert.rejects(router.call('read_project_site', {projectId:'disabled'}), /denied/);
  assert.deepEqual(calls, []);
  store.data.projects.disabled.available = false;
  assert.equal((await router.call('list_projects', {query:'Example'})).length, 1);
  store.data.projects.disabled.available = true;
  store.data.projects.disabled.deletedAt = '2026-01-01';
  assert.equal((await router.call('list_projects', {query:'Example'})).length, 1);
  delete store.data.projects.disabled.deletedAt;
  router.setDisabledProjectDiscovery(false);
  assert.equal(new Store(dir).data.settings.discoverDisabledProjects, false);
  assert.equal((await router.call('list_projects', {query:'Example'})).length, 1);
  router.setDisabledProjectDiscovery(true);
  assert.equal(new Store(dir).data.settings.discoverDisabledProjects, true);
  for (let i=0; i<25; i++) router.saveProject({id:`extra-${i}`, name:`Example ${i}`, connectionId:a, siteId:a});
  assert.equal((await router.call('list_projects', {query:'Example'})).filter(p => p.status==='disabled').length, 20);
  for (const query of ['', '  ', 42, null, 'x'.repeat(81)]) await assert.rejects(router.call('list_projects', {query}), /Invalid/);
  await assert.rejects(router.call('list_projects', {includeDisabled:true}), /Invalid/);
  assert.throws(() => router.setDisabledProjectDiscovery('false'), /Invalid/);
});

test('owner tests read disabled projects without granting MCP access', async t => {
  const { router, store, a, b } = fixture(t);
  router.saveProject({id:'owner-test',name:'Example',connectionId:a,siteId:a,enabled:false});
  assert.equal((await router.testProject({projectId:'owner-test'})).id,a);
  assert.equal(store.data.projects['owner-test'].enabled,false);
  await assert.rejects(router.call('read_project_site',{projectId:'owner-test'}),/denied/);
  await assert.rejects(router.testProject({projectId:'owner-test',siteId:b}),/Invalid/);
  store.data.projects['owner-test'].read=false;
  await assert.rejects(router.testProject({projectId:'owner-test'}),/denied/);
  store.data.projects['owner-test'].read=true;
  store.connection(a).enabled=false;
  await assert.rejects(router.testProject({projectId:'owner-test'}),/disabled/);
});

test('owner tests retain grant isolation and reject policy changes during reads', async t => {
  const { router, store, a, b } = fixture(t);
  router.saveProject({id:'owner-test',name:'Example',connectionId:a,siteId:a,enabled:false});
  const project=store.data.projects['owner-test'];
  project.channel='beta';
  await assert.rejects(router.testProject({projectId:'owner-test'}));
  project.channel='stable';
  router.open=async()=>({listSites:async()=>{project.siteId=b;return [{id:a,name:'Example'}];},close:async()=>{}});
  await assert.rejects(router.testProject({projectId:'owner-test'}),/changed|denied/);
});

test('owner diagnostics withhold results after grant or read-permission revocation', async t => {
  for (const revoke of [({store,a})=>{delete store.connection(a).tokens;},({store})=>{store.data.projects['owner-test'].read=false;}]) {
    const f=fixture(t);
    f.router.saveProject({id:'owner-test',name:'Example',connectionId:f.a,siteId:f.a,enabled:false});
    f.router.open=async()=>({listSites:async()=>{revoke(f);return [{id:f.a,name:'Example'}];},close:async()=>{}});
    await assert.rejects(f.router.testProject({projectId:'owner-test'}),/authorization|denied/i);
  }
});

test('expiry maintenance refreshes fresh inventories without site reads and backs off failures', async t => {
  let refreshes = 0, fail = true;
  const { router, store, a, b } = fixture(t, { authFn: async provider => {
    refreshes++;
    if (fail) return provider.state();
    provider.saveTokens({ access_token: 'synthetic-rotated', expires_in: 3600 });
    return 'AUTHORIZED';
  } });
  const now = Date.now(), c = store.connection(a);
  store.connection(b).enabled = false;
  c.status = 'connected'; c.lastChecked = new Date(now).toISOString();
  c.expiresAt = new Date(now + 60_000).toISOString();
  let reads = 0;
  router.open = async () => { reads++; return { listSites: async () => [], close: async () => {} }; };
  await router.resyncDueProjects(now);
  assert.equal(refreshes, 1);
  assert.ok(c.tokens.refresh_token);
  await router.resyncDueProjects(now + 10_000);
  assert.equal(refreshes, 1);
  fail = false;
  await router.resyncDueProjects(now + 120_000);
  assert.equal(refreshes, 2);
  // A failed check revalidates inventory on recovery.
  assert.equal(reads, 1);
  c.expiresAt = new Date(now + 150_000).toISOString();
  await router.resyncDueProjects(now + 120_000);
  assert.equal(refreshes, 3);
  assert.equal(reads, 1);
  c.enabled = false;
  c.expiresAt = new Date(now).toISOString();
  await router.resyncDueProjects(now + 240_000);
  assert.equal(refreshes, 3);
});

test('expiry maintenance isolates Beta and skips pending authorization or unknown expiry', async t => {
  const channels = [];
  const { router, store, a, b } = fixture(t, { authFn: async provider => {
    channels.push(provider.channel);
    provider.saveTokens({ access_token: 'synthetic-beta-rotated', expires_in: 3600 });
    return 'AUTHORIZED';
  } });
  const now = Date.now(), c = store.connection(a);
  store.connection(b).enabled = false;
  c.status = 'connected'; c.lastChecked = new Date(now).toISOString();
  c.expiresAt = null;
  c.beta = { status: 'connected', lastChecked: c.lastChecked, expiresAt: new Date(now - 1).toISOString(),
    tokens: { access_token: 'synthetic-beta', refresh_token: 'synthetic-beta-refresh' } };
  const original = JSON.stringify(c.tokens);
  router.open = async () => { throw new Error('Fresh inventory must not be read'); };
  c.pending = { state: 'synthetic' };
  await router.resyncDueProjects(now);
  assert.deepEqual(channels, []);
  delete c.pending;
  await router.resyncDueProjects(now);
  assert.deepEqual(channels, ['beta']);
  assert.equal(JSON.stringify(c.tokens), original);
  await router.resyncDueProjects(now);
  assert.deepEqual(channels, ['beta']);
});

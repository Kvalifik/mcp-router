import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.js';
import { OAuthManager, endpoint } from '../src/oauth.js';
import { Router } from '../src/router.js';

const envelope = (action, result) => ({content:[{type:'text', text:JSON.stringify({action, result})}]});
const eu = 'https://mcp.eu.webflow.com';
function fixture(t, options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'router-eu-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const store = new Store(dir), calls = [];
  const oauth = new OAuthManager(store, 'http://127.0.0.1:43127', options);
  const router = new Router(store, oauth, {open:async provider => ({
    guide:{content:[]}, close:async () => {}, listSites:async () => [{id:'site', name:'Example', shortName:'example'}],
    call:async (tool, args) => {
      const action = Object.keys(args.actions[0]).find(key => key !== 'label');
      calls.push({tool, action, url:provider.serverUrl});
      return envelope(action, {ok:true});
    }
  })});
  const connect = (region, channel = 'stable') => {
    const id = router.createConnection('Example', region), c = store.connection(id);
    if (channel === 'stable') c.tokens = {access_token:'synthetic'};
    else c.beta = {tokens:{access_token:'synthetic'}, sites:[{id:'site', name:'Example'}]};
    c.sites = [{id:'site', name:'Example'}];
    const projectId = `${region || 'default'}-project`;
    router.saveProject({id:projectId, name:projectId, connectionId:id, siteId:'site', enabled:true});
    router.edit('projects', projectId, {channel, permissions:{'site:read':true, 'analyze:read':true, 'optimize:read':true, 'pages:read':true}});
    return {id, projectId, c};
  };
  return {dir, store, oauth, router, calls, connect};
}

test('connections keep their region, default to US and cannot switch', t => {
  const {dir, store, router} = fixture(t);
  const us = router.createConnection('US'), region = router.createConnection('EU', 'eu');
  // Connections saved by earlier versions have no region.
  delete store.connection(us).region; store.save();
  const reloaded = new Store(dir);
  assert.deepEqual(reloaded.summary().connections.map(c => c.region), ['us', 'eu']);
  assert.throws(() => router.edit('connections', region, {region:'us'}), /Unsupported/);
  for (const invalid of ['EU', 'apac', '__proto__', null, {}, 1]) assert.throws(() => router.createConnection('Invalid', invalid), /region/);
  assert.equal(store.summary().connections.length, 2);
});

test('each channel uses only its region’s server', t => {
  const {oauth, router, store} = fixture(t);
  const us = router.createConnection('US'), region = router.createConnection('EU', 'eu');
  assert.equal(endpoint(), 'https://mcp.webflow.com/mcp');
  assert.equal(oauth.provider(us, true, 'beta').serverUrl, 'https://mcp.webflow.com/beta/mcp');
  assert.equal(oauth.provider(region, true).serverUrl, eu + '/mcp');
  assert.equal(oauth.provider(region, true, 'beta').serverUrl, eu + '/beta/mcp');
  assert.throws(() => oauth.provider(region, true).redirectToAuthorization(new URL('https://mcp.webflow.com/oauth/authorize')), /authorization origin/);
  assert.throws(() => oauth.provider(us, true).redirectToAuthorization(new URL(eu + '/oauth/authorize')), /authorization origin/);
  oauth.provider(region, true).redirectToAuthorization(new URL(eu + '/oauth/authorize'));
  // An unknown saved region must fail closed rather than fall back to the US.
  store.connection(region).region = 'unknown';
  assert.throws(() => oauth.provider(region, true).serverUrl, /Invalid Webflow region/);
});

test('real SDK authorizes and refreshes an EU connection without contacting the US server', async t => {
  const seen = new Set();
  const reply = data => new Response(JSON.stringify(data), {headers:{'Content-Type':'application/json'}});
  const fetchFn = async (input, init = {}) => {
    const url = new URL(input); seen.add(url.origin);
    if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) return reply({resource:eu, authorization_servers:[eu], bearer_methods_supported:['header']});
    if (url.pathname.startsWith('/.well-known/oauth-authorization-server')) return reply({issuer:eu, authorization_endpoint:eu + '/oauth/authorize', token_endpoint:eu + '/oauth/token', registration_endpoint:eu + '/oauth/register', response_types_supported:['code'], grant_types_supported:['authorization_code', 'refresh_token'], token_endpoint_auth_methods_supported:['none'], code_challenge_methods_supported:['S256']});
    if (url.pathname === '/oauth/register') return reply({...JSON.parse(init.body), client_id:'eu-client'});
    if (url.pathname === '/oauth/token') return reply({access_token:'eu-' + new URLSearchParams(init.body).get('grant_type'), refresh_token:'eu-refresh', token_type:'Bearer', expires_in:3600});
    return new Response('', {status:404});
  };
  const {oauth, router, store} = fixture(t, {fetchFn});
  const id = router.createConnection('EU', 'eu');
  const start = await oauth.begin(id), url = new URL(start.url);
  assert.equal(url.origin, eu);
  await oauth.complete(id, {state:url.searchParams.get('state'), code:'code', browserNonce:start.browserNonce});
  assert.equal(store.connection(id).tokens.access_token, 'eu-authorization_code');
  await oauth.refresh(id);
  assert.equal(store.connection(id).tokens.access_token, 'eu-refresh_token');
  assert.deepEqual([...seen], [eu]);
});

for (const channel of ['stable', 'beta']) test('EU projects on ' + channel + ' hide and reject features Webflow does not run in the EU', async t => {
  const {router, calls, connect} = fixture(t);
  const us = connect('us', channel), region = connect('eu', channel);
  const ids = async project => (await router.call('get_project_operations', {projectId:project.projectId})).map(op => op.id);
  const unavailable = /^data_(analyze|optimize|aeo|recommendations|aeo_brand_presences)_tool\./;
  assert((await ids(us)).some(id => unavailable.test(id)));
  const available = await ids(region);
  assert(!available.some(id => unavailable.test(id)));
  // Site audits share the Analytics grant but run in both regions.
  assert(available.includes('audit_tools.audit_page_settings'));
  const read = (project, operationId) => router.call('read_webflow', {projectId:project.projectId, operationId, params:{}});
  for (const id of ['data_analyze_tool.list_goals', 'data_optimize_tool.list_optimize_resources', 'data_aeo_tool.get_query_guide']) {
    await assert.rejects(read(region, id), error => error.feedback.code === 'region_unsupported');
  }
  assert.equal(calls.length, 0);
  await read(region, 'data_sites_tool.get_site');
  assert.deepEqual(calls.at(-1), {tool:'data_sites_read_tool', action:'get_site', url:eu + (channel === 'beta' ? '/beta/mcp' : '/mcp')});
  const projects = await router.call('list_projects');
  assert.deepEqual(projects.map(p => p.region), [undefined, 'eu']);
});

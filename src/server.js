import { agentFeedback } from './agent-errors.js';
import http from 'node:http';
import access from './access-status.cjs';
import paths from './paths.cjs';
import privateDirectories from './private-directory.cjs';
import daemonLock from './daemon-lock.cjs';
import startup from './startup-errors.cjs';
import { once } from 'node:events';
import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.js';
import { OAuthManager, nonce } from './oauth.js';
import { Router } from './router.js';
import { pulsePeriods } from './activity.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.ROUTER_DATA_DIR || path.join(ROOT, '.local');
const assetTypes = new Map([
  ['js', 'text/javascript'], ['css', 'text/css'], ['png', 'image/png'],
  ['svg', 'image/svg+xml'], ['woff2', 'font/woff2'],
]);

const json = (res, data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
async function body(req) {
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 1048576) throw new Error('Request too large'); }
  return JSON.parse(text || '{}');
}
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')));

export function createDashboard(router, oauth, origin, { managementToken = nonce(), loginTicket = nonce(), now = Date.now, server = http.createServer() } = {}) {
  let loginAvailable = true;
  const loginExpires = now() + 600000;
  const csrf = nonce();
  const launches = new Map();
  const results = new Map();
  router.requestAuthorization = (projectId, channel) => {
    const project = router.project(projectId, null, true);
    for (const [key, launch] of launches) if (launch.expires < Date.now()) launches.delete(key);
    let ticket = [...launches].find(([, launch]) => launch.projectId === projectId && launch.channel === channel)?.[0];
    if (!ticket) {
      ticket = nonce();
      launches.set(ticket, {id:project.connectionId, projectId, siteId:project.siteId, channel, expires:Date.now()+60000});
    }
    return {status:'user_action_required', channel, url:`${origin}/oauth/launch/${ticket}`, expiresInSeconds:Math.max(0, Math.ceil((launches.get(ticket).expires-Date.now())/1000)),
      nextStep:'Open this link in the user’s browser on the computer running MCP Router. The user must complete Webflow authorization and include this project plus other projects that should keep access. Request a new link if it expires. This has not changed permissions or completed authorization.'};
  };
  function finishOAuth(res, success) {
    for (const [key, result] of results) if (result.expires < Date.now()) results.delete(key);
    const ticket = nonce();
    results.set(ticket, { success, expires:Date.now()+600000 });
    res.writeHead(303, {Location:`/oauth/result/${ticket}`});res.end();
  }
  return server.on('request', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    let url;
    try { url = new URL(req.url, origin); } catch { return json(res, {error: 'Invalid URL'}, 400); }
    if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site' && !url.pathname.startsWith('/oauth/') && !url.pathname.startsWith('/dashboard/login/')) {
      return json(res, { error: 'Origin denied' }, 403);
    }
    try {
      if (req.method === 'GET' && url.pathname.startsWith('/oauth/result/')) {
        const result = results.get(url.pathname.slice('/oauth/result/'.length));
        const valid = result && result.expires > Date.now();
        const title = !valid ? 'This result has expired' : result.success ? 'Webflow connected' : 'Authorization could not be completed';
        const message = !valid ? 'Return to MCP Router to check the connection status.' : result.success ? 'You can close this tab and return to MCP Router.' : 'Return to MCP Router and try connecting again.';
        res.writeHead(valid ? 200 : 410, {'Content-Type':'text/html; charset=utf-8'});
        return res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{margin:0;font:15px system-ui,sans-serif;background:#fafafa;color:#18181b;display:grid;place-items:center;min-height:100dvh}main{max-width:380px;margin:24px;padding:28px;border:1px solid #e4e4e7;border-radius:12px;background:white}h1{font-size:20px;margin:0 0 12px}p{color:#71717a;line-height:1.5}a{display:inline-block;margin-top:8px;color:inherit}</style></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`);
      }
      if (req.method === 'GET' && url.pathname.startsWith('/oauth/launch/')) {
        const ticket = url.pathname.slice('/oauth/launch/'.length), launch = launches.get(ticket);
        launches.delete(ticket);
        if (!launch || Date.now() > launch.expires) return json(res, { error: 'Login link expired. Connect again.' }, 400);
        if (launch.projectId) {
          const result = await router.serial(launch.id, async () => {
            const project = router.project(launch.projectId, null, true);
            if (project.connectionId !== launch.id || project.siteId !== launch.siteId || router.channel(project) !== launch.channel) throw new Error('Project changed');
            const connection = router.store.connection(launch.id);
            if ([connection.pending, connection.beta?.pending].some(pending => pending && Date.now() - pending.createdAt < 600000)) throw new Error('Authorization already in progress');
            return oauth.begin(launch.id, launch.channel);
          });
          Object.assign(launch, result);
        }
        res.setHeader('Set-Cookie', `oauth_${launch.id}=${launch.browserNonce}; Path=/oauth/callback/${launch.id}; HttpOnly; SameSite=Lax; Max-Age=600`);
        res.writeHead(303, { Location: launch.url }); return res.end();
      }
      if (url.pathname.startsWith('/oauth/callback/') && req.method === 'GET') {
        const id = url.pathname.slice('/oauth/callback/'.length);
        try {
          const channel=await router.serial(id, () => oauth.complete(id, {
            state: url.searchParams.get('state'), code: url.searchParams.get('code'), error: url.searchParams.get('error'),
            browserNonce: cookies(req)[`oauth_${id}`]
          }));
          await router.sites(id,{channel,afterAuthorization:true}).catch(() => {});
          res.setHeader('Set-Cookie', `oauth_${id}=; Path=/oauth/callback/${id}; HttpOnly; SameSite=Lax; Max-Age=0`);
          finishOAuth(res, true);
        } catch {
          router.store.audit('oauth_callback_failed');
          finishOAuth(res, false);
        }
        return;
      }
      if (req.method === 'GET' && url.pathname === `/dashboard/login/${loginTicket}`) {
        if (!loginAvailable || now() >= loginExpires) return json(res, {error:'Login link expired. Restart the router.'}, 410);
        loginAvailable = false;
        res.setHeader('Set-Cookie', `router_session=${managementToken}; Path=/; HttpOnly; SameSite=Strict`);
        res.writeHead(303, {Location:'/'}); return res.end();
      }
      const supplied = Buffer.from(cookies(req).router_session || '');
      const expected = Buffer.from(managementToken);
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return json(res, {error:'Open MCP Router to access this dashboard.'}, 403);
      if (req.method === 'GET' && url.pathname === '/api/state') { const summary = router.store.summary(); return json(res, { ...summary, accessStatus: access.accessStatus(summary), csrf }); }
      if (req.method === 'GET' && url.pathname === '/api/activity') {
        const view = url.searchParams.get('view') || 'pulse';
        if (!['pulse', 'ranges', 'period', 'minutes', 'weeks'].includes(view)) return json(res, { error: 'Unknown activity view' }, 400);
        const period = Number(url.searchParams.get('period') ?? 60);
        if (view === 'period' && !pulsePeriods.includes(period)) return json(res, { error: 'Unknown activity period' }, 400);
        return json(res, router.activity.snapshot(view, period));
      }
      const extension = /^\/assets\/[A-Za-z0-9_-]+\.([a-z0-9]+)$/.exec(url.pathname)?.[1];
      const contentType = url.pathname === '/' ? 'text/html' : assetTypes.get(extension);
      if (req.method === 'GET' && contentType) {
        const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const file = path.join(ROOT, 'public', name);
        if (!fs.existsSync(file)) return json(res, { error: 'Not found' }, 404);
        res.setHeader('Content-Type', contentType);
        return res.end(fs.readFileSync(file));
      }
      if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['x-router-csrf'] !== csrf || !req.headers['content-type']?.startsWith('application/json')) return json(res, { error: 'Request denied' }, 403);
      const data = await body(req);
      const management = url.pathname.match(/^\/api\/(connections|projects)\/([A-Za-z0-9_-]+)\/(edit|delete)$/);
      if (management) {
        const [, kind, id, action] = management;
        if (action === 'edit') router.edit(kind, id, data);
        if (action === 'delete') router.remove(kind, id);
        return json(res, { ok: true });
      }
      if (url.pathname === '/api/settings/connection-order') {
        if(Object.keys(data).length!==1||!Object.hasOwn(data,'ids'))throw new Error('Invalid order');
        router.reorderConnections(data.ids);return json(res,{ok:true});
      }
      if (url.pathname === '/api/settings/read-code') {
        if(Object.keys(data).length!==1 || !Object.hasOwn(data,'enabled'))throw new Error('Invalid settings');
        router.setReadCodeEnabled(data.enabled);return json(res,{ok:true});
      }
      if (url.pathname === '/api/settings/disabled-project-discovery') {
        if(Object.keys(data).length!==1 || !Object.hasOwn(data,'enabled'))throw new Error('Invalid settings');
        router.setDisabledProjectDiscovery(data.enabled);return json(res,{ok:true});
      }
      if (url.pathname === '/api/settings/default-channel') {
        if(Object.keys(data).length!==1)throw new Error('Invalid settings');
        router.setDefaultChannel(data.channel);return json(res,{ok:true});
      }
      if (url.pathname === '/api/settings/default-permissions') {
        if (Object.keys(data).length !== 1 || !Object.hasOwn(data, 'permissions')) throw new Error('Invalid settings');
        router.setDefaultPermissions(data.permissions); return json(res, { ok:true });
      }
      if (url.pathname === '/api/connections') return json(res, { id: router.createConnection(data.name) });
      if (url.pathname === '/api/projects') return json(res, { id: router.saveProject(data) });
      if (url.pathname === '/api/verify') return json(res, await router.verify(data.connectionIds));
      const match = url.pathname.match(/^\/api\/connections\/([a-f0-9-]+)\/(authorize|check|refresh|toggle)$/);
      if (match) {
        const [, id, action] = match;
        if (action === 'authorize') {
          const result = await router.serial(id, () => oauth.begin(id,data.channel));
          for (const [key, launch] of launches) if (launch.expires < Date.now()) launches.delete(key);
          const ticket = nonce();
          launches.set(ticket, { ...result, id, expires: Date.now() + 60000 });
          return json(res, { url: `${origin}/oauth/launch/${ticket}` });
        }
        if (action === 'toggle') { router.setConnection(id, data.enabled); return json(res, { ok: true }); }
        return json(res, { sites: await router.sites(id, { ownerInitiated: true, refresh: action === 'refresh', channel:data.channel || router.store.data.settings.defaultChannel || 'stable' }) });
      }
      if (url.pathname === '/api/read-project') return json(res, await router.testProject(data));
      return json(res, { error: 'Unknown route' }, 404);
    } catch {
      // OAuth libraries sometimes include upstream payloads in errors. Never echo them.
      return json(res, { error: 'Request failed. Check connection status, project access, or complete OAuth again.' }, 400);
    }
  });
}

export function createIPC(router, token = null, server = http.createServer()) {
  return server.on('request', async (req, res) => {
    try {
      if (token && req.headers.authorization !== `Bearer ${token}`) return json(res, {error:'Access denied'}, 403);
      if (req.method !== 'POST' || req.url !== '/call') return json(res, { error: 'Not found' }, 404);
      const { name, arguments: args } = await body(req);
      return json(res, { result: await router.call(name, args) });
    } catch (error) { const feedback = agentFeedback(error); return json(res, {error:feedback.message, feedback}, 400); }
  });
}

export async function main({dir = DATA_DIR, port = Number(process.env.ROUTER_PORT || 43127), confirmAction} = {}) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new startup.StartupError('port');
  const origin = `http://127.0.0.1:${port}`;
  const socket = paths.ipcEndpoint(path.join(dir, 'router.sock'));
  const windows = process.platform === 'win32';
  if (!windows && Buffer.byteLength(socket) > 103) throw new startup.StartupError('socketPath');

  // Claim both endpoints before opening the vault or replacing login credentials.
  const pending = (_req, res) => res.writeHead(503, {Connection:'close'}).end();
  const ipc = http.createServer(pending), dashboard = http.createServer(pending);
  let stage = 'directory', release;
  try {
    await privateDirectories.privateDirectoryAsync(dir);
    stage = 'lock';
    release = await daemonLock.acquireDaemonLock(dir, socket, ipc);
    stage = 'dashboard';
    dashboard.listen(port, '127.0.0.1');
    await once(dashboard, 'listening');

    stage = 'vault';
    const store = await Store.open(dir), oauth = new OAuthManager(store, origin), router = new Router(store, oauth, {confirmAction});
    const managementToken = nonce(), loginTicket = nonce(), ipcToken = windows ? nonce() : null;
    stage = 'directory';
    if (ipcToken) fs.writeFileSync(path.join(dir, 'ipc-token'), ipcToken, {mode:0o600});
    const loginFile = path.join(dir, 'dashboard-login.txt');
    fs.writeFileSync(loginFile, `${origin}/dashboard/login/${loginTicket}\n`, {mode:0o600});
    fs.chmodSync(loginFile, 0o600);

    stage = 'server';
    createDashboard(router, oauth, origin, {managementToken, loginTicket, server:dashboard.off('request', pending)});
    createIPC(router, ipcToken, ipc.off('request', pending));
    router.startProjectResync();
    dashboard.once('close', () => router.stopProjectResync());
    const quit = () => { dashboard.close(); ipc.close(); process.exit(0); };
    const signals = ['SIGINT', 'SIGTERM'];
    for (const signal of signals) process.on(signal, quit);
    let remaining = 2;
    const closed = () => {
      if (--remaining) return;
      for (const signal of signals) process.off(signal, quit);
      release();
    };
    dashboard.once('close', closed);
    ipc.once('close', closed);
    console.log(`MCP Router: ${origin}. Private browser login: ${loginFile}`);
    return { dashboard, ipc, router, managementToken };
  } catch (error) {
    for (const server of [dashboard, ipc]) {
      if (server.listening) { server.close(); server.closeAllConnections(); }
    }
    release?.();
    throw startup.startupError(error, stage, port);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {
  console.error('MCP Router could not start.', startup.startupError(error, 'server').message);
  process.exit(1);
});

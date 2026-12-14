import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../src/server.js';
import { Store } from '../src/store.js';
import { Router } from '../src/router.js';
import paths from '../src/paths.cjs';
import privateDirectories from '../src/private-directory.cjs';
import locks from '../src/daemon-lock.cjs';
import startup from '../src/startup-errors.cjs';

async function close(server) {
  if (!server?.listening) return;
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections?.();
  await closed;
}

async function freePort() {
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const {port} = server.address();
  await close(server);
  return port;
}

function profile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'router-'));
  const lock = path.join(dir, 'daemon.lock'), socket = paths.ipcEndpoint(path.join(dir, 'router.sock'));
  const servers = [];
  t.mock.method(console, 'log', () => {});
  t.after(async () => {
    await Promise.all(servers.map(close));
    fs.rmSync(dir, {recursive:true, force:true});
  });
  async function start(port) {
    const app = await main({dir, port:port ?? await freePort()});
    servers.push(app.ipc, app.dashboard);
    return app;
  }
  async function acquire() {
    const ipc = net.createServer();
    servers.push(ipc);
    try {
      const release = await locks.acquireDaemonLock(dir, socket, ipc);
      return async () => { await close(ipc); release(); };
    } catch (error) {
      await close(ipc);
      throw error;
    }
  }
  return {dir, lock, socket, acquire, start, servers};
}

test('empty, invalid, pre-boot and reused PIDs recover without signaling unrelated processes', async t => {
  const {lock, acquire} = profile(t);
  t.mock.method(process, 'kill', () => assert.fail('Unexpected PID check'));
  t.mock.method(os, 'uptime', () => 10);
  for (const [value, age] of [['', 0], ['  ', 0], ['0', 0], ['-1', 0], ['1e3', 0],
    ['2147483648', 0], ['partial', 0], [String(process.pid), 15], [String(process.pid), 60]]) {
    fs.writeFileSync(lock, value);
    const date = new Date(Date.now() - age * 1000);
    fs.utimesSync(lock, date, date);
    const release = await acquire();
    assert.equal(fs.readFileSync(lock, 'utf8'), String(process.pid));
    if (process.platform !== 'win32') assert.equal(fs.statSync(lock).mode & 0o777, 0o600);
    await release();
    assert.ok(!fs.existsSync(lock));
  }
});

test('protects a starting instance, fails closed on uncertain ownership and recovers a dead PID', async t => {
  const {lock, acquire} = profile(t);
  fs.writeFileSync(lock, '123');
  const check = t.mock.method(process, 'kill', (pid, signal) => {
    assert.equal(pid, 123);
    assert.equal(signal, 0);
    return true;
  });
  await assert.rejects(acquire(), {code:'starting'});
  check.mock.mockImplementation(() => { throw Object.assign(new Error(), {code:'EPERM'}); });
  await assert.rejects(acquire(), {code:'lock'});
  assert.equal(fs.readFileSync(lock, 'utf8'), '123');
  check.mock.mockImplementation(() => { throw Object.assign(new Error(), {code:'ESRCH'}); });
  const release = await acquire();
  fs.renameSync(lock, lock + '.old');
  fs.writeFileSync(lock, '456');
  await release();
  assert.equal(fs.readFileSync(lock, 'utf8'), '456', 'cleanup must preserve a replacement lock');
});

test('lock cleanup uses the timestamp finalized when the writer closes', async t => {
  const {lock, acquire} = profile(t);
  const fstat = fs.fstatSync;
  const check = t.mock.method(fs, 'fstatSync', (...args) => {
    const info = fstat(...args);
    // Windows may report the previous change time while the write handle is open.
    if (fs.existsSync(lock) && info.ino === fs.lstatSync(lock).ino) info.ctimeMs -= 10;
    return info;
  });
  const release = await acquire();
  check.mock.restore();
  assert.equal(fs.readFileSync(lock, 'utf8'), String(process.pid));
  await release();
  assert.ok(!fs.existsSync(lock));
});

test('a lock replaced during close is never claimed or removed', async t => {
  const {lock, acquire} = profile(t);
  const closeFile = fs.closeSync;
  const replace = t.mock.method(fs, 'closeSync', fd => {
    const writer = fs.existsSync(lock) && fs.fstatSync(fd).ino === fs.lstatSync(lock).ino;
    closeFile(fd);
    if (writer) {
      replace.mock.restore();
      fs.renameSync(lock, lock + '.old');
      fs.writeFileSync(lock, String(process.pid));
    }
  });
  await assert.rejects(acquire(), {code:'starting'});
  assert.equal(fs.readFileSync(lock, 'utf8'), String(process.pid));
});

test('startup secures the directory once, before publishing the lock or opening the vault', async t => {
  const {dir, lock, start} = profile(t);
  const secure = privateDirectories.privateDirectoryAsync;
  const calls = [];
  t.mock.method(privateDirectories, 'privateDirectoryAsync', async target => {
    calls.push({target, locked:fs.existsSync(lock), key:fs.existsSync(path.join(dir, 'vault.key'))});
    return secure(target);
  });
  const {dashboard, ipc} = await start();
  await close(dashboard);
  await close(ipc);
  assert.deepEqual(calls, [{target:dir, locked:false, key:false}]);
  assert.ok(!fs.existsSync(lock));
});

test('permission changes after startup keep the original lock eligible for cleanup', async t => {
  const {dir, lock, acquire} = profile(t);
  const release = await acquire();
  // Another launch can refresh inherited access rules while a router is running.
  if (process.platform === 'win32') {
    await privateDirectories.privateDirectoryAsync(dir);
  } else {
    fs.chmodSync(lock, 0o400);
    fs.chmodSync(lock, 0o600);
  }
  await release();
  assert.ok(!fs.existsSync(lock));
});

test('cleanup preserves a PID overwritten in place', async t => {
  const {lock, acquire} = profile(t);
  const release = await acquire();
  const replacement = String(process.pid).replace(/^./, c => c === '1' ? '2' : '1');
  fs.writeFileSync(lock, replacement);
  await release();
  assert.equal(fs.readFileSync(lock, 'utf8'), replacement);
});

test('an active router wins even with a missing or empty lock and a different dashboard port', async t => {
  const {dir, lock, socket, start} = profile(t);
  const app = await start();
  const login = fs.readFileSync(path.join(dir, 'dashboard-login.txt'));
  for (const value of ['missing', 'empty']) {
    if (value === 'missing') fs.unlinkSync(lock);
    else fs.writeFileSync(lock, '');
    await assert.rejects(start(), {code:'running'});
    assert.ok(app.ipc.listening && app.dashboard.listening);
    assert.equal(fs.existsSync(lock), value !== 'missing');
    assert.ok(login.equals(fs.readFileSync(path.join(dir, 'dashboard-login.txt'))));
    const client = net.createConnection(socket);
    await once(client, 'connect');
    client.destroy();
  }
});

test('one refused connection during a concurrent bind does not displace a starting router', {skip:process.platform === 'win32'}, async t => {
  const {socket, acquire, servers} = profile(t);
  const other = net.createServer().listen(socket);
  servers.push(other);
  await once(other, 'listening');
  const original = fs.lstatSync(socket);
  t.mock.method(net, 'createConnection', () => {
    const client = new net.Socket();
    process.nextTick(() => client.destroy(Object.assign(new Error(), {code:'ECONNREFUSED'})));
    return client;
  }, {times:1});
  await assert.rejects(acquire(), {code:'running'});
  assert.equal(fs.lstatSync(socket).ino, original.ino);
});

test('a failed PID write leaves no partial lock or open socket', async t => {
  const {lock, socket, start} = profile(t);
  t.mock.method(fs, 'writeFileSync', () => {
    throw Object.assign(new Error('synthetic disk failure'), {code:'ENOSPC'});
  }, {times:1});
  await assert.rejects(start(), {code:'disk'});
  assert.ok(!fs.existsSync(lock));
  if (process.platform !== 'win32') assert.ok(!fs.existsSync(socket));
});

test('concurrent starts recover a stale lock and socket exactly once and keep the saved profile', async t => {
  const {dir, lock, socket, start, servers} = profile(t);
  const store = await Store.open(dir);
  new Router(store, null);
  store.data.settings.menuBar = 'icon';
  store.save();
  const files = ['vault.key', 'vault.enc'].map(name => path.join(dir, name));
  const before = files.map(file => fs.readFileSync(file));
  fs.writeFileSync(lock, String(process.pid));
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(lock, old, old);
  if (process.platform !== 'win32') {
    const abandoned = net.createServer().listen(socket + '.old');
    servers.push(abandoned);
    await once(abandoned, 'listening');
    fs.renameSync(socket + '.old', socket);
    await close(abandoned);
    assert.ok(fs.statSync(socket).isSocket());
  }
  const results = await Promise.allSettled([start(), start()]);
  const winners = results.filter(r => r.status === 'fulfilled');
  assert.equal(winners.length, 1);
  const loser = results.find(r => r.status === 'rejected');
  assert.ok(['starting', 'running'].includes(loser.reason.code), loser.reason.code);
  const {router, dashboard, ipc} = winners[0].value;
  assert.equal(router.store.data.settings.menuBar, 'icon');
  assert.ok(files.every((file, i) => before[i].equals(fs.readFileSync(file))));
  assert.equal(fs.readFileSync(lock, 'utf8'), String(process.pid));
  await close(dashboard);
  assert.ok(fs.existsSync(lock));
  await close(ipc);
  assert.ok(!fs.existsSync(lock));
});

test('an occupied port releases the lock and socket before touching profile data', async t => {
  const {dir, lock, socket, start, servers} = profile(t);
  const other = net.createServer().listen(0, '127.0.0.1');
  servers.push(other);
  await once(other, 'listening');
  const {port} = other.address();
  await assert.rejects(start(port), {code:'portBusy', message:new RegExp(String(port))});
  assert.ok(!fs.existsSync(lock));
  if (process.platform !== 'win32') assert.ok(!fs.existsSync(socket));
  assert.ok(!fs.existsSync(path.join(dir, 'vault.key')));
  await close(other);
  const app = await start(port);
  assert.ok(app.dashboard.listening && app.ipc.listening);
});

test('vault failures preserve saved data and allow a retry in the same process', async t => {
  const {dir, lock, start} = profile(t);
  const vault = path.join(dir, 'vault.enc'), key = path.join(dir, 'vault.key');
  const port = await freePort();
  fs.writeFileSync(vault, 'synthetic unreadable data');
  await assert.rejects(start(port), {code:'missingKey', message:/encryption key/});
  assert.ok(!fs.existsSync(lock) && !fs.existsSync(key));
  fs.writeFileSync(key, Buffer.alloc(32));
  await assert.rejects(start(port), {code:'vault', message:/saved connections/});
  assert.ok(!fs.existsSync(lock));
  assert.equal(fs.readFileSync(vault, 'utf8'), 'synthetic unreadable data');
  assert.ok(fs.readFileSync(key).equals(Buffer.alloc(32)));
});

test('unexpected files and unsafe socket paths are left alone', {skip:process.platform === 'win32'}, async t => {
  const {dir, lock, socket, start} = profile(t);
  fs.writeFileSync(socket, 'keep');
  await assert.rejects(start(), {code:'ipc'});
  assert.equal(fs.readFileSync(socket, 'utf8'), 'keep');
  assert.ok(!fs.existsSync(lock));
  await assert.rejects(main({dir:path.join(dir, 'x'.repeat(110))}), {code:'socketPath'});
  fs.unlinkSync(socket);
  fs.symlinkSync('unrelated', lock);
  await assert.rejects(start(), {code:'lock'});
  assert.ok(fs.lstatSync(lock).isSymbolicLink());
});

test('startup messages identify the failed step without reflecting paths, credentials or other exceptions', () => {
  for (const [code, stage, expected] of [['EACCES', 'vault', 'directory'], ['ENOSPC', 'lock', 'disk'],
    ['EADDRINUSE', 'ipc', 'ipc'], ['UNKNOWN', 'desktop', 'desktop'], ['UNKNOWN', 'window', 'window']]) {
    const error = Object.assign(new Error('private data'), {code, path:'/private/path'});
    const failure = startup.startupError(error, stage, 43127);
    assert.equal(failure.code, expected);
    assert.equal(startup.startupError(failure, 'desktop'), failure);
    assert.doesNotMatch(failure.message, /private|43127|already running/);
  }
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], {
    env:{...process.env, ROUTER_PORT:'invalid', ROUTER_DATA_DIR:'private-test-path'}, encoding:'utf8',
  });
  assert.equal(child.status, 1);
  assert.match(child.stderr, /ROUTER_PORT/);
  assert.doesNotMatch(child.stderr, /private-test-path/);
});

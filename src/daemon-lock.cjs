const fs = require('node:fs');
const {once} = require('node:events');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {StartupError, startupError} = require('./startup-errors.cjs');

const stat = file => fs.lstatSync(file, {throwIfNoEntry:false});
const sameEntry = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino;
const sameFile = (a, b) => sameEntry(a, b) && a.ctimeMs === b.ctimeMs;

function processMayOwnLock(file, info) {
  if (!info.isFile()) throw new StartupError('lock');
  const text = info.size <= 32 ? fs.readFileSync(file, 'utf8').trim() : '';
  const pid = /^[1-9]\d{0,9}$/.test(text) ? Number(text) : 0;
  // A PID from a previous boot cannot identify the current owner. Never pass
  // zero, a process group, or an out-of-range value to process.kill.
  if (!pid || pid > 0x7fffffff) return false;
  try {
    if (info.mtimeMs < Date.now() - os.uptime() * 1000 - 1000) return false;
  } catch { /* If uptime is restricted, keep protecting a live PID. */ }
  try { process.kill(pid, 0); return true; }
  catch (error) {
    if (error.code === 'ESRCH') return false;
    throw new StartupError('lock', {cause:error});
  }
}

function assertMigrationIdle(dir) {
  const file = path.join(dir, 'daemon.lock');
  const previous = stat(file);
  if (previous && processMayOwnLock(file, previous)) throw new StartupError('migration');
}

// Probe the private endpoint without sending a request or reading credentials.
// Only an absent Windows pipe or a refused Unix socket permits recovery.
function checkEndpoint(socket) {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(socket);
    client.setTimeout(1500, () => {
      client.destroy();
      reject(new StartupError('lock'));
    });
    client.once('connect', () => {
      client.destroy();
      reject(new StartupError('running'));
    });
    client.once('error', error => {
      if (error.code === (process.platform === 'win32' ? 'ENOENT' : 'ECONNREFUSED')) resolve();
      else if (error.code === 'ENOENT') reject(new StartupError('starting'));
      else reject(new StartupError('lock', {cause:error}));
    });
  });
}

async function acquireDaemonLock(dir, socket, ipc) {
  const file = path.join(dir, 'daemon.lock');
  const previous = stat(file);
  const unix = process.platform !== 'win32';
  const endpoint = unix && stat(socket);
  if (previous && !previous.isFile()) throw new StartupError('lock');
  if (endpoint && !endpoint.isSocket()) throw new StartupError('ipc');
  if (endpoint || !unix) await checkEndpoint(socket);
  // Unix publishes the socket path between bind() and listen(). A competing
  // launch can see a brief refusal while the first one is still starting.
  if (endpoint) {
    await delay(50);
    if (!sameFile(endpoint, stat(socket))) throw new StartupError('starting');
    await checkEndpoint(socket);
  }

  // Only the process that binds the socket or pipe may replace the PID file.
  // Two simultaneous launches can both have observed the same stale file.
  try {
    if (endpoint) {
      if (!sameFile(endpoint, stat(socket))) throw new StartupError('starting');
      fs.unlinkSync(socket);
    }
    ipc.listen(socket);
    await once(ipc, 'listening');
    if (unix) fs.chmodSync(socket, 0o600);
  } catch (error) {
    if (['EADDRINUSE', 'EEXIST', 'ENOENT'].includes(error.code)) throw new StartupError('starting');
    throw startupError(error, 'ipc');
  }

  if (previous) {
    if (!sameFile(previous, stat(file))) throw new StartupError('starting');
    // Older versions write the PID before listening. Protect that startup
    // window without letting an unrelated process hold a stale PID forever.
    if (Date.now() - previous.mtimeMs < 30_000 && processMayOwnLock(file, previous)) {
      throw new StartupError('starting');
    }
    fs.unlinkSync(file);
  }

  return publishLock(file);
}

function removeOwnedLock(file, owned, pid) {
  try {
    const current = stat(file);
    if (pid === undefined) {
      // The write failed while the descriptor was still open.
      if (sameFile(owned, current)) fs.unlinkSync(file);
      return;
    }
    // A competing launch can refresh inherited Windows permissions, changing
    // ctime without changing the file or its contents. Check both, then guard
    // against replacement during the read with a fresh metadata comparison.
    if (!sameEntry(owned, current) || !current.isFile() ||
        owned.birthtimeMs !== current.birthtimeMs || owned.mtimeMs !== current.mtimeMs ||
        current.size !== pid.length || fs.readFileSync(file, 'utf8') !== pid) return;
    if (sameFile(current, stat(file))) fs.unlinkSync(file);
  } catch { /* A later launch can recover a leftover lock. */ }
}

function publishLock(file) {
  const pid = String(process.pid);
  let descriptor, written;
  try {
    descriptor = fs.openSync(file, 'wx', 0o600);
    fs.writeFileSync(descriptor, pid);
    written = fs.fstatSync(descriptor);
  } catch (error) {
    if (descriptor !== undefined) removeOwnedLock(file, fs.fstatSync(descriptor));
    if (error.code === 'EEXIST') throw new StartupError('starting');
    throw error;
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
  // Windows can finalize write timestamps on close. Verify the file and
  // PID before recording its final metadata for exit cleanup.
  const owned = stat(file);
  if (!sameEntry(written, owned) || !owned.isFile() || owned.size !== pid.length ||
      fs.readFileSync(file, 'utf8') !== pid) throw new StartupError('starting');
  function release() {
    process.off('exit', release);
    removeOwnedLock(file, owned, pid);
  }
  process.once('exit', release);
  return release;
}

module.exports = {acquireDaemonLock, assertMigrationIdle};

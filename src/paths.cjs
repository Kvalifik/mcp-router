const fs = require('node:fs');
const path = require('node:path');
const {assertMigrationIdle} = require('./daemon-lock.cjs');
function migrateUserData(appData) {
 const old = path.join(appData, 'WebflowRouter'), current = path.join(appData, 'MCPRouter');
 if (fs.existsSync(old) && !fs.existsSync(current)) {
  assertMigrationIdle(path.join(old, 'router'));
  fs.renameSync(old, current);
 }
 return current;
}
function currentSocket(socket) {
 return socket.replace(/([/\\])WebflowRouter([/\\]router[/\\]router\.sock)$/, '$1MCPRouter$2');
}
function ipcEndpoint(socket, platform = process.platform) {
 if (platform !== 'win32') return socket;
 const hash = require('node:crypto').createHash('sha256').update(path.win32.resolve(socket).toLowerCase()).digest('hex');
 return '\\\\.\\pipe\\mcp-router-' + hash;
}
module.exports = {migrateUserData, currentSocket, ipcEndpoint};

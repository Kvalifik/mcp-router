// Only fixed descriptions and a validated port may reach the dialog or stderr.
// Filesystem and crypto exceptions can contain private paths or saved data.
const messages = {
  running: 'MCP Router is already using this data folder. Open the running copy or quit it completely before trying again.',
  starting: 'Another copy may still be starting. Wait 30 seconds and try again. If it is running, quit it completely first.',
  migration: 'Quit the previous router before moving its saved connections. Then reopen MCP Router.',
  lock: 'MCP Router could not verify exclusive access to its data folder. Check the folder permissions and try again. Leave the saved files in place.',
  directory: 'MCP Router could not access its data folder. Check that your account can read and write the folder and try again.',
  disk: 'There is not enough space to save router data. Free some disk space and try again.',
  missingKey: 'The encryption key for your saved connections is missing. Keep the data folder intact and contact support before restoring a backup.',
  vault: 'MCP Router could not open your saved connections. Keep the data folder intact and contact support for help recovering it.',
  portBusy: port => `Port ${port} is already in use. Quit the app using this port and try again.`,
  port: 'The dashboard port must be a number from 1024 to 65535. Check ROUTER_PORT and try again.',
  dashboard: 'MCP Router could not start its local dashboard. Check that local connections are allowed and try again.',
  socketPath: 'The data folder path is too long for the local connection. Use a shorter path or contact support for help moving the folder.',
  ipc: 'MCP Router could not open its local connection to AI apps. Check access to the data folder and try again.',
  server: 'MCP Router could not finish starting its local service. Try again. If this continues, contact support.',
  window: 'MCP Router could not open the dashboard window. Reopen the app. If this continues, contact support.',
  desktop: 'MCP Router could not finish starting the desktop app. Reopen the app. If this continues, contact support.',
};

class StartupError extends Error {
  constructor(reason, options) {
    super(reason === 'portBusy' ? messages.portBusy(options.port) : messages[reason], options);
    this.code = reason;
  }
}

function startupError(error, stage, port) {
  if (error instanceof StartupError) return error;
  if (stage === 'dashboard' && error?.code === 'EADDRINUSE' && Number.isInteger(port)) {
    return new StartupError('portBusy', {port, cause:error});
  }
  if (['ENOSPC', 'EDQUOT'].includes(error?.code)) return new StartupError('disk', {cause:error});
  if (['directory', 'vault', 'lock'].includes(stage) &&
      ['EACCES', 'EPERM', 'EROFS', 'ENOTDIR', 'EISDIR', 'ENOENT'].includes(error?.code)) {
    return new StartupError('directory', {cause:error});
  }
  return new StartupError(stage, {cause:error});
}

module.exports = {StartupError, startupError};

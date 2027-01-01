const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Resolve shared views against the standalone clinic runtime, including React's JSX runtime.
const ui = path.resolve(__dirname, '../../packages/ui');
config.watchFolders.push(ui);
config.resolver.resolveRequest = (context, name, platform) => {
  if (context.originModulePath.startsWith(ui + path.sep) && !name.startsWith('.')) {
    return context.resolveRequest(
      { ...context, originModulePath: path.join(__dirname, 'App.js') },
      name,
      platform,
    );
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;

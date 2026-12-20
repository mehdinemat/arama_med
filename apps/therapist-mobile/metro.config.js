const path = require('path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const root = path.resolve(__dirname, '../..')
module.exports = mergeConfig(getDefaultConfig(__dirname), {
  watchFolders: [root],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    unstable_enablePackageExports: true,
    resolveRequest(context, name, platform) {
      if (name === 'react' || name.startsWith('react/') || name === 'react-native') {
        return { type: 'sourceFile', filePath: require.resolve(name, { paths: [__dirname] }) }
      }
      return context.resolveRequest(context, name, platform)
    },
  },
})

const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [
  ...(config.watchFolders ?? []),
  path.resolve(workspaceRoot, "lib"),
  path.resolve(workspaceRoot, "node_modules"),
  path.resolve(projectRoot, "node_modules"),
];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

config.resolver.blockList = [
  /.*\/\.local\/.*/,
  /.*\/\.git\/.*/,
  /.*\/artifacts\/api-server\/.*/,
  /.*\/artifacts\/admin-panel\/.*/,
  /.*\/artifacts\/fc-career-manager\/.*/,
  /.*\/artifacts\/mockup-sandbox\/.*/,
];

config.resolver.disableHierarchicalLookup = false;

module.exports = config;

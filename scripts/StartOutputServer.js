import { WorkspaceOutputServer } from "../src/index.js";

const server = new WorkspaceOutputServer({
  projectRoot: process.cwd()
});

const config = await server.start();
console.log(`Workspace output server listening on ${config.origin}${config.routePath}`);

const shutdown = async () => {
  await server.stop();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

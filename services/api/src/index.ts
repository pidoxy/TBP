import "dotenv/config";
import { createServer } from "node:http";
import { createApp } from "./app";
import { buildDeps } from "./bootstrap";
import { loadConfig } from "./config";
import { attachRealtime } from "./realtime/ws";

const cfg = loadConfig();
const deps = buildDeps(cfg);
const server = createServer(createApp(deps));
const io = attachRealtime(server, deps);

// Liveness comes up immediately; dependencies are checked by /ready (docs/11 §6).
server.listen(cfg.PORT, () => deps.log.info({ port: cfg.PORT, env: cfg.NODE_ENV }, "api listening"));

const shutdown = async (sig: string) => {
  deps.log.info({ sig }, "shutting down");
  io.close(); server.close();
  await deps.jobs.drain().catch(() => undefined);
  await deps.unscopedDb.$disconnect();
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

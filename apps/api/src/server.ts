import { createApp } from "./app.js";
import { env } from "./config/env.js";

const app = createApp(env.WEB_ORIGIN);
const server = app.listen(env.API_PORT, env.API_HOST, () => {
  console.info(`Anithium Motion Studio API listening on http://${env.API_HOST}:${env.API_PORT}`);
});

function shutdown(signal: string) {
  console.info(`${signal} received. Closing API server.`);
  server.close((error) => {
    if (error) {
      console.error("API server shutdown failed:", error);
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

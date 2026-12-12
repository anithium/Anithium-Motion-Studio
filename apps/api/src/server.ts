import "dotenv/config";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./infrastructure/database/prisma.js";

const app = createApp(env.WEB_ORIGIN);
const server = app.listen(env.API_PORT, env.API_HOST, () => {
  console.info(`Anithium Motion Studio API listening on http://${env.API_HOST}:${env.API_PORT}`);
});

let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.info(`${signal} received. Closing API server.`);

  server.close(async (serverError) => {
    try {
      await prisma.$disconnect();
    } catch (databaseError) {
      console.error("Database disconnect failed:", databaseError);
      process.exitCode = 1;
    }

    if (serverError) {
      console.error("API server shutdown failed:", serverError);
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

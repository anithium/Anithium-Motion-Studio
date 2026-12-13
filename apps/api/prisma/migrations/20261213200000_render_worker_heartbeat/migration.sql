CREATE TABLE "ServiceHeartbeat" (
  "service" VARCHAR(64) NOT NULL,
  "isRunning" BOOLEAN NOT NULL DEFAULT false,
  "lastHeartbeatAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ServiceHeartbeat_pkey" PRIMARY KEY ("service")
);

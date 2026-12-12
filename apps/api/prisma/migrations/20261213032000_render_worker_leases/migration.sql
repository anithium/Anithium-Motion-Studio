ALTER TABLE "RenderJob"
  ADD COLUMN "workerLeaseId" VARCHAR(64);

CREATE INDEX "RenderJob_status_updatedAt_idx"
  ON "RenderJob"("status", "updatedAt");

CREATE TYPE "ProjectStatus" AS ENUM ('DRAFT', 'PLANNING', 'READY_FOR_REVIEW', 'APPROVED', 'ARCHIVED');
CREATE TYPE "SceneVisualType" AS ENUM ('KINETIC_TYPOGRAPHY', 'ANIMATED_INTERFACE', 'DIAGRAM', 'OBJECT_ANIMATION', 'IMAGE', 'VIDEO');
CREATE TYPE "AssetType" AS ENUM ('IMAGE', 'VIDEO', 'AUDIO', 'FONT', 'OTHER');
CREATE TYPE "RenderJobStatus" AS ENUM ('QUEUED', 'RENDERING', 'COMPLETED', 'FAILED', 'CANCELLED');

CREATE TABLE "Project" (
  "id" TEXT NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "description" TEXT,
  "status" "ProjectStatus" NOT NULL DEFAULT 'DRAFT',
  "aspectRatio" VARCHAR(8) NOT NULL DEFAULT '9:16',
  "fps" INTEGER NOT NULL DEFAULT 30,
  "width" INTEGER NOT NULL DEFAULT 1080,
  "height" INTEGER NOT NULL DEFAULT 1920,
  "archivedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Scene" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "headline" VARCHAR(160),
  "body" VARCHAR(240),
  "kicker" VARCHAR(100),
  "narration" TEXT NOT NULL DEFAULT '',
  "visualType" "SceneVisualType" NOT NULL DEFAULT 'KINETIC_TYPOGRAPHY',
  "visualBrief" TEXT,
  "durationSeconds" DOUBLE PRECISION NOT NULL DEFAULT 5,
  "accentColor" VARCHAR(7),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "Scene_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectVersion" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MediaAsset" (
  "id" TEXT NOT NULL,
  "projectId" TEXT,
  "type" "AssetType" NOT NULL,
  "originalName" VARCHAR(255) NOT NULL,
  "storageKey" VARCHAR(500) NOT NULL,
  "mimeType" VARCHAR(127) NOT NULL,
  "sizeBytes" BIGINT NOT NULL,
  "checksumSha256" VARCHAR(64),
  "width" INTEGER,
  "height" INTEGER,
  "durationSeconds" DOUBLE PRECISION,
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMPTZ(3),
  CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RenderJob" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "status" "RenderJobStatus" NOT NULL DEFAULT 'QUEUED',
  "progress" INTEGER NOT NULL DEFAULT 0,
  "manifest" JSONB NOT NULL,
  "outputStorageKey" VARCHAR(500),
  "errorCode" VARCHAR(80),
  "errorMessage" TEXT,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "startedAt" TIMESTAMPTZ(3),
  "finishedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "RenderJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Scene_projectId_position_key" ON "Scene"("projectId", "position");
CREATE INDEX "Scene_projectId_position_idx" ON "Scene"("projectId", "position");
CREATE UNIQUE INDEX "ProjectVersion_projectId_version_key" ON "ProjectVersion"("projectId", "version");
CREATE INDEX "ProjectVersion_projectId_createdAt_idx" ON "ProjectVersion"("projectId", "createdAt" DESC);
CREATE UNIQUE INDEX "MediaAsset_storageKey_key" ON "MediaAsset"("storageKey");
CREATE INDEX "MediaAsset_projectId_createdAt_idx" ON "MediaAsset"("projectId", "createdAt" DESC);
CREATE INDEX "MediaAsset_type_createdAt_idx" ON "MediaAsset"("type", "createdAt" DESC);
CREATE INDEX "RenderJob_projectId_createdAt_idx" ON "RenderJob"("projectId", "createdAt" DESC);
CREATE INDEX "RenderJob_status_createdAt_idx" ON "RenderJob"("status", "createdAt");
CREATE INDEX "Project_updatedAt_idx" ON "Project"("updatedAt" DESC);
CREATE INDEX "Project_status_updatedAt_idx" ON "Project"("status", "updatedAt" DESC);
CREATE INDEX "Project_archivedAt_idx" ON "Project"("archivedAt");

ALTER TABLE "Scene" ADD CONSTRAINT "Scene_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectVersion" ADD CONSTRAINT "ProjectVersion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RenderJob" ADD CONSTRAINT "RenderJob_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "SceneAsset" (
  "id" TEXT NOT NULL,
  "sceneId" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SceneAsset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SceneAsset_sceneId_assetId_key" ON "SceneAsset"("sceneId", "assetId");
CREATE UNIQUE INDEX "SceneAsset_sceneId_position_key" ON "SceneAsset"("sceneId", "position");
CREATE INDEX "SceneAsset_assetId_idx" ON "SceneAsset"("assetId");

ALTER TABLE "SceneAsset"
  ADD CONSTRAINT "SceneAsset_sceneId_fkey"
  FOREIGN KEY ("sceneId") REFERENCES "Scene"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SceneAsset"
  ADD CONSTRAINT "SceneAsset_assetId_fkey"
  FOREIGN KEY ("assetId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

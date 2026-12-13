ALTER TABLE "Project"
  ADD COLUMN "audioLayers" JSONB NOT NULL DEFAULT '[]'::jsonb;

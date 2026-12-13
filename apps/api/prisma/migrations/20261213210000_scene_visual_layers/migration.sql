ALTER TABLE "Scene"
ADD COLUMN "visualLayers" JSONB NOT NULL DEFAULT '[]'::jsonb;

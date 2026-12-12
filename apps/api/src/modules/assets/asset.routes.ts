import { Router } from "express";
import {
  deleteAsset,
  downloadAsset,
  getAssetContent,
} from "./asset.controller.js";

export const assetRouter: Router = Router();

assetRouter.get("/:assetId/content", getAssetContent);
assetRouter.get("/:assetId/download", downloadAsset);
assetRouter.delete("/:assetId", deleteAsset);

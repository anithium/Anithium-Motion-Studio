import { Router } from "express";
import {
  listProjectAssets,
  uploadProjectAsset,
} from "./asset.controller.js";
import { uploadSingleAsset } from "./asset-upload.middleware.js";

export const projectAssetRouter: Router = Router({ mergeParams: true });

projectAssetRouter.get("/", listProjectAssets);
projectAssetRouter.post("/", uploadSingleAsset, uploadProjectAsset);

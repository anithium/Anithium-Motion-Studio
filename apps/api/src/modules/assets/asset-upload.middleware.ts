import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import multer from "multer";
import type { RequestHandler } from "express";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import { supportedAssetTypes } from "./file-signature.js";

const temporaryDirectory = env.MEDIA_UPLOAD_TEMP_DIRECTORY;

const storage = multer.diskStorage({
  destination(_request, _file, callback) {
    void mkdir(temporaryDirectory, { recursive: true })
      .then(() => callback(null, temporaryDirectory))
      .catch((error: unknown) => callback(error as Error, temporaryDirectory));
  },
  filename(_request, _file, callback) {
    callback(null, randomUUID());
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024,
    files: 1,
    fields: 0,
    parts: 1,
    fieldNameSize: 64,
  },
  fileFilter(_request, file, callback) {
    if (!Object.hasOwn(supportedAssetTypes, file.mimetype)) {
      callback(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "This file type is not supported."));
      return;
    }

    callback(null, true);
  },
});

export const uploadSingleAsset: RequestHandler = (request, response, next) => {
  upload.single("file")(request, response, (error: unknown) => {
    if (error) {
      next(error);
      return;
    }

    next();
  });
};

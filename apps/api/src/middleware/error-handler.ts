import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../errors/app-error.js";

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "The request contains invalid data.",
        details: error.flatten(),
      },
    });
    return;
  }

  const prismaCode = getErrorCode(error);

  if (prismaCode === "LIMIT_FILE_SIZE") {
    response.status(413).json({
      error: { code: "UPLOAD_TOO_LARGE", message: "The uploaded file exceeds the server upload limit." },
    });
    return;
  }

  if (prismaCode?.startsWith("LIMIT_")) {
    response.status(400).json({
      error: { code: "UPLOAD_LIMIT_EXCEEDED", message: "The upload contains too many files or form fields." },
    });
    return;
  }
  if (prismaCode === "P2025") {
    response.status(404).json({
      error: { code: "RESOURCE_NOT_FOUND", message: "The requested resource was not found." },
    });
    return;
  }

  if (prismaCode === "P2002") {
    response.status(409).json({
      error: { code: "RESOURCE_CONFLICT", message: "A resource with these values already exists." },
    });
    return;
  }

  if (prismaCode === "P2003") {
    response.status(400).json({
      error: { code: "RELATIONSHIP_INVALID", message: "A related resource does not exist." },
    });
    return;
  }

  console.error("Unhandled API error:", error);
  response.status(500).json({
    error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." },
  });
};

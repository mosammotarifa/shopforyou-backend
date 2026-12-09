import { Request, Response, NextFunction } from "express";
import { MongoServerError } from "mongodb";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";

const formatDuplicateKeyMessage = (error: MongoServerError): string => {
  const keyPattern = (error as MongoServerError & { keyPattern?: Record<string, unknown> }).keyPattern;
  const duplicateField = keyPattern ? Object.keys(keyPattern)[0] : undefined;

  if (duplicateField) {
    return `Duplicate value for ${duplicateField}`;
  }

  return "Duplicate resource already exists";
};

export const notFoundHandler = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  next(new AppError(`Route not found: ${req.originalUrl}`, 404));
};

export const errorHandler = (
  error: Error,
  _req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (res.headersSent) {
    next(error);
    return;
  }

  let statusCode = 500;
  let message = "Internal server error";

  if (error instanceof AppError) {
    statusCode = error.statusCode;
    message = error.message;
  } else if (
    error instanceof SyntaxError &&
    "status" in error &&
    error.status === 400
  ) {
    statusCode = 400;
    message = "Invalid JSON payload";
  } else if (error instanceof MongoServerError && error.code === 11000) {
    statusCode = 409;
    message = formatDuplicateKeyMessage(error);
  } else if (error.name === "BSONError") {
    statusCode = 400;
    message = "Invalid identifier format";
  }

  if (statusCode === 500) {
    console.error(error);
  }

  sendResponse(res, statusCode, {
    success: false,
    message,
  });
};

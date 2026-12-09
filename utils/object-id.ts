import { ObjectId } from "mongodb";
import { AppError } from "./app-error.js";

export const parseObjectId = (idParam: unknown, label: string): ObjectId => {
  if (typeof idParam !== "string" || !ObjectId.isValid(idParam)) {
    throw new AppError(`Invalid ${label}`, 400);
  }

  return new ObjectId(idParam);
};

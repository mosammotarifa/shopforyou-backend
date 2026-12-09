import { Request, Response, NextFunction } from "express";
import { AuthenticatedRequest } from "./auth.middleware.js";
import { collections } from "../config/collection.js";
import { AppError } from "../utils/app-error.js";

export const requireApprovedSeller = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;

    if (!user) {
      throw new AppError("Authentication required", 401);
    }

    if (user.role !== "seller") {
      throw new AppError("Seller access required", 403);
    }

    const store = await collections.stores.findOne({
      sellerId: user.id,
      status: "approved",
    });

    if (!store) {
      throw new AppError(
        "Your store must be approved before managing products",
        403
      );
    }

    (req as AuthenticatedRequest).store = store;

    next();
  } catch (error) {
    next(error);
  }
};

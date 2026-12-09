
import type { Request, Response, NextFunction } from "express";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";
import { parseObjectId } from "../utils/object-id.js";

export const getPendingProducts = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const products = await collections.products
      .find({ status: "pending_review" })
      .sort({ createdAt: -1 })
      .toArray();

    sendResponse(res, 200, {
      success: true,
      message: "Pending products retrieved successfully",
      data: products,
    });
  } catch (error) {
    next(error);
  }
};

export const approveProduct = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const admin = (req as AuthenticatedRequest).user;
    const productId = parseObjectId(req.params.id, "product ID");

    const result = await collections.products.updateOne(
      {
        _id: productId,
        status: "pending_review",
      },
      {
        $set: {
          status: "active",
          approvedBy: admin.id,
          approvedAt: new Date(),
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      throw new AppError("Pending product not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Product approved successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const rejectProduct = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const admin = (req as AuthenticatedRequest).user;
    const productId = parseObjectId(req.params.id, "product ID");
    const { reason } = req.body as { reason: string };

    const result = await collections.products.updateOne(
      {
        _id: productId,
        status: "pending_review",
      },
      {
        $set: {
          status: "rejected",
          rejectionReason: reason.trim(),
          rejectedBy: admin.id,
          rejectedAt: new Date(),
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      throw new AppError("Pending product not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Product rejected successfully",
    });
  } catch (error) {
    next(error);
  }
};

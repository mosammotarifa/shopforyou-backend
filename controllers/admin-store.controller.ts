import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { Store, StoreStatus } from "../types/store.types.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";
import { parseObjectId } from "../utils/object-id.js";

const ALLOWED_STORE_STATUSES: readonly StoreStatus[] = [
  "pending",
  "approved",
  "rejected",
  "suspended",
];

const updateStoreApproval = async (
  storeId: string,
  status: "approved" | "rejected",
  updateFields: Record<string, unknown>
) => {
  const _id = parseObjectId(storeId, "store ID");
  const session = client.startSession();
  let updatedStore: Store | null = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();

      const store = await collections.stores.findOneAndUpdate(
        { _id, status: "pending" },
        {
          $set: {
            status,
            ...updateFields,
            updatedAt: now,
          },
        },
        { returnDocument: "after", session }
      );

      if (!store) {
        throw new AppError("Pending store not found", 404);
      }

      if (typeof store.sellerId === "string" && ObjectId.isValid(store.sellerId)) {
        await collections.users.updateOne(
          { _id: new ObjectId(store.sellerId) },
          {
            $set: {
              sellerStatus: status,
              updatedAt: now,
            },
          },
          { session }
        );
      }

      updatedStore = store;
    });
  } finally {
    await session.endSession();
  }

  return updatedStore;
};

export const getAllStores = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const statusQuery = req.query.status;
    const filter: Record<string, unknown> = {};

    if (typeof statusQuery === "string" && statusQuery.length > 0) {
      if (!ALLOWED_STORE_STATUSES.includes(statusQuery as StoreStatus)) {
        throw new AppError("Invalid store status filter", 400);
      }
      filter.status = statusQuery;
    }

    const stores = await collections.stores
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    sendResponse(res, 200, {
      success: true,
      message: "Stores fetched successfully",
      data: stores,
    });
  } catch (error) {
    next(error);
  }
};

export const approveStore = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const admin = (req as AuthenticatedRequest).user;
    const storeId = String(req.params.id);

    const updatedStore = await updateStoreApproval(storeId, "approved", {
      rejectionReason: null,
      approvedBy: admin.id,
      approvedAt: new Date(),
    });

    sendResponse(res, 200, {
      success: true,
      message: "Store approved successfully",
      data: updatedStore,
    });
  } catch (error) {
    next(error);
  }
};

export const rejectStore = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const storeId = String(req.params.id);
    const { rejectionReason } = req.body as { rejectionReason: string };

    const updatedStore = await updateStoreApproval(storeId, "rejected", {
      rejectionReason: rejectionReason.trim(),
      approvedBy: null,
      approvedAt: null,
    });

    sendResponse(res, 200, {
      success: true,
      message: "Store rejected successfully",
      data: updatedStore,
    });
  } catch (error) {
    next(error);
  }
};

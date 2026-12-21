
import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";

export const createStore = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;

    const existingStore = await collections.stores.findOne({
      sellerId: user.id,
    });

    if (existingStore) {
      throw new AppError("You already have a store", 409);
    }

    const { name, description, email, phone, address, logo, banner } =
      req.body as {
        name: string;
        description: string;
        email?: string;
        phone?: string;
        address: string;
        logo?: string;
        banner?: string;
      };

    const resolvedEmail = email?.trim() || user.email;
    const resolvedPhone =
      phone?.trim() || (typeof user.phone === "string" ? user.phone.trim() : "");

    const baseSlug = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    if (!baseSlug) {
      throw new AppError("Invalid store name", 400);
    }

    const slug = `${baseSlug}-${new ObjectId().toHexString().slice(-6)}`;

    const storeData = {
      sellerId: user.id,
      name: name.trim(),
      slug,
      description,
      email: resolvedEmail,
      phone: resolvedPhone,
      address,
      logo,
      banner,
      status: "pending" as const,
      approvedBy: null,
      approvedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await collections.stores.insertOne(storeData);

    sendResponse(res, 201, {
      success: true,
      message: "Store created successfully. Waiting for admin approval.",
      data: {
        _id: result.insertedId,
        ...storeData,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMyStore = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;

    const store = await collections.stores.findOne({
      sellerId: user.id,
    });

    if (!store) {
      throw new AppError("Store not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Store retrieved successfully",
      data: store,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMyStore = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;

    const allowedFields = [
      "name",
      "description",
      "email",
      "phone",
      "address",
      "logo",
      "banner",
    ] as const;

    const updates: Partial<Record<(typeof allowedFields)[number], string>> = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    const result = await collections.stores.updateOne(
      { sellerId: user.id },
      {
        $set: {
          ...updates,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      throw new AppError("Store not found", 404);
    }

    const updatedStore = await collections.stores.findOne({
      sellerId: user.id,
    });

    sendResponse(res, 200, {
      success: true,
      message: "Store updated successfully",
      data: updatedStore,
    });
  } catch (error) {
    next(error);
  }
};

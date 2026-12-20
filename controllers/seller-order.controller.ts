import type { Request, Response, NextFunction } from "express";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import {
  ensureOrderFulfillable,
  syncParentOrderStatus,
} from "../services/order-status.service.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";

export const getMySellerOrders = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sellerId = (req as AuthenticatedRequest).user.id;

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      collections.subOrders
        .find({ sellerId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collections.subOrders.countDocuments({ sellerId }),
    ]);

    res.status(200).json({
      success: true,
      message: "Seller orders retrieved successfully",
      data: {
        orders,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getSellerOrderDetails = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sellerId = (req as AuthenticatedRequest).user.id;
    const orderId = parseObjectId(req.params.id, "order ID");

    const order = await collections.subOrders.findOne({
      _id: orderId,
      sellerId,
    });

    if (!order) {
      throw new AppError("Order not found", 404);
    }

    res.status(200).json({
      success: true,
      message: "Order details retrieved successfully",
      data: order,
    });
  } catch (error) {
    next(error);
  }
};

export const updateSellerOrderStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sellerId = (req as AuthenticatedRequest).user.id;
    const orderId = parseObjectId(req.params.id, "order ID");
    const { status } = (req.body ?? {}) as { status?: unknown };

    const allowedTransitions: Record<string, string[]> = {
      pending: ["confirmed"],
      confirmed: ["processing"],
      processing: ["shipped"],
    };

    if (
      typeof status !== "string" ||
      !["confirmed", "processing", "shipped"].includes(status)
    ) {
      throw new AppError("Invalid order status", 400);
    }

    const order = await collections.subOrders.findOne({
      _id: orderId,
      sellerId,
    });

    if (!order) {
      throw new AppError("Order not found", 404);
    }

    await ensureOrderFulfillable(order.orderId);

    const nextStatuses = allowedTransitions[order.status] ?? [];

    if (!nextStatuses.includes(status)) {
      throw new AppError(
        `Cannot change order status from ${order.status} to ${status}`,
        400
      );
    }

    const nextStatus = status as "confirmed" | "processing" | "shipped";

    const updateResult = await collections.subOrders.updateOne(
      {
        _id: order._id,
        sellerId,
        status: order.status,
      },
      {
        $set: {
          status: nextStatus,
          updatedAt: new Date(),
        },
      }
    );

    if (updateResult.modifiedCount !== 1) {
      throw new AppError("Order status could not be updated", 409);
    }

    await syncParentOrderStatus(order.orderId);

    res.status(200).json({
      success: true,
      message: "Order status updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

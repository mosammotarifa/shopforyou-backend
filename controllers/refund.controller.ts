import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import type { Refund, RefundStatus } from "../types/refund.types.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";

const ALLOWED_REFUND_STATUSES: readonly RefundStatus[] = [
  "requested",
  "approved",
  "rejected",
  "processing",
  "completed",
  "failed",
];

const parseObjectId = (idParam: unknown, label: string): ObjectId => {
  if (typeof idParam !== "string" || !ObjectId.isValid(idParam)) {
    throw new AppError(`Invalid ${label}`, 400);
  }

  return new ObjectId(idParam);
};

export const requestRefund = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const session = client.startSession();

  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const { orderId, type, amount, reason } = req.body as {
      orderId: string;
      type?: "full" | "partial";
      amount?: number;
      reason: string;
    };

    const orderObjectId = parseObjectId(orderId, "order ID");
    let createdRefund: Refund | null = null;

    await session.withTransaction(async () => {
      const order = await collections.orders.findOne(
        {
          _id: orderObjectId,
          customerId,
        },
        { session },
      );

      if (!order) {
        throw new AppError("Order not found", 404);
      }

      if (order.paymentStatus === "refunded") {
        throw new AppError("This order has already been fully refunded", 400);
      }

      if (
        order.paymentStatus !== "paid" &&
        order.paymentStatus !== "partially_refunded"
      ) {
        throw new AppError("Only paid orders are eligible for a refund", 400);
      }

      const payment = await collections.payments.findOne(
        {
          orderId: order._id,
          customerId,
        },
        { session },
      );

      if (!payment) {
        throw new AppError("Payment record not found", 404);
      }

      if (payment.status === "refunded") {
        throw new AppError("This payment has already been fully refunded", 400);
      }

      if (payment.status !== "paid") {
        throw new AppError("Only paid payments can be refunded", 400);
      }

      const refundedAmount = payment.refundedAmount ?? 0;
      const refundPendingAmount = payment.refundPendingAmount ?? 0;
      const availableAmount =
        payment.amount - refundedAmount - refundPendingAmount;

      if (availableAmount <= 0) {
        throw new AppError(
          "No refundable amount remaining for this payment",
          400,
        );
      }

      const refundAmount = type === "full" ? availableAmount : (amount ?? availableAmount);

      if (type === "full" && amount !== undefined && amount !== availableAmount) {
        throw new AppError(
          `Full refund amount must match available balance (${availableAmount})`,
          400,
        );
      }

      if (
        !Number.isSafeInteger(refundAmount) ||
        refundAmount <= 0 ||
        refundAmount > availableAmount
      ) {
        throw new AppError(
          `Requested refund amount exceeds available balance (${availableAmount})`,
          400,
        );
      }

      const now = new Date();

      const reserveResult = await collections.payments.updateOne(
        {
          _id: payment._id,
          customerId,
          status: "paid",
          $expr: {
            $lte: [
              {
                $add: [
                  { $ifNull: ["$refundedAmount", 0] },
                  { $ifNull: ["$refundPendingAmount", 0] },
                  refundAmount,
                ],
              },
              "$amount",
            ],
          },
        },
        {
          $inc: { refundPendingAmount: refundAmount },
          $set: { updatedAt: now },
        },
        { session },
      );

      if (reserveResult.modifiedCount !== 1) {
        throw new AppError(
          "Refundable balance changed. Please try again.",
          409,
        );
      }

      const refund: Refund = {
        _id: new ObjectId(),
        orderId: order._id,
        paymentId: payment._id,
        customerId,
        amount: refundAmount,
        reason: reason.trim(),
        status: "requested",
        createdAt: now,
        updatedAt: now,
      };

      await collections.refunds.insertOne(refund, { session });
      createdRefund = refund;
    });

    sendResponse(res, 201, {
      success: true,
      message: "Refund request submitted successfully",
      data: createdRefund,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

export const getMyRefunds = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const statusQuery = req.query.status;

    const filter: { customerId: string; status?: RefundStatus } = {
      customerId,
    };

    if (typeof statusQuery === "string" && statusQuery.length > 0) {
      if (!ALLOWED_REFUND_STATUSES.includes(statusQuery as RefundStatus)) {
        throw new AppError("Invalid refund status filter", 400);
      }
      filter.status = statusQuery as RefundStatus;
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const [refunds, total] = await Promise.all([
      collections.refunds
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collections.refunds.countDocuments(filter),
    ]);

    sendResponse(res, 200, {
      success: true,
      message: "Refunds retrieved successfully",
      data: {
        refunds,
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

export const getRefundDetails = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const refundId = parseObjectId(req.params.id, "refund ID");

    const refund = await collections.refunds.findOne({
      _id: refundId,
      customerId,
    });

    if (!refund) {
      throw new AppError("Refund request not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Refund details retrieved successfully",
      data: refund,
    });
  } catch (error) {
    next(error);
  }
};

import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { type ClientSession, ObjectId } from "mongodb";
import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import {
  checkSSLCommerzRefundStatus,
  initiateSSLCommerzRefund,
} from "../services/sslcommerz-refund.service.js";
import type { Refund, RefundStatus } from "../types/refund.types.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";
import { parseObjectId } from "../utils/object-id.js";

const ALLOWED_REFUND_STATUSES: readonly RefundStatus[] = [
  "requested",
  "approved",
  "rejected",
  "processing",
  "completed",
  "failed",
];

const ALLOWED_REFUND_TRANSITIONS: Record<RefundStatus, RefundStatus[]> = {
  requested: ["approved", "rejected"],
  approved: ["completed", "failed", "rejected"],
  processing: ["completed", "failed"],
  rejected: [],
  completed: [],
  failed: [],
};

const releaseReservedRefundAmount = async (
  paymentId: ObjectId,
  amount: number,
  now: Date,
  session: ClientSession,
): Promise<void> => {
  const releaseResult = await collections.payments.updateOne(
    {
      _id: paymentId,
      refundPendingAmount: { $gte: amount },
    },
    {
      $inc: { refundPendingAmount: -amount },
      $set: { updatedAt: now },
    },
    { session },
  );

  if (releaseResult.modifiedCount !== 1) {
    throw new AppError("Failed to release reserved refund amount", 409);
  }
};

const finalizeCompletedRefundAmount = async (
  paymentId: ObjectId,
  amount: number,
  now: Date,
  session: ClientSession,
): Promise<void> => {
  const payment = await collections.payments.findOne(
    {
      _id: paymentId,
      refundPendingAmount: { $gte: amount },
    },
    { session },
  );

  if (!payment) {
    throw new AppError("Reserved payment balance not found", 409);
  }

  const nextRefundedAmount = (payment.refundedAmount ?? 0) + amount;
  const isFullyRefunded = nextRefundedAmount >= payment.amount;

  const completeResult = await collections.payments.updateOne(
    {
      _id: payment._id,
      refundPendingAmount: { $gte: amount },
    },
    {
      $inc: {
        refundPendingAmount: -amount,
        refundedAmount: amount,
      },
      $set: {
        ...(isFullyRefunded && { status: "refunded" }),
        updatedAt: now,
      },
    },
    { session },
  );

  if (completeResult.modifiedCount !== 1) {
    throw new AppError("Failed to finalize refunded payment amount", 409);
  }

  await collections.orders.updateOne(
    { _id: payment.orderId },
    {
      $set: {
        paymentStatus: isFullyRefunded ? "refunded" : "partially_refunded",
        updatedAt: now,
      },
    },
    { session },
  );
};

export const getAllRefunds = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { status, orderId, customerId } = req.query;

    const filter: {
      status?: RefundStatus;
      orderId?: ObjectId;
      customerId?: string;
    } = {};

    if (typeof status === "string" && status.length > 0) {
      if (!ALLOWED_REFUND_STATUSES.includes(status as RefundStatus)) {
        throw new AppError("Invalid refund status filter", 400);
      }
      filter.status = status as RefundStatus;
    }

    if (typeof orderId === "string" && orderId.length > 0) {
      filter.orderId = parseObjectId(orderId, "order ID");
    }

    if (typeof customerId === "string" && customerId.trim().length > 0) {
      filter.customerId = customerId.trim();
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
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

export const getAdminRefundDetails = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const refundId = parseObjectId(req.params.id, "refund ID");

    const refund = await collections.refunds.findOne({ _id: refundId });

    if (!refund) {
      throw new AppError("Refund request not found", 404);
    }

    const [order, payment] = await Promise.all([
      collections.orders.findOne({ _id: refund.orderId }),
      collections.payments.findOne(
        { _id: refund.paymentId },
        { projection: { gatewayResponse: 0 } },
      ),
    ]);

    sendResponse(res, 200, {
      success: true,
      message: "Refund details retrieved successfully",
      data: {
        refund,
        order,
        payment,
      },
    });
  } catch (error) {
    next(error);
  }
};

const markGatewayRefundFailed = async (
  refund: Refund,
  failureMessage: string,
): Promise<Refund | null> => {
  const failSession = client.startSession();
  let failedRefund: Refund | null = null;

  try {
    await failSession.withTransaction(async () => {
      const failNow = new Date();
      failedRefund = await collections.refunds.findOneAndUpdate(
        { _id: refund._id, status: "processing" },
        {
          $set: {
            status: "failed",
            failureReason: failureMessage,
            updatedAt: failNow,
          },
        },
        { returnDocument: "after", session: failSession },
      );

      if (!failedRefund) {
        throw new AppError("Refund status could not be updated", 409);
      }

      await releaseReservedRefundAmount(
        refund.paymentId,
        refund.amount,
        failNow,
        failSession,
      );
    });
  } finally {
    await failSession.endSession();
  }

  return failedRefund;
};

const submitRefundToGateway = async (
  existingRefund: Refund,
  extraLockFields: Partial<Refund>,
  res: Response,
): Promise<void> => {
  const payment = await collections.payments.findOne({
    _id: existingRefund.paymentId,
  });

  if (!payment || !payment.bankTransactionId) {
    throw new AppError(
      "Bank transaction ID is missing for this payment",
      400,
    );
  }

  // Save our unique refundTransactionId before contacting SSLCOMMERZ so retries never double-refund.
  const refundTransactionId =
    existingRefund.refundTransactionId ??
    `RF-${existingRefund._id.toHexString().slice(-8)}-${randomUUID().slice(0, 8)}`;

  const now = new Date();
  const lockedRefund = await collections.refunds.findOneAndUpdate(
    {
      _id: existingRefund._id,
      status: existingRefund.status,
      gatewayRefundId: { $exists: false },
    },
    {
      $set: {
        ...extraLockFields,
        status: "processing",
        refundTransactionId,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!lockedRefund) {
    throw new AppError("Refund is already being processed", 409);
  }

  try {
    const gatewayResult = await initiateSSLCommerzRefund({
      bankTransactionId: payment.bankTransactionId,
      refundTransactionId,
      amount: lockedRefund.amount,
      reason: lockedRefund.reason,
    });

    const gatewayStatus = (gatewayResult.status ?? "").trim().toLowerCase();

    if (gatewayStatus === "success" && gatewayResult.refund_ref_id) {
      const updated = await collections.refunds.findOneAndUpdate(
        { _id: lockedRefund._id, status: "processing" },
        {
          $set: {
            gatewayRefundId: gatewayResult.refund_ref_id,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );

      sendResponse(res, 200, {
        success: true,
        message:
          "Refund approved and initiated with SSLCOMMERZ. Verify status before completion.",
        data: updated,
      });
      return;
    }

    const failureMessage =
      gatewayResult.errorReason || "SSLCOMMERZ rejected the refund request";
    const failedRefund = await markGatewayRefundFailed(
      lockedRefund,
      failureMessage,
    );

    sendResponse(res, 400, {
      success: false,
      message: failureMessage,
      data: failedRefund,
    });
  } catch (gatewayError) {
    const failureMessage =
      gatewayError instanceof Error
        ? gatewayError.message
        : "SSLCOMMERZ refund request failed";
    await collections.refunds.updateOne(
      { _id: lockedRefund._id, status: "processing" },
      {
        $set: {
          failureReason: failureMessage,
          updatedAt: new Date(),
        },
      },
    );
    throw new AppError(failureMessage, 502);
  }
};

export const updateRefundStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const adminId = (req as AuthenticatedRequest).user.id;
    const refundId = parseObjectId(req.params.id, "refund ID");
    const { status, adminNote, failureReason } = req.body as {
      status: Exclude<RefundStatus, "requested" | "processing">;
      adminNote?: string;
      failureReason?: string;
    };

    if (status === "approved") {
      const existing = await collections.refunds.findOne({ _id: refundId });

      if (!existing) {
        throw new AppError("Refund request not found", 404);
      }

      if (existing.status !== "requested") {
        throw new AppError(
          `Cannot change refund status from ${existing.status} to ${status}`,
          400,
        );
      }

      const now = new Date();
      await submitRefundToGateway(
        existing,
        {
          reviewedBy: adminId,
          reviewedAt: now,
          ...(adminNote !== undefined && { adminNote: adminNote.trim() }),
        },
        res,
      );
      return;
    }

    if (status === "completed") {
      const existing = await collections.refunds.findOne({ _id: refundId });

      if (!existing) {
        throw new AppError("Refund request not found", 404);
      }

      if (existing.status !== "processing" || !existing.gatewayRefundId) {
        throw new AppError(
          "Only processing refunds with a gateway reference ID can be verified for completion",
          400,
        );
      }

      await syncRefundWithGateway(existing, res, adminNote);
      return;
    }

    const session = client.startSession();
    let updatedRefund: Refund | null = null;

    try {
      await session.withTransaction(async () => {
        const existing = await collections.refunds.findOne(
          { _id: refundId },
          { session },
        );

        if (!existing) {
          throw new AppError("Refund request not found", 404);
        }

        const allowedNext = ALLOWED_REFUND_TRANSITIONS[existing.status] ?? [];
        if (!allowedNext.includes(status)) {
          throw new AppError(
            `Cannot change refund status from ${existing.status} to ${status}`,
            400,
          );
        }

        const now = new Date();
        const setFields: Partial<Refund> = {
          status,
          updatedAt: now,
        };

        if (adminNote !== undefined) {
          setFields.adminNote = adminNote.trim();
        }
        if (existing.status === "requested") {
          setFields.reviewedBy = adminId;
          setFields.reviewedAt = now;
        }
        if (status === "failed" && failureReason !== undefined) {
          setFields.failureReason = failureReason.trim();
        }

        const updated = await collections.refunds.findOneAndUpdate(
          { _id: existing._id, status: existing.status },
          { $set: setFields },
          { returnDocument: "after", session },
        );

        if (!updated) {
          throw new AppError("Refund status could not be updated", 409);
        }

        if (status === "rejected" || status === "failed") {
          await releaseReservedRefundAmount(
            existing.paymentId,
            existing.amount,
            now,
            session,
          );
        }

        updatedRefund = updated;
      });
    } finally {
      await session.endSession();
    }

    sendResponse(res, 200, {
      success: true,
      message: `Refund ${status} successfully`,
      data: updatedRefund,
    });
  } catch (error) {
    next(error);
  }
};

export const processRefund = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const refundId = parseObjectId(req.params.id, "refund ID");

    const existingRefund = await collections.refunds.findOne({ _id: refundId });

    if (!existingRefund) {
      throw new AppError("Refund request not found", 404);
    }

    if (
      existingRefund.status !== "approved" &&
      !(
        existingRefund.status === "processing" &&
        existingRefund.refundTransactionId &&
        !existingRefund.gatewayRefundId
      )
    ) {
      throw new AppError(
        "Only approved refunds without an active gateway reference can be processed",
        400,
      );
    }

    await submitRefundToGateway(existingRefund, {}, res);
  } catch (error) {
    next(error);
  }
};

const syncRefundWithGateway = async (
  refund: Refund,
  res: Response,
  adminNote?: string,
): Promise<void> => {
  if (refund.status !== "processing" || !refund.gatewayRefundId) {
    throw new AppError(
      "Only processing refunds with a gateway reference ID can be verified",
      400,
    );
  }

  let checked;
  try {
    checked = await checkSSLCommerzRefundStatus(refund.gatewayRefundId);
  } catch (gatewayError) {
    const failureMessage =
      gatewayError instanceof Error
        ? gatewayError.message
        : "SSLCOMMERZ refund status query failed";
    throw new AppError(failureMessage, 502);
  }

  if (checked.outcome === "processing") {
    sendResponse(res, 200, {
      success: true,
      message: "Refund is still being processed by SSLCOMMERZ",
      data: {
        refund,
        gatewayStatus: checked.gatewayStatus,
      },
    });
    return;
  }

  const session = client.startSession();
  let updatedRefund: Refund | null = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();

      if (checked.outcome === "completed") {
        const updated = await collections.refunds.findOneAndUpdate(
          { _id: refund._id, status: "processing" },
          {
            $set: {
              status: "completed",
              ...(adminNote !== undefined && { adminNote: adminNote.trim() }),
              completedAt: now,
              updatedAt: now,
            },
          },
          { returnDocument: "after", session },
        );

        if (!updated) {
          throw new AppError("Refund status could not be finalized", 409);
        }

        await finalizeCompletedRefundAmount(
          refund.paymentId,
          refund.amount,
          now,
          session,
        );

        updatedRefund = updated;
      } else {
        const failureMessage =
          checked.errorReason || `SSLCOMMERZ refund ${checked.gatewayStatus}`;

        const updated = await collections.refunds.findOneAndUpdate(
          { _id: refund._id, status: "processing" },
          {
            $set: {
              status: "failed",
              ...(adminNote !== undefined && { adminNote: adminNote.trim() }),
              failureReason: failureMessage,
              updatedAt: now,
            },
          },
          { returnDocument: "after", session },
        );

        if (!updated) {
          throw new AppError("Refund status could not be updated", 409);
        }

        await releaseReservedRefundAmount(
          refund.paymentId,
          refund.amount,
          now,
          session,
        );

        updatedRefund = updated;
      }
    });
  } finally {
    await session.endSession();
  }

  sendResponse(res, 200, {
    success: true,
    message:
      checked.outcome === "completed"
        ? "Refund confirmed and completed"
        : "Refund failed or cancelled by gateway",
    data: {
      refund: updatedRefund,
      gatewayStatus: checked.gatewayStatus,
    },
  });
};

export const verifyRefundStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const refundId = parseObjectId(req.params.id, "refund ID");

    const refund = await collections.refunds.findOne({ _id: refundId });

    if (!refund) {
      throw new AppError("Refund request not found", 404);
    }

    await syncRefundWithGateway(refund, res);
  } catch (error) {
    next(error);
  }
};

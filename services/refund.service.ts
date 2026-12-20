import { type ClientSession, ObjectId } from "mongodb";
import type Stripe from "stripe";
import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import type { Refund } from "../types/refund.types.js";
import { AppError } from "../utils/app-error.js";

const extractStripeId = (
  value: string | { id: string } | null | undefined,
): string | null => {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
};

export const releaseReservedRefundAmount = async (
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

export const finalizeCompletedRefundAmount = async (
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

export const completeRefundRecord = async (params: {
  refundId: ObjectId;
  expectedStatuses: Refund["status"][];
  gatewayRefundId?: string;
  adminNote?: string;
}): Promise<Refund | null> => {
  const session = client.startSession();
  let updatedRefund: Refund | null = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const refund = await collections.refunds.findOneAndUpdate(
        {
          _id: params.refundId,
          status: { $in: params.expectedStatuses },
        },
        {
          $set: {
            status: "completed",
            ...(params.gatewayRefundId && {
              gatewayRefundId: params.gatewayRefundId,
            }),
            ...(params.adminNote !== undefined && {
              adminNote: params.adminNote.trim(),
            }),
            completedAt: now,
            updatedAt: now,
          },
        },
        { returnDocument: "after", session },
      );

      if (!refund) {
        return;
      }

      await finalizeCompletedRefundAmount(
        refund.paymentId,
        refund.amount,
        now,
        session,
      );

      updatedRefund = refund;
    });
  } finally {
    await session.endSession();
  }

  return updatedRefund;
};

export const failRefundRecord = async (params: {
  refundId: ObjectId;
  expectedStatuses: Refund["status"][];
  failureReason: string;
  gatewayRefundId?: string;
  adminNote?: string;
}): Promise<Refund | null> => {
  const session = client.startSession();
  let updatedRefund: Refund | null = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const refund = await collections.refunds.findOneAndUpdate(
        {
          _id: params.refundId,
          status: { $in: params.expectedStatuses },
        },
        {
          $set: {
            status: "failed",
            ...(params.gatewayRefundId && {
              gatewayRefundId: params.gatewayRefundId,
            }),
            ...(params.adminNote !== undefined && {
              adminNote: params.adminNote.trim(),
            }),
            failureReason: params.failureReason,
            updatedAt: now,
          },
        },
        { returnDocument: "after", session },
      );

      if (!refund) {
        return;
      }

      await releaseReservedRefundAmount(
        refund.paymentId,
        refund.amount,
        now,
        session,
      );

      updatedRefund = refund;
    });
  } finally {
    await session.endSession();
  }

  return updatedRefund;
};

/**
 * Synchronizes a Stripe Refund webhook payload (refund.created, refund.updated,
 * refund.failed, charge.refund.updated) idempotently against local refund and
 * payment records.
 */
export const syncStripeRefundWebhook = async (
  stripeRefund: Stripe.Refund,
): Promise<void> => {
  const refundIdMeta = stripeRefund.metadata?.refundId;
  const refundTxMeta = stripeRefund.metadata?.refundTransactionId;

  const refund = await collections.refunds.findOne(
    refundIdMeta && ObjectId.isValid(refundIdMeta)
      ? { _id: new ObjectId(refundIdMeta) }
      : refundTxMeta
        ? {
            $or: [
              { gatewayRefundId: stripeRefund.id },
              { refundTransactionId: refundTxMeta },
            ],
          }
        : { gatewayRefundId: stripeRefund.id },
  );

  if (!refund) {
    return;
  }

  if (
    refund.status === "completed" ||
    refund.status === "failed" ||
    refund.status === "rejected"
  ) {
    return;
  }

  const gatewayStatus = (stripeRefund.status ?? "").trim().toLowerCase();

  if (gatewayStatus === "succeeded") {
    await completeRefundRecord({
      refundId: refund._id,
      expectedStatuses: ["requested", "approved", "processing"],
      gatewayRefundId: stripeRefund.id,
    });
    return;
  }

  if (gatewayStatus === "failed" || gatewayStatus === "canceled") {
    await failRefundRecord({
      refundId: refund._id,
      expectedStatuses: ["requested", "approved", "processing"],
      gatewayRefundId: stripeRefund.id,
      failureReason:
        stripeRefund.failure_reason || `Stripe refund ${gatewayStatus}`,
    });
    return;
  }

  await collections.refunds.updateOne(
    {
      _id: refund._id,
      status: { $in: ["requested", "approved", "processing"] },
    },
    {
      $set: {
        status: "processing",
        gatewayRefundId: stripeRefund.id,
        updatedAt: new Date(),
      },
    },
  );
};

/**
 * Handles Stripe charge.refunded events, ensuring external/dashboard refunds
 * are recorded in refund history and reflected on payment & order statuses
 * without duplicating locally tracked refunds.
 */
export const syncStripeChargeRefundedWebhook = async (
  charge: Stripe.Charge,
): Promise<void> => {
  const paymentIntentId = extractStripeId(charge.payment_intent);
  if (!paymentIntentId) {
    return;
  }

  const payment = await collections.payments.findOne({
    stripePaymentIntentId: paymentIntentId,
    gateway: "stripe",
  });

  if (!payment) {
    return;
  }

  const chargeRefundedAmount = charge.amount_refunded ?? 0;
  const currentRefunded = payment.refundedAmount ?? 0;

  if (chargeRefundedAmount <= currentRefunded) {
    return;
  }

  // First try syncing any embedded Stripe refunds on the charge to avoid double-counting.
  const embeddedRefunds = charge.refunds?.data ?? [];
  for (const embedded of embeddedRefunds) {
    await syncStripeRefundWebhook(embedded);
  }

  const refreshedPayment = await collections.payments.findOne({
    _id: payment._id,
  });

  if (!refreshedPayment) {
    return;
  }

  const delta =
    chargeRefundedAmount - (refreshedPayment.refundedAmount ?? 0);

  if (delta <= 0) {
    return;
  }

  // If no pending local refund accounts for the delta, record an audit refund for dashboard history.
  if ((refreshedPayment.refundPendingAmount ?? 0) >= delta) {
    return;
  }

  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const latestPayment = await collections.payments.findOne(
        { _id: payment._id },
        { session },
      );
      if (!latestPayment) {
        return;
      }

      const appliedDelta =
        chargeRefundedAmount - (latestPayment.refundedAmount ?? 0);
      if (appliedDelta <= 0) {
        return;
      }

      const isFullyRefunded = chargeRefundedAmount >= latestPayment.amount;
      const latestChargeRefund = embeddedRefunds[0];

      const paymentUpdate = await collections.payments.updateOne(
        {
          _id: latestPayment._id,
          refundedAmount: latestPayment.refundedAmount ?? 0,
        },
        {
          $set: {
            refundedAmount: chargeRefundedAmount,
            ...(isFullyRefunded && { status: "refunded" }),
            updatedAt: now,
          },
        },
        { session },
      );

      if (paymentUpdate.modifiedCount !== 1) {
        return;
      }

      await collections.orders.updateOne(
        { _id: latestPayment.orderId },
        {
          $set: {
            paymentStatus: isFullyRefunded ? "refunded" : "partially_refunded",
            updatedAt: now,
          },
        },
        { session },
      );

      if (latestChargeRefund?.id) {
        const alreadyLogged = await collections.refunds.findOne(
          { gatewayRefundId: latestChargeRefund.id },
          { session },
        );
        if (alreadyLogged) {
          return;
        }
      }

      const auditRefund: Refund = {
        _id: new ObjectId(),
        orderId: latestPayment.orderId,
        paymentId: latestPayment._id,
        customerId: latestPayment.customerId,
        amount: appliedDelta,
        reason: "Refund processed via Stripe Dashboard",
        status: "completed",
        ...(latestChargeRefund?.id && {
          gatewayRefundId: latestChargeRefund.id,
        }),
        completedAt: now,
        createdAt: now,
        updatedAt: now,
      };

      await collections.refunds.insertOne(auditRefund, { session });
    });
  } finally {
    await session.endSession();
  }
};

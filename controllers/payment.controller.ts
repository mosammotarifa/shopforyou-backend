import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { type Filter, MongoServerError, ObjectId } from "mongodb";
import type Stripe from "stripe";
import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import { env } from "../config/env.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import {
  constructStripeWebhookEvent,
  createStripeCheckoutSession,
  createStripePaymentIntent,
  retrieveStripeCheckoutSession,
} from "../services/stripe.service.js";
import {
  syncStripeChargeRefundedWebhook,
  syncStripeRefundWebhook,
} from "../services/refund.service.js";
import type { Payment, PaymentStatus } from "../types/payment.types.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";
import { parseObjectId } from "../utils/object-id.js";

const extractStripeId = (
  value: string | { id: string } | null | undefined,
): string | null => {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
};

/**
 * Transitions a pending/failed payment and its parent order to "paid" inside a
 * single transaction while preventing duplicate successful payments and
 * preserving all linked seller suborders.
 */
export const markPaymentPaid = async (params: {
  payment: Payment;
  stripeCustomerId?: string | null;
  stripeSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  gatewayResponse?: Record<string, unknown>;
  allowCancelledOrderNoop?: boolean;
}): Promise<boolean> => {
  const {
    payment,
    stripeCustomerId,
    stripeSessionId,
    stripePaymentIntentId,
    gatewayResponse,
    allowCancelledOrderNoop = false,
  } = params;

  if (payment.status === "paid" || payment.status === "refunded") {
    return false;
  }

  const session = client.startSession();
  const now = new Date();
  let updated = false;

  try {
    await session.withTransaction(async () => {
      const duplicatePaidPayment = await collections.payments.findOne(
        {
          orderId: payment.orderId,
          _id: { $ne: payment._id },
          status: { $in: ["paid", "refunded"] },
        },
        { session },
      );

      if (duplicatePaidPayment) {
        return;
      }

      const order = await collections.orders.findOne(
        {
          _id: payment.orderId,
          customerId: payment.customerId,
        },
        { session },
      );

      if (!order) {
        throw new AppError("Order not found", 404);
      }

      if (order.orderStatus === "cancelled") {
        if (!allowCancelledOrderNoop) {
          throw new AppError("Order cannot be marked as paid", 400);
        }
        await collections.payments.updateOne(
          { _id: payment._id, status: { $in: ["pending", "failed"] } },
          {
            $set: {
              status: "failed",
              ...(gatewayResponse && { gatewayResponse }),
              updatedAt: now,
            },
          },
          { session },
        );
        return;
      }

      if (!["pending", "failed"].includes(order.paymentStatus)) {
        if (!allowCancelledOrderNoop) {
          throw new AppError("Order cannot be marked as paid", 400);
        }
        return;
      }

      const resolvedCustomerId =
        stripeCustomerId ?? payment.stripeCustomerId ?? null;
      const resolvedSessionId =
        stripeSessionId ?? payment.stripeSessionId ?? null;
      const resolvedPaymentIntentId =
        stripePaymentIntentId ?? payment.stripePaymentIntentId ?? null;

      const updatedPayment = await collections.payments.updateOne(
        {
          _id: payment._id,
          status: { $in: ["pending", "failed"] },
        },
        {
          $set: {
            status: "paid",
            ...(resolvedCustomerId && { stripeCustomerId: resolvedCustomerId }),
            ...(resolvedSessionId && { stripeSessionId: resolvedSessionId }),
            ...(resolvedPaymentIntentId && {
              stripePaymentIntentId: resolvedPaymentIntentId,
              transactionId: resolvedPaymentIntentId,
            }),
            ...(gatewayResponse && { gatewayResponse }),
            paidAt: now,
            updatedAt: now,
          },
        },
        { session },
      );

      if (updatedPayment.modifiedCount !== 1) {
        return;
      }

      const updatedOrder = await collections.orders.updateOne(
        {
          _id: payment.orderId,
          customerId: payment.customerId,
          paymentStatus: { $in: ["pending", "failed"] },
          orderStatus: { $ne: "cancelled" },
        },
        {
          $set: {
            paymentStatus: "paid",
            paymentId: payment._id,
            ...(resolvedCustomerId && { stripeCustomerId: resolvedCustomerId }),
            ...(resolvedSessionId && { stripeSessionId: resolvedSessionId }),
            ...(resolvedPaymentIntentId && {
              stripePaymentIntentId: resolvedPaymentIntentId,
            }),
            updatedAt: now,
          },
        },
        { session },
      );

      if (updatedOrder.modifiedCount !== 1) {
        throw new AppError("Order cannot be marked as paid", 400);
      }

      // Seller suborders remain linked to payment.orderId and retain their item/status breakdown.
      updated = true;
    });
  } finally {
    await session.endSession();
  }

  return updated;
};

/**
 * Transitions an unpaid pending payment and its parent order to "failed"
 * when a Checkout Session expires or a PaymentIntent fails, without altering
 * seller suborder relationships.
 */
export const markPaymentFailed = async (
  filter: Filter<Payment>,
  gatewayResponse?: Record<string, unknown>,
): Promise<boolean> => {
  const session = client.startSession();
  const now = new Date();
  let failed = false;

  try {
    await session.withTransaction(async () => {
      const payment = await collections.payments.findOneAndUpdate(
        {
          ...filter,
          status: "pending",
        },
        {
          $set: {
            status: "failed",
            ...(gatewayResponse && { gatewayResponse }),
            updatedAt: now,
          },
        },
        { returnDocument: "after", session },
      );

      if (!payment) {
        return;
      }

      await collections.orders.updateOne(
        {
          _id: payment.orderId,
          customerId: payment.customerId,
          paymentStatus: "pending",
          orderStatus: { $ne: "cancelled" },
        },
        {
          $set: {
            paymentStatus: "failed",
            updatedAt: now,
          },
        },
        { session },
      );

      failed = true;
    });
  } finally {
    await session.endSession();
  }

  return failed;
};

const claimWebhookEvent = async (
  eventId: string,
  type: string,
): Promise<
  | { claimedId: ObjectId; duplicateStatus?: undefined }
  | { claimedId: null; duplicateStatus: "processing" | "processed" }
> => {
  const claimId = new ObjectId();
  const now = new Date();

  try {
    await collections.webhookEvents.insertOne({
      _id: claimId,
      eventId,
      type,
      status: "processing",
      createdAt: now,
      updatedAt: now,
    });
    return { claimedId: claimId };
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      const existing = await collections.webhookEvents.findOne({ eventId });
      return {
        claimedId: null,
        duplicateStatus: existing?.status ?? "processed",
      };
    }
    throw error;
  }
};

export const initiatePayment = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const { orderId, mode = "checkout" } = req.body as {
      orderId: string;
      mode?: "checkout" | "payment_intent";
    };

    const orderObjectId = parseObjectId(orderId, "order ID");

    const order = await collections.orders.findOne({
      _id: orderObjectId,
      customerId,
    });

    if (!order) {
      throw new AppError("Order not found", 404);
    }

    if (order.paymentStatus === "paid") {
      throw new AppError("Order is already paid", 400);
    }

    if (
      order.paymentMethod !== "online" ||
      !["pending", "failed"].includes(order.paymentStatus) ||
      order.orderStatus === "cancelled"
    ) {
      throw new AppError("This order cannot be paid", 400);
    }

    const existingPaidPayment = await collections.payments.findOne({
      orderId: order._id,
      status: { $in: ["paid", "refunded"] },
    });

    if (existingPaidPayment) {
      throw new AppError("Order is already paid", 400);
    }

    const existingPayment = await collections.payments.findOne({
      orderId: order._id,
      customerId,
    });

    if (
      existingPayment?.status === "pending" &&
      (existingPayment.stripeSessionId || existingPayment.stripePaymentIntentId)
    ) {
      throw new AppError(
        "A payment session already exists for this order",
        409,
      );
    }

    if (!ObjectId.isValid(customerId)) {
      throw new AppError("Customer information not found", 404);
    }

    const [user, previousCustomerPayment] = await Promise.all([
      collections.users.findOne({
        _id: new ObjectId(customerId),
      }),
      collections.payments.findOne(
        {
          customerId,
          stripeCustomerId: { $type: "string" },
        },
        { projection: { stripeCustomerId: 1 } },
      ),
    ]);

    if (!user || typeof user.email !== "string") {
      throw new AppError("Customer information not found", 404);
    }

    const knownStripeCustomerId =
      existingPayment?.stripeCustomerId ??
      previousCustomerPayment?.stripeCustomerId ??
      null;

    const paymentId = existingPayment?._id ?? new ObjectId();
    const transactionId = randomUUID();
    const now = new Date();
    const currency = env.STRIPE_CURRENCY.toUpperCase();

    const paymentData: Payment = {
      _id: paymentId,
      orderId: order._id,
      customerId,
      method: "online",
      status: "pending",
      amount: order.totalAmount,
      refundedAmount: existingPayment?.refundedAmount ?? 0,
      refundPendingAmount: existingPayment?.refundPendingAmount ?? 0,
      currency,
      transactionId,
      stripeCustomerId: knownStripeCustomerId,
      stripeSessionId: null,
      stripePaymentIntentId: null,
      gateway: "stripe",
      paidAt: null,
      createdAt: existingPayment?.createdAt ?? now,
      updatedAt: now,
    };

    if (existingPayment) {
      await collections.payments.updateOne(
        { _id: existingPayment._id },
        {
          $set: {
            transactionId,
            stripeCustomerId: knownStripeCustomerId,
            stripeSessionId: null,
            stripePaymentIntentId: null,
            gateway: "stripe",
            status: "pending",
            amount: order.totalAmount,
            currency,
            refundedAmount: existingPayment.refundedAmount ?? 0,
            refundPendingAmount: existingPayment.refundPendingAmount ?? 0,
            updatedAt: now,
          },
        },
      );
    } else {
      await collections.payments.insertOne(paymentData);
    }

    const stripeInput = {
      orderId: order._id.toHexString(),
      orderNumber: order.orderNumber,
      paymentId: paymentId.toHexString(),
      customerId,
      customerEmail: user.email,
      stripeCustomerId: knownStripeCustomerId,
      amount: order.totalAmount,
      currency: env.STRIPE_CURRENCY,
      transactionId,
    };

    try {
      if (mode === "payment_intent") {
        const paymentIntent = await createStripePaymentIntent(stripeInput);
        const resolvedCustomerId =
          extractStripeId(paymentIntent.customer) ?? knownStripeCustomerId;

        await Promise.all([
          collections.payments.updateOne(
            { _id: paymentId },
            {
              $set: {
                stripeCustomerId: resolvedCustomerId,
                stripePaymentIntentId: paymentIntent.id,
                updatedAt: new Date(),
              },
            },
          ),
          collections.orders.updateOne(
            { _id: order._id, customerId },
            {
              $set: {
                paymentStatus: "pending",
                paymentId,
                stripeCustomerId: resolvedCustomerId,
                stripePaymentIntentId: paymentIntent.id,
                updatedAt: new Date(),
              },
            },
          ),
        ]);

        sendResponse(res, 200, {
          success: true,
          message: "Stripe PaymentIntent created successfully",
          data: {
            gateway: "stripe",
            mode: "payment_intent",
            paymentId,
            orderId: order._id,
            transactionId,
            stripeCustomerId: resolvedCustomerId,
            paymentIntentId: paymentIntent.id,
            clientSecret: paymentIntent.client_secret,
          },
        });
        return;
      }

      const checkoutSession = await createStripeCheckoutSession(stripeInput);
      const resolvedCustomerId =
        extractStripeId(checkoutSession.customer) ?? knownStripeCustomerId;
      const resolvedPaymentIntentId = extractStripeId(
        checkoutSession.payment_intent,
      );

      await Promise.all([
        collections.payments.updateOne(
          { _id: paymentId },
          {
            $set: {
              stripeCustomerId: resolvedCustomerId,
              stripeSessionId: checkoutSession.id,
              stripePaymentIntentId: resolvedPaymentIntentId,
              updatedAt: new Date(),
            },
          },
        ),
        collections.orders.updateOne(
          { _id: order._id, customerId },
          {
            $set: {
              paymentStatus: "pending",
              paymentId,
              stripeCustomerId: resolvedCustomerId,
              stripeSessionId: checkoutSession.id,
              ...(resolvedPaymentIntentId && {
                stripePaymentIntentId: resolvedPaymentIntentId,
              }),
              updatedAt: new Date(),
            },
          },
        ),
      ]);

      sendResponse(res, 200, {
        success: true,
        message: "Payment session created successfully",
        data: {
          gateway: "stripe",
          mode: "checkout",
          paymentId,
          orderId: order._id,
          transactionId,
          stripeCustomerId: resolvedCustomerId,
          sessionId: checkoutSession.id,
          paymentUrl: checkoutSession.url,
        },
      });
    } catch (gatewayError) {
      await Promise.all([
        collections.payments.updateOne(
          { _id: paymentId, status: "pending" },
          {
            $set: {
              status: "failed",
              transactionId: null,
              stripeSessionId: null,
              stripePaymentIntentId: null,
              updatedAt: new Date(),
            },
          },
        ),
        collections.orders.updateOne(
          { _id: order._id, customerId, paymentStatus: "pending" },
          {
            $set: {
              paymentStatus: "failed",
              updatedAt: new Date(),
            },
          },
        ),
      ]);
      throw gatewayError;
    }
  } catch (error) {
    next(error);
  }
};

export const verifyStripeSession = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const { sessionId } = req.body as { sessionId: string };

    const checkoutSession = await retrieveStripeCheckoutSession(sessionId);

    if (checkoutSession.metadata?.customerId !== customerId) {
      throw new AppError("Payment session not found", 404);
    }

    const payment = await collections.payments.findOne({
      stripeSessionId: checkoutSession.id,
      customerId,
      gateway: "stripe",
    });

    if (!payment) {
      throw new AppError("Payment record not found", 404);
    }

    const stripeCustomerId = extractStripeId(checkoutSession.customer);
    const stripePaymentIntentId = extractStripeId(
      checkoutSession.payment_intent,
    );

    if (
      checkoutSession.payment_status === "paid" &&
      checkoutSession.amount_total === payment.amount
    ) {
      await markPaymentPaid({
        payment,
        stripeCustomerId,
        stripeSessionId: checkoutSession.id,
        stripePaymentIntentId,
        gatewayResponse: checkoutSession as unknown as Record<string, unknown>,
      });
    } else if (checkoutSession.status === "expired") {
      await markPaymentFailed(
        { _id: payment._id },
        checkoutSession as unknown as Record<string, unknown>,
      );
    }

    const updatedPayment = await collections.payments.findOne({
      _id: payment._id,
      customerId,
    });

    sendResponse(res, 200, {
      success: true,
      message: "Stripe payment session verified",
      data: {
        paymentId: updatedPayment?._id ?? payment._id,
        orderId: payment.orderId,
        status: updatedPayment?.status ?? payment.status,
        stripeSessionStatus: checkoutSession.status,
        stripePaymentStatus: checkoutSession.payment_status,
        stripeCustomerId:
          updatedPayment?.stripeCustomerId ?? stripeCustomerId ?? null,
        stripeSessionId: checkoutSession.id,
        stripePaymentIntentId:
          updatedPayment?.stripePaymentIntentId ?? stripePaymentIntentId ?? null,
        amount: payment.amount,
        currency: payment.currency,
        paidAt: updatedPayment?.paidAt ?? payment.paidAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const handleStripeWebhook = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  let claimedWebhookId: ObjectId | null = null;

  try {
    const signature = req.headers["stripe-signature"];

    if (typeof signature !== "string" || signature.length === 0) {
      throw new AppError("Missing Stripe signature header", 400);
    }

    if (!Buffer.isBuffer(req.body) && typeof req.body !== "string") {
      throw new AppError("Raw request body is required for Stripe webhook", 400);
    }

    const event = constructStripeWebhookEvent(req.body, signature);

    const claim = await claimWebhookEvent(event.id, event.type);
    if (!claim.claimedId) {
      if (claim.duplicateStatus === "processing") {
        res.status(409).json({
          success: false,
          message: "Webhook event is currently being processed",
        });
        return;
      }

      res.status(200).json({
        success: true,
        received: true,
        duplicate: true,
      });
      return;
    }

    claimedWebhookId = claim.claimedId;

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const checkoutSession = event.data.object as Stripe.Checkout.Session;

        if (checkoutSession.payment_status !== "paid") {
          break;
        }

        const paymentId = checkoutSession.metadata?.paymentId;
        const payment = await collections.payments.findOne(
          paymentId && ObjectId.isValid(paymentId)
            ? {
                _id: new ObjectId(paymentId),
                stripeSessionId: checkoutSession.id,
                gateway: "stripe",
              }
            : { stripeSessionId: checkoutSession.id, gateway: "stripe" },
        );

        if (payment && checkoutSession.amount_total === payment.amount) {
          await markPaymentPaid({
            payment,
            stripeCustomerId: extractStripeId(checkoutSession.customer),
            stripeSessionId: checkoutSession.id,
            stripePaymentIntentId: extractStripeId(
              checkoutSession.payment_intent,
            ),
            gatewayResponse: checkoutSession as unknown as Record<
              string,
              unknown
            >,
            allowCancelledOrderNoop: true,
          });
        }
        break;
      }

      case "checkout.session.expired":
      case "checkout.session.async_payment_failed": {
        const checkoutSession = event.data.object as Stripe.Checkout.Session;
        const paymentId = checkoutSession.metadata?.paymentId;

        await markPaymentFailed(
          paymentId && ObjectId.isValid(paymentId)
            ? {
                _id: new ObjectId(paymentId),
                stripeSessionId: checkoutSession.id,
                gateway: "stripe",
              }
            : { stripeSessionId: checkoutSession.id, gateway: "stripe" },
          checkoutSession as unknown as Record<string, unknown>,
        );
        break;
      }

      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        const paymentId = paymentIntent.metadata?.paymentId;

        const payment = await collections.payments.findOne(
          paymentId && ObjectId.isValid(paymentId)
            ? {
                _id: new ObjectId(paymentId),
                gateway: "stripe",
                $or: [
                  { stripePaymentIntentId: paymentIntent.id },
                  { stripePaymentIntentId: null },
                ],
              }
            : { stripePaymentIntentId: paymentIntent.id, gateway: "stripe" },
        );

        if (payment && paymentIntent.amount_received >= payment.amount) {
          await markPaymentPaid({
            payment,
            stripeCustomerId: extractStripeId(paymentIntent.customer),
            stripePaymentIntentId: paymentIntent.id,
            gatewayResponse: paymentIntent as unknown as Record<string, unknown>,
            allowCancelledOrderNoop: true,
          });
        }
        break;
      }

      case "payment_intent.payment_failed": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        const paymentId = paymentIntent.metadata?.paymentId;

        await markPaymentFailed(
          paymentId && ObjectId.isValid(paymentId)
            ? {
                _id: new ObjectId(paymentId),
                stripePaymentIntentId: paymentIntent.id,
                gateway: "stripe",
              }
            : { stripePaymentIntentId: paymentIntent.id, gateway: "stripe" },
          paymentIntent as unknown as Record<string, unknown>,
        );
        break;
      }

      case "refund.created":
      case "refund.updated":
      case "refund.failed":
      case "charge.refund.updated": {
        const stripeRefund = event.data.object as Stripe.Refund;
        await syncStripeRefundWebhook(stripeRefund);
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        await syncStripeChargeRefundedWebhook(charge);
        break;
      }

      default:
        break;
    }

    const processedAt = new Date();
    await collections.webhookEvents.updateOne(
      { _id: claimedWebhookId },
      {
        $set: {
          status: "processed",
          processedAt,
          updatedAt: processedAt,
        },
      },
    );

    res.status(200).json({
      success: true,
      received: true,
    });
  } catch (error) {
    if (claimedWebhookId) {
      await collections.webhookEvents
        .deleteOne({ _id: claimedWebhookId, status: "processing" })
        .catch(() => {});
    }
    next(error);
  }
};

export const getPaymentStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const paymentId = parseObjectId(req.params.id, "payment ID");

    const payment = await collections.payments.findOne({
      _id: paymentId,
      customerId,
    });

    if (!payment) {
      throw new AppError("Payment not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Payment status retrieved successfully",
      data: {
        paymentId: payment._id,
        orderId: payment.orderId,
        method: payment.method,
        status: payment.status,
        amount: payment.amount,
        refundedAmount: payment.refundedAmount ?? 0,
        refundPendingAmount: payment.refundPendingAmount ?? 0,
        currency: payment.currency,
        gateway: payment.gateway,
        stripeCustomerId: payment.stripeCustomerId ?? null,
        stripeSessionId: payment.stripeSessionId ?? null,
        stripePaymentIntentId: payment.stripePaymentIntentId ?? null,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMyPayments = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const querySource = (res.locals.validated?.query ?? req.query) as {
      status?: PaymentStatus;
      page?: number | string;
      limit?: number | string;
    };

    const filter: Filter<Payment> = { customerId };

    if (querySource.status) {
      filter.status = querySource.status;
    }

    const page = Math.max(1, Number(querySource.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(querySource.limit) || 10));
    const skip = (page - 1) * limit;

    const [payments, total] = await Promise.all([
      collections.payments
        .find(filter, { projection: { gatewayResponse: 0 } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      collections.payments.countDocuments(filter),
    ]);

    sendResponse(res, 200, {
      success: true,
      message: "Payments retrieved successfully",
      data: {
        payments,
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

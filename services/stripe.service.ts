import type Stripe from "stripe";
import { env } from "../config/env.js";
import { getStripeClient } from "../config/stripe.js";
import { AppError } from "../utils/app-error.js";

export interface CreateStripeCheckoutInput {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  customerId: string;
  customerEmail: string;
  stripeCustomerId?: string | null;
  amount: number;
  currency?: string;
  transactionId: string;
}

export interface CreateStripeRefundInput {
  paymentIntentId: string;
  refundId: string;
  refundTransactionId: string;
  amount: number;
  reason: string;
}

export type CheckedRefundOutcome = "completed" | "processing" | "failed";

export interface CheckedStripeRefundStatus {
  outcome: CheckedRefundOutcome;
  gatewayStatus: string;
  refundId: string;
  errorReason?: string;
}

const mapStripeError = (error: unknown, fallbackMessage: string): AppError => {
  if (error instanceof AppError) {
    return error;
  }

  const message = error instanceof Error ? error.message : fallbackMessage;
  return new AppError(message || fallbackMessage, 502);
};

export const createStripeCheckoutSession = async (
  input: CreateStripeCheckoutInput,
): Promise<Stripe.Checkout.Session> => {
  const stripe = getStripeClient();
  const currency = (input.currency || env.STRIPE_CURRENCY).toLowerCase();

  if (input.amount <= 0) {
    throw new AppError("Payment amount must be greater than zero", 400);
  }

  const metadata = {
    orderId: input.orderId,
    paymentId: input.paymentId,
    customerId: input.customerId,
    transactionId: input.transactionId,
  };

  try {
    return await stripe.checkout.sessions.create({
      mode: "payment",
      ...(input.stripeCustomerId
        ? { customer: input.stripeCustomerId }
        : {
            customer_email: input.customerEmail,
            customer_creation: "always",
          }),
      client_reference_id: input.orderId,
      line_items: [
        {
          price_data: {
            currency,
            product_data: {
              name: `ShopForYou Order ${input.orderNumber}`,
            },
            unit_amount: input.amount,
          },
          quantity: 1,
        },
      ],
      metadata,
      payment_intent_data: {
        metadata,
      },
      success_url: `${env.FRONTEND_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.FRONTEND_URL}/payment/cancelled?orderId=${input.orderId}`,
    });
  } catch (error) {
    throw mapStripeError(error, "Stripe checkout session creation failed");
  }
};

export const createStripePaymentIntent = async (
  input: CreateStripeCheckoutInput,
): Promise<Stripe.PaymentIntent> => {
  const stripe = getStripeClient();
  const currency = (input.currency || env.STRIPE_CURRENCY).toLowerCase();

  if (input.amount <= 0) {
    throw new AppError("Payment amount must be greater than zero", 400);
  }

  try {
    return await stripe.paymentIntents.create({
      amount: input.amount,
      currency,
      ...(input.stripeCustomerId
        ? { customer: input.stripeCustomerId }
        : { receipt_email: input.customerEmail }),
      description: `ShopForYou Order ${input.orderNumber}`,
      automatic_payment_methods: {
        enabled: true,
      },
      metadata: {
        orderId: input.orderId,
        paymentId: input.paymentId,
        customerId: input.customerId,
        transactionId: input.transactionId,
      },
    });
  } catch (error) {
    throw mapStripeError(error, "Stripe PaymentIntent creation failed");
  }
};

export const retrieveStripeCheckoutSession = async (
  sessionId: string,
): Promise<Stripe.Checkout.Session> => {
  const stripe = getStripeClient();

  try {
    return await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["payment_intent"],
    });
  } catch (error) {
    throw mapStripeError(error, "Failed to retrieve Stripe checkout session");
  }
};

export const constructStripeWebhookEvent = (
  rawBody: Buffer | string,
  signature: string,
): Stripe.Event => {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new AppError("Stripe webhook secret is not configured", 500);
  }

  const stripe = getStripeClient();

  try {
    return stripe.webhooks.constructEvent(
      rawBody,
      signature,
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Invalid Stripe webhook signature";
    throw new AppError(`Webhook signature verification failed: ${message}`, 400);
  }
};

export const createStripeRefund = async (
  input: CreateStripeRefundInput,
): Promise<Stripe.Refund> => {
  if (!input.paymentIntentId) {
    throw new AppError(
      "Stripe PaymentIntent ID is missing for this payment",
      400,
    );
  }

  if (input.amount <= 0) {
    throw new AppError("Refund amount must be greater than zero", 400);
  }

  const stripe = getStripeClient();

  try {
    return await stripe.refunds.create(
      {
        payment_intent: input.paymentIntentId,
        amount: input.amount,
        metadata: {
          refundId: input.refundId,
          refundTransactionId: input.refundTransactionId,
          reason: input.reason.slice(0, 500),
        },
      },
      {
        idempotencyKey: input.refundTransactionId,
      },
    );
  } catch (error) {
    throw mapStripeError(error, "Stripe refund request failed");
  }
};

export const retrieveStripeRefund = async (
  gatewayRefundId: string,
): Promise<CheckedStripeRefundStatus> => {
  if (!gatewayRefundId) {
    throw new AppError("Stripe refund ID is required", 400);
  }

  const stripe = getStripeClient();

  let refund: Stripe.Refund;
  try {
    refund = await stripe.refunds.retrieve(gatewayRefundId);
  } catch (error) {
    throw mapStripeError(error, "Stripe refund status query failed");
  }

  const gatewayStatus = (refund.status ?? "").trim().toLowerCase();

  let outcome: CheckedRefundOutcome = "processing";
  if (gatewayStatus === "succeeded") {
    outcome = "completed";
  } else if (gatewayStatus === "failed" || gatewayStatus === "canceled") {
    outcome = "failed";
  }

  return {
    outcome,
    gatewayStatus,
    refundId: refund.id,
    errorReason: refund.failure_reason ?? undefined,
  };
};

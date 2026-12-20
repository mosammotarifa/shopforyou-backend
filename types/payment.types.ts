import { ObjectId } from "mongodb";

export type PaymentMethod = "cod" | "online";

export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "refunded";

export type PaymentGateway = "stripe";

export interface Payment {
  _id: ObjectId;
  orderId: ObjectId;
  customerId: string;

  method: PaymentMethod;
  status: PaymentStatus;

  amount: number;
  refundedAmount: number;
  refundPendingAmount: number;
  currency: string;

  transactionId: string | null;
  stripeCustomerId: string | null;
  stripeSessionId: string | null;
  stripePaymentIntentId: string | null;
  gateway: PaymentGateway | null;
  gatewayResponse?: Record<string, unknown>;

  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

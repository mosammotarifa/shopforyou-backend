
import { ObjectId } from "mongodb";

export type PaymentMethod = "cod" | "online";

export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "refunded";

export interface Payment {
  _id: ObjectId;
  orderId: ObjectId;
  customerId: string;

  method: PaymentMethod;
  status: PaymentStatus;

  amount: number;
  refundedAmount: number;
  refundPendingAmount: number;
  currency: "BDT";

  transactionId: string | null;
  bankTransactionId: string | null;
  gateway: string | null;
  gatewayResponse?: Record<string, unknown>;

  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

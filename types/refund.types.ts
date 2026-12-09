import { ObjectId } from "mongodb";

export type RefundStatus =
  | "requested"
  | "approved"
  | "rejected"
  | "processing"
  | "completed"
  | "failed";

export interface Refund {
  _id: ObjectId;
  orderId: ObjectId;
  paymentId: ObjectId;
  customerId: string;
  amount: number;
  reason: string;
  status: RefundStatus;

  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: Date;

  refundTransactionId?: string;
  gatewayRefundId?: string;
  failureReason?: string;
  completedAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

import { ObjectId } from "mongodb";

export type CommissionStatus =
  | "pending"
  | "approved"
  | "paid"
  | "cancelled";

export interface Commission {
  _id: ObjectId;
  orderId: ObjectId;
  subOrderId: ObjectId;
  sellerId: string;
  storeId: ObjectId;

  grossAmount: number;
  discountAmount: number;
  commissionRate: number;
  commissionAmount: number;
  sellerEarning: number;

  status: CommissionStatus;
  approvedBy?: string;
  approvedAt?: Date;
  paidBy?: string;
  paidAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}
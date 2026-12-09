import type { ObjectId } from "mongodb";

export type ReviewStatus = "pending" | "approved" | "rejected";

export interface Review {
  _id: ObjectId;
  userId: string;
  productId: ObjectId;
  orderId: ObjectId;

  rating: number;
  title: string;
  comment: string;

  status: ReviewStatus;
  verifiedPurchase: true;

  createdAt: Date;
  updatedAt: Date;
}
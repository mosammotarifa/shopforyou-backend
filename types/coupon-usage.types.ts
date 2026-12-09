import { ObjectId } from "mongodb";

export interface CouponUsage {
  _id: ObjectId;
  couponId: ObjectId;
  customerId: string;
  usedCount: number;
  createdAt: Date;
  updatedAt: Date;
}
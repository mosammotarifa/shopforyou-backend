import { ObjectId } from "mongodb";

export interface CouponRedemption {
  _id: ObjectId;
  couponId: ObjectId;
  customerId: string;
  orderId: ObjectId;
  discountAmount: number;
  createdAt: Date;
}
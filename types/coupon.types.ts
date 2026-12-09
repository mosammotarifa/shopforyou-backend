import type { ObjectId } from "mongodb";

export type CouponType = "percentage" | "fixed";

export interface Coupon {
  _id: ObjectId;

  code: string;
  description: string;

  type: CouponType;

  // Percentage stored in basis points (1000 = 10%)
  discountValue: number;

  // Amounts stored in poisha
  minOrderAmount: number;
  maxDiscountAmount: number | null;

  usageLimit: number | null;
  usageCount: number;

  perUserLimit: number;

  startsAt: Date;
  expiresAt: Date;

  isActive: boolean;

  createdBy: string;

  createdAt: Date;
  updatedAt: Date;
}
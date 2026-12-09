import type { ClientSession } from "mongodb";
import { collections } from "../config/collection.js";
import { AppError } from "../utils/app-error.js";

interface ValidateCouponInput {
  code: string;
  customerId: string;
  subtotal: number;
  session?: ClientSession;
}

interface CouponValidationResult {
  couponId: string;
  code: string;
  discountAmount: number;
  finalAmount: number;
  perUserLimit: number;
}

export const validateCoupon = async ({
  code,
  customerId,
  subtotal,
  session,
}: ValidateCouponInput): Promise<CouponValidationResult> => {
  const sessionOption = session ? { session } : {};

  const coupon = await collections.coupons.findOne(
    {
      code: code.trim().toUpperCase(),
      isActive: true,
    },
    sessionOption,
  );

  if (!coupon) {
    throw new AppError("Invalid or inactive coupon", 404);
  }

  const now = new Date();

  if (now < coupon.startsAt || now > coupon.expiresAt) {
    throw new AppError("This coupon is not currently available", 400);
  }

  if (
    coupon.usageLimit !== null &&
    coupon.usageCount >= coupon.usageLimit
  ) {
    throw new AppError("Coupon usage limit reached", 400);
  }

  if (subtotal < coupon.minOrderAmount) {
    throw new AppError("Minimum order amount not reached", 400);
  }

  // Check this customer's previous usage count from the usage counter collection.
  const usage = await collections.couponUsages.findOne(
    {
      couponId: coupon._id,
      customerId,
    },
    sessionOption,
  );

  if ((usage?.usedCount ?? 0) >= coupon.perUserLimit) {
    throw new AppError("You have reached this coupon's usage limit", 400);
  }

  let discountAmount = 0;

  if (coupon.type === "percentage") {
    discountAmount = Math.floor((subtotal * coupon.discountValue) / 10000);

    if (coupon.maxDiscountAmount !== null) {
      discountAmount = Math.min(discountAmount, coupon.maxDiscountAmount);
    }
  } else {
    discountAmount = coupon.discountValue;
  }

  // A discount cannot exceed the order subtotal.
  discountAmount = Math.min(discountAmount, subtotal);

  return {
    couponId: coupon._id.toString(),
    code: coupon.code,
    discountAmount,
    finalAmount: subtotal - discountAmount,
    perUserLimit: coupon.perUserLimit,
  };
};

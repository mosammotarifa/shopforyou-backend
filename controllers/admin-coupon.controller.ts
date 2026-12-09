import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import type { Coupon } from "../types/coupon.types.js";

const parseCouponId = (idParam: unknown): ObjectId => {
  if (typeof idParam !== "string" || !ObjectId.isValid(idParam)) {
    throw new AppError("Invalid coupon ID", 400);
  }

  return new ObjectId(idParam);
};

export const createCoupon = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const adminId = (req as AuthenticatedRequest).user.id;
    const {
      code,
      description,
      type,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      usageLimit,
      perUserLimit,
      startsAt,
      expiresAt,
      isActive,
    } = req.body as {
      code: string;
      description: string;
      type: Coupon["type"];
      discountValue: number;
      minOrderAmount: number;
      maxDiscountAmount: number | null;
      usageLimit: number | null;
      perUserLimit: number;
      startsAt: Date;
      expiresAt: Date;
      isActive: boolean;
    };

    if (type === "percentage" && discountValue > 10000) {
      throw new AppError("Percentage discount cannot exceed 100%", 400);
    }

    if (type === "fixed" && maxDiscountAmount !== null) {
      throw new AppError(
        "Maximum discount amount only applies to percentage coupons",
        400
      );
    }

    const existingCoupon = await collections.coupons.findOne({ code });

    if (existingCoupon) {
      throw new AppError("Coupon code already exists", 409);
    }

    const now = new Date();

    const coupon: Coupon = {
      _id: new ObjectId(),
      code,
      description,
      type,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      usageLimit,
      usageCount: 0,
      perUserLimit,
      startsAt,
      expiresAt,
      isActive,
      createdBy: adminId,
      createdAt: now,
      updatedAt: now,
    };

    await collections.coupons.insertOne(coupon);

    res.status(201).json({
      success: true,
      message: "Coupon created successfully",
      data: coupon,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllCoupons = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const [coupons, total] = await Promise.all([
      collections.coupons
        .find({})
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collections.coupons.countDocuments(),
    ]);

    res.status(200).json({
      success: true,
      data: {
        coupons,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateCoupon = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const couponId = parseCouponId(req.params.id);

    const {
      description,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      usageLimit,
      perUserLimit,
      startsAt,
      expiresAt,
      isActive,
    } = req.body as Partial<Coupon>;

    const coupon = await collections.coupons.findOne({
      _id: couponId,
    });

    if (!coupon) {
      throw new AppError("Coupon not found", 404);
    }

    if (
      coupon.type === "percentage" &&
      discountValue !== undefined &&
      discountValue > 10000
    ) {
      throw new AppError("Percentage discount cannot exceed 100%", 400);
    }

    if (
      coupon.type === "fixed" &&
      maxDiscountAmount !== undefined &&
      maxDiscountAmount !== null
    ) {
      throw new AppError(
        "Maximum discount amount only applies to percentage coupons",
        400
      );
    }

    const nextStartsAt = startsAt ?? coupon.startsAt;
    const nextExpiresAt = expiresAt ?? coupon.expiresAt;

    if (nextExpiresAt <= nextStartsAt) {
      throw new AppError("Expiry date must be after start date", 400);
    }

    const result = await collections.coupons.updateOne(
      { _id: coupon._id },
      {
        $set: {
          ...(description !== undefined && { description }),
          ...(discountValue !== undefined && { discountValue }),
          ...(minOrderAmount !== undefined && { minOrderAmount }),
          ...(maxDiscountAmount !== undefined && { maxDiscountAmount }),
          ...(usageLimit !== undefined && { usageLimit }),
          ...(perUserLimit !== undefined && { perUserLimit }),
          ...(startsAt !== undefined && { startsAt }),
          ...(expiresAt !== undefined && { expiresAt }),
          ...(isActive !== undefined && { isActive }),
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount !== 1) {
      throw new AppError("Coupon could not be updated", 409);
    }

    res.status(200).json({
      success: true,
      message: "Coupon updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const deleteCoupon = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const couponId = parseCouponId(req.params.id);

    const result = await collections.coupons.deleteOne({
      _id: couponId,
    });

    if (result.deletedCount !== 1) {
      throw new AppError("Coupon not found", 404);
    }

    res.status(200).json({
      success: true,
      message: "Coupon deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

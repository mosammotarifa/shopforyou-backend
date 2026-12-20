import type { Request, Response, NextFunction } from "express";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import type { CommissionStatus } from "../types/commission.types.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";

const ALLOWED_COMMISSION_STATUSES: readonly CommissionStatus[] = [
  "pending",
  "approved",
  "paid",
  "cancelled",
];

export const getMyCommissions = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const sellerId = (req as AuthenticatedRequest).user.id;
    const statusQuery = req.query.status;

    const filter: { sellerId: string; status?: CommissionStatus } = {
      sellerId,
    };

    if (typeof statusQuery === "string" && statusQuery.length > 0) {
      if (
        !ALLOWED_COMMISSION_STATUSES.includes(statusQuery as CommissionStatus)
      ) {
        throw new AppError("Invalid commission status filter", 400);
      }
      filter.status = statusQuery as CommissionStatus;
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const summaryMatch = filter.status
      ? filter
      : { ...filter, status: { $ne: "cancelled" as const } };

    const [commissions, total, summaryResult] = await Promise.all([
      collections.commissions
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collections.commissions.countDocuments(filter),

      collections.commissions
        .aggregate<{
          totalGrossAmount: number;
          totalDiscountAmount: number;
          totalCommissionAmount: number;
          totalSellerEarning: number;
        }>([
          { $match: summaryMatch },
          {
            $group: {
              _id: null,
              totalGrossAmount: { $sum: "$grossAmount" },
              totalDiscountAmount: { $sum: "$discountAmount" },
              totalCommissionAmount: { $sum: "$commissionAmount" },
              totalSellerEarning: { $sum: "$sellerEarning" },
            },
          },
        ])
        .toArray(),
    ]);

    const summary = summaryResult[0] ?? {
      totalGrossAmount: 0,
      totalDiscountAmount: 0,
      totalCommissionAmount: 0,
      totalSellerEarning: 0,
    };

    sendResponse(res, 200, {
      success: true,
      message: "Seller commissions retrieved successfully",
      data: {
        commissions,
        summary: {
          totalGrossAmount: summary.totalGrossAmount,
          totalDiscountAmount: summary.totalDiscountAmount,
          totalCommissionAmount: summary.totalCommissionAmount,
          totalSellerEarning: summary.totalSellerEarning,
        },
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

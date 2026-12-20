import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import type { Commission, CommissionStatus } from "../types/commission.types.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";

const ALLOWED_TRANSITIONS: Record<CommissionStatus, CommissionStatus[]> = {
  pending: ["approved", "cancelled"],
  approved: ["paid", "cancelled"],
  paid: [],
  cancelled: [],
};

const parseCommissionId = (idParam: unknown): ObjectId => {
  if (typeof idParam !== "string" || !ObjectId.isValid(idParam)) {
    throw new AppError("Invalid commission ID", 400);
  }

  return new ObjectId(idParam);
};

export const getAllCommissions = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { status, sellerId, storeId } = req.query;

    const filter: {
      status?: CommissionStatus;
      sellerId?: string;
      storeId?: ObjectId;
    } = {};

    if (typeof status === "string" && status.length > 0) {
      filter.status = status as CommissionStatus;
    }

    if (typeof sellerId === "string" && sellerId.trim().length > 0) {
      filter.sellerId = sellerId.trim();
    }

    if (typeof storeId === "string" && storeId.length > 0) {
      filter.storeId = new ObjectId(storeId);
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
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
      message: "Commissions retrieved successfully",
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

export const getAdminCommissionDetails = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const commissionId = parseCommissionId(req.params.id);

    const commission = await collections.commissions.findOne({
      _id: commissionId,
    });

    if (!commission) {
      throw new AppError("Commission not found", 404);
    }

    const [order, subOrder, store] = await Promise.all([
      collections.orders.findOne({ _id: commission.orderId }),
      collections.subOrders.findOne({ _id: commission.subOrderId }),
      collections.stores.findOne({ _id: commission.storeId }),
    ]);

    sendResponse(res, 200, {
      success: true,
      message: "Commission details retrieved successfully",
      data: {
        commission,
        order,
        subOrder,
        store,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateCommissionStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const adminId = (req as AuthenticatedRequest).user.id;
    const commissionId = parseCommissionId(req.params.id);
    const { status } = req.body as {
      status: "approved" | "paid" | "cancelled";
    };

    const commission = await collections.commissions.findOne({
      _id: commissionId,
    });

    if (!commission) {
      throw new AppError("Commission not found", 404);
    }

    const allowedNext = ALLOWED_TRANSITIONS[commission.status] ?? [];
    if (!allowedNext.includes(status)) {
      throw new AppError(
        `Cannot change commission status from ${commission.status} to ${status}`,
        400,
      );
    }

    const now = new Date();
    const updateFields: Partial<Commission> = {
      status,
      updatedAt: now,
    };

    if (status === "approved") {
      updateFields.approvedBy = adminId;
      updateFields.approvedAt = now;
    } else if (status === "paid") {
      updateFields.paidBy = adminId;
      updateFields.paidAt = now;
    }

    const updatedCommission = await collections.commissions.findOneAndUpdate(
      {
        _id: commission._id,
        status: commission.status,
      },
      { $set: updateFields },
      { returnDocument: "after" },
    );

    if (!updatedCommission) {
      throw new AppError("Commission status could not be updated", 409);
    }

    sendResponse(res, 200, {
      success: true,
      message: `Commission ${status} successfully`,
      data: updatedCommission,
    });
  } catch (error) {
    next(error);
  }
};

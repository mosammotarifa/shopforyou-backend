import type { Request, Response, NextFunction } from "express";
import { collections } from "../config/collection.js";
import { sendResponse } from "../utils/api-response.js";
import { countByField, sumCounts } from "../utils/dashboard-stats.js";

export const getAdminDashboardStats = async (
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const [
      userRoles,
      pendingSellers,
      storeStatuses,
      productStatuses,
      orderStatuses,
      orderVolumeRows,
      paymentSummaryRows,
      commissionRows,
      refundStatuses,
      reviewStatuses,
      recentOrders,
    ] = await Promise.all([
      countByField(collections.users, "role"),
      collections.users.countDocuments({
        role: "seller",
        sellerStatus: "pending",
      }),
      countByField(collections.stores, "status"),
      countByField(collections.products, "status"),
      countByField(collections.orders, "orderStatus"),
      collections.orders
        .aggregate<{ totalOrderVolume: number }>([
          { $match: { orderStatus: { $ne: "cancelled" } } },
          {
            $group: {
              _id: null,
              totalOrderVolume: { $sum: "$totalAmount" },
            },
          },
        ])
        .toArray(),
      collections.payments
        .aggregate<{
          grossCollected: number;
          totalRefunded: number;
          pendingRefundsAmount: number;
        }>([
          { $match: { status: { $in: ["paid", "refunded"] } } },
          {
            $group: {
              _id: null,
              grossCollected: { $sum: "$amount" },
              totalRefunded: {
                $sum: { $ifNull: ["$refundedAmount", 0] },
              },
              pendingRefundsAmount: {
                $sum: { $ifNull: ["$refundPendingAmount", 0] },
              },
            },
          },
        ])
        .toArray(),
      collections.commissions
        .aggregate<{
          _id: string;
          count: number;
          commissionAmount: number;
          sellerEarning: number;
        }>([
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
              commissionAmount: { $sum: "$commissionAmount" },
              sellerEarning: { $sum: "$sellerEarning" },
            },
          },
        ])
        .toArray(),
      countByField(collections.refunds, "status"),
      countByField(collections.reviews, "status"),
      collections.orders
        .find(
          {},
          {
            projection: {
              orderNumber: 1,
              customerId: 1,
              totalAmount: 1,
              paymentMethod: 1,
              paymentStatus: 1,
              orderStatus: 1,
              createdAt: 1,
            },
          },
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    const paymentStats = paymentSummaryRows[0] ?? {
      grossCollected: 0,
      totalRefunded: 0,
      pendingRefundsAmount: 0,
    };

    const commissionByStatus: Record<string, number> = {};
    let totalCommissionRecords = 0;
    let totalCommissionAmount = 0;
    let totalSellerEarning = 0;

    for (const row of commissionRows) {
      totalCommissionRecords += row.count;
      commissionByStatus[row._id] = row.commissionAmount;
      if (row._id !== "cancelled") {
        totalCommissionAmount += row.commissionAmount;
        totalSellerEarning += row.sellerEarning;
      }
    }

    const totalProducts =
      (productStatuses.active ?? 0) +
      (productStatuses.pending_review ?? 0) +
      (productStatuses.draft ?? 0) +
      (productStatuses.rejected ?? 0);

    sendResponse(res, 200, {
      success: true,
      message: "Admin dashboard statistics retrieved successfully",
      data: {
        users: {
          total: sumCounts(userRoles),
          customers: userRoles.customer ?? 0,
          sellers: userRoles.seller ?? 0,
          admins: userRoles.admin ?? 0,
          pendingSellers,
        },
        stores: {
          total: sumCounts(storeStatuses),
          pending: storeStatuses.pending ?? 0,
          approved: storeStatuses.approved ?? 0,
          rejected: storeStatuses.rejected ?? 0,
          suspended: storeStatuses.suspended ?? 0,
        },
        products: {
          total: totalProducts,
          active: productStatuses.active ?? 0,
          pendingReview: productStatuses.pending_review ?? 0,
          draft: productStatuses.draft ?? 0,
          rejected: productStatuses.rejected ?? 0,
        },
        orders: {
          total: sumCounts(orderStatuses),
          pending: orderStatuses.pending ?? 0,
          confirmed: orderStatuses.confirmed ?? 0,
          processing: orderStatuses.processing ?? 0,
          shipped: orderStatuses.shipped ?? 0,
          delivered: orderStatuses.delivered ?? 0,
          cancelled: orderStatuses.cancelled ?? 0,
          totalOrderVolume: orderVolumeRows[0]?.totalOrderVolume ?? 0,
        },
        revenue: {
          grossCollected: paymentStats.grossCollected,
          totalRefunded: paymentStats.totalRefunded,
          pendingRefundsAmount: paymentStats.pendingRefundsAmount,
          netCollected:
            paymentStats.grossCollected - paymentStats.totalRefunded,
        },
        commissions: {
          totalRecords: totalCommissionRecords,
          pendingAmount: commissionByStatus.pending ?? 0,
          approvedAmount: commissionByStatus.approved ?? 0,
          paidAmount: commissionByStatus.paid ?? 0,
          totalCommissionAmount,
          totalSellerEarning,
        },
        refunds: {
          total: sumCounts(refundStatuses),
          requested: refundStatuses.requested ?? 0,
          approved: refundStatuses.approved ?? 0,
          processing: refundStatuses.processing ?? 0,
          completed: refundStatuses.completed ?? 0,
          rejected: refundStatuses.rejected ?? 0,
          failed: refundStatuses.failed ?? 0,
        },
        reviews: {
          total: sumCounts(reviewStatuses),
          pending: reviewStatuses.pending ?? 0,
          approved: reviewStatuses.approved ?? 0,
          rejected: reviewStatuses.rejected ?? 0,
        },
        recentOrders,
      },
    });
  } catch (error) {
    next(error);
  }
};

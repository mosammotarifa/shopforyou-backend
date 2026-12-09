import type { Request, Response, NextFunction } from "express";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { sendResponse } from "../utils/api-response.js";
import { countByField, sumCounts } from "../utils/dashboard-stats.js";

export const getSellerDashboardStats = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const sellerId = (req as AuthenticatedRequest).user.id;

    const [
      store,
      productStatuses,
      orderStatuses,
      salesRows,
      shipmentStatuses,
      commissionRows,
      sellerProductIds,
      recentOrders,
    ] = await Promise.all([
      collections.stores.findOne(
        { sellerId },
        { projection: { name: 1, slug: 1, status: 1 } },
      ),
      countByField(collections.products, "status", { sellerId }),
      countByField(collections.subOrders, "status", { sellerId }),
      collections.subOrders
        .aggregate<{ totalSalesAmount: number }>([
          { $match: { sellerId, status: { $ne: "cancelled" } } },
          {
            $group: {
              _id: null,
              totalSalesAmount: { $sum: "$totalAmount" },
            },
          },
        ])
        .toArray(),
      countByField(collections.shipments, "status", { sellerId }),
      collections.commissions
        .aggregate<{
          _id: string;
          grossAmount: number;
          discountAmount: number;
          commissionAmount: number;
          sellerEarning: number;
        }>([
          { $match: { sellerId } },
          {
            $group: {
              _id: "$status",
              grossAmount: { $sum: "$grossAmount" },
              discountAmount: { $sum: "$discountAmount" },
              commissionAmount: { $sum: "$commissionAmount" },
              sellerEarning: { $sum: "$sellerEarning" },
            },
          },
        ])
        .toArray(),
      collections.products
        .find({ sellerId, status: { $ne: "deleted" } }, { projection: { _id: 1 } })
        .toArray(),
      collections.subOrders
        .find(
          { sellerId },
          {
            projection: {
              orderId: 1,
              subtotal: 1,
              discount: 1,
              shippingFee: 1,
              totalAmount: 1,
              status: 1,
              createdAt: 1,
            },
          },
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    const productIds = sellerProductIds.map((p) => p._id);
    const reviewSummaryRows =
      productIds.length > 0
        ? await collections.reviews
            .aggregate<{ totalApproved: number; averageRating: number }>([
              {
                $match: {
                  productId: { $in: productIds },
                  status: "approved",
                },
              },
              {
                $group: {
                  _id: null,
                  totalApproved: { $sum: 1 },
                  averageRating: { $avg: "$rating" },
                },
              },
            ])
            .toArray()
        : [];

    const earningByStatus: Record<string, number> = {};
    let totalGrossAmount = 0;
    let totalDiscountAmount = 0;
    let totalCommissionAmount = 0;
    let totalSellerEarning = 0;

    for (const row of commissionRows) {
      earningByStatus[row._id] = row.sellerEarning;
      if (row._id !== "cancelled") {
        totalGrossAmount += row.grossAmount;
        totalDiscountAmount += row.discountAmount;
        totalCommissionAmount += row.commissionAmount;
        totalSellerEarning += row.sellerEarning;
      }
    }

    const totalProducts =
      (productStatuses.active ?? 0) +
      (productStatuses.pending_review ?? 0) +
      (productStatuses.draft ?? 0) +
      (productStatuses.rejected ?? 0);

    const reviewStats = reviewSummaryRows[0] ?? {
      totalApproved: 0,
      averageRating: 0,
    };

    sendResponse(res, 200, {
      success: true,
      message: "Seller dashboard statistics retrieved successfully",
      data: {
        store,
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
          totalSalesAmount: salesRows[0]?.totalSalesAmount ?? 0,
        },
        shipments: {
          total: sumCounts(shipmentStatuses),
          pending: shipmentStatuses.pending ?? 0,
          processing: shipmentStatuses.processing ?? 0,
          shipped: shipmentStatuses.shipped ?? 0,
          inTransit: shipmentStatuses.in_transit ?? 0,
          outForDelivery: shipmentStatuses.out_for_delivery ?? 0,
          delivered: shipmentStatuses.delivered ?? 0,
          failed: shipmentStatuses.failed ?? 0,
          returned: shipmentStatuses.returned ?? 0,
        },
        earnings: {
          totalGrossAmount,
          totalDiscountAmount,
          totalCommissionAmount,
          totalSellerEarning,
          pendingEarning: earningByStatus.pending ?? 0,
          approvedEarning: earningByStatus.approved ?? 0,
          paidEarning: earningByStatus.paid ?? 0,
        },
        reviews: {
          totalApproved: reviewStats.totalApproved,
          averageRating: Number((reviewStats.averageRating ?? 0).toFixed(1)),
        },
        recentOrders,
      },
    });
  } catch (error) {
    next(error);
  }
};

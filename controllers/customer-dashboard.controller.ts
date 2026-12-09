import type { Request, Response, NextFunction } from "express";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { sendResponse } from "../utils/api-response.js";
import { countByField, sumCounts } from "../utils/dashboard-stats.js";

/**
 * Returns aggregated dashboard statistics for the authenticated customer.
 */
export const getCustomerDashboardStats = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;

    const [
      orderStatuses,
      orderSpendRows,
      paymentSummaryRows,
      refundStatuses,
      reviewStatuses,
      cart,
      wishlist,
      addressCount,
      recentOrders,
    ] = await Promise.all([
      countByField(collections.orders, "orderStatus", { customerId }),
      collections.orders
        .aggregate<{ totalSpent: number; totalDiscountSaved: number }>([
          { $match: { customerId, orderStatus: { $ne: "cancelled" } } },
          {
            $group: {
              _id: null,
              totalSpent: { $sum: "$totalAmount" },
              totalDiscountSaved: { $sum: { $ifNull: ["$discount", 0] } },
            },
          },
        ])
        .toArray(),
      collections.payments
        .aggregate<{
          totalPaid: number;
          totalRefunded: number;
          pendingRefundsAmount: number;
        }>([
          { $match: { customerId, status: { $in: ["paid", "refunded"] } } },
          {
            $group: {
              _id: null,
              totalPaid: { $sum: "$amount" },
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
      countByField(collections.refunds, "status", { customerId }),
      countByField(collections.reviews, "status", { userId: customerId }),
      collections.carts.findOne(
        { userId: customerId },
        { projection: { items: 1 } },
      ),
      collections.wishlists.findOne(
        { userId: customerId },
        { projection: { items: 1 } },
      ),
      collections.addresses.countDocuments({ userId: customerId }),
      collections.orders
        .find(
          { customerId },
          {
            projection: {
              orderNumber: 1,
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

    const orderSpend = orderSpendRows[0] ?? {
      totalSpent: 0,
      totalDiscountSaved: 0,
    };

    const paymentStats = paymentSummaryRows[0] ?? {
      totalPaid: 0,
      totalRefunded: 0,
      pendingRefundsAmount: 0,
    };

    const cartItems = cart?.items ?? [];
    const cartTotalQuantity = cartItems.reduce(
      (sum, item) => sum + (item.quantity ?? 0),
      0,
    );

    sendResponse(res, 200, {
      success: true,
      message: "Customer dashboard statistics retrieved successfully",
      data: {
        orders: {
          total: sumCounts(orderStatuses),
          pending: orderStatuses.pending ?? 0,
          confirmed: orderStatuses.confirmed ?? 0,
          processing: orderStatuses.processing ?? 0,
          shipped: orderStatuses.shipped ?? 0,
          delivered: orderStatuses.delivered ?? 0,
          cancelled: orderStatuses.cancelled ?? 0,
          totalSpent: orderSpend.totalSpent,
          totalDiscountSaved: orderSpend.totalDiscountSaved,
        },
        payments: {
          totalPaid: paymentStats.totalPaid,
          totalRefunded: paymentStats.totalRefunded,
          pendingRefundsAmount: paymentStats.pendingRefundsAmount,
          netSpent: paymentStats.totalPaid - paymentStats.totalRefunded,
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
        cart: {
          itemCount: cartItems.length,
          totalQuantity: cartTotalQuantity,
        },
        wishlist: {
          itemCount: wishlist?.items?.length ?? 0,
        },
        addresses: {
          total: addressCount,
        },
        recentOrders,
      },
    });
  } catch (error) {
    next(error);
  }
};

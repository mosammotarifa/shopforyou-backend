import type { ClientSession, ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import type { OrderStatus } from "../types/order.types.js";

/**
 * Computes and persists the aggregate parent orderStatus from its suborders.
 */
export const syncParentOrderStatus = async (
  orderId: ObjectId,
  session?: ClientSession,
): Promise<void> => {
  const sessionOpt = session ? { session } : {};
  const subOrders = await collections.subOrders
    .find({ orderId }, sessionOpt)
    .toArray();

  if (subOrders.length === 0) {
    return;
  }

  const activeSubOrders = subOrders.filter(
    (item) => item.status !== "cancelled",
  );

  let nextOrderStatus: OrderStatus;

  if (activeSubOrders.length === 0) {
    nextOrderStatus = "cancelled";
  } else if (activeSubOrders.every((item) => item.status === "delivered")) {
    nextOrderStatus = "delivered";
  } else if (
    activeSubOrders.every(
      (item) => item.status === "shipped" || item.status === "delivered",
    )
  ) {
    nextOrderStatus = "shipped";
  } else if (
    activeSubOrders.some((item) =>
      ["processing", "shipped", "delivered"].includes(item.status),
    )
  ) {
    nextOrderStatus = "processing";
  } else if (activeSubOrders.every((item) => item.status === "confirmed")) {
    nextOrderStatus = "confirmed";
  } else {
    nextOrderStatus = "pending";
  }

  await collections.orders.updateOne(
    { _id: orderId },
    {
      $set: {
        orderStatus: nextOrderStatus,
        updatedAt: new Date(),
      },
    },
    sessionOpt,
  );
};

import { ObjectId, type ClientSession } from "mongodb";
import { collections } from "../config/collection.js";
import type { Commission } from "../types/commission.types.js";
import type { SubOrder } from "../types/order.types.js";
import { AppError } from "../utils/app-error.js";

const DEFAULT_COMMISSION_RATE = 1000; // 10% in basis points

export const createCommission = async (
  subOrder: SubOrder,
  session?: ClientSession,
): Promise<void> => {
  const grossAmount = subOrder.subtotal;
  const discountAmount = subOrder.discount;
  const netAmount = grossAmount - discountAmount;

  if (netAmount < 0) {
    throw new AppError("Invalid suborder discount amount", 400);
  }

  const commissionAmount = Math.floor(
    (netAmount * DEFAULT_COMMISSION_RATE) / 10000,
  );

  const now = new Date();

  const commission: Commission = {
    _id: new ObjectId(),
    orderId: subOrder.orderId,
    subOrderId: subOrder._id,
    sellerId: subOrder.sellerId,
    storeId: subOrder.storeId,
    grossAmount,
    discountAmount,
    commissionRate: DEFAULT_COMMISSION_RATE,
    commissionAmount,
    sellerEarning: netAmount - commissionAmount,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  await collections.commissions.updateOne(
    { subOrderId: subOrder._id },
    { $setOnInsert: commission },
    {
      upsert: true,
      ...(session ? { session } : {}),
    },
  );
};
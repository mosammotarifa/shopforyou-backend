import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";

import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";
import { validateCoupon } from "../services/coupon.service.js";
import type { Order, OrderItem, SubOrder } from "../types/order.types.js";

const distributeSubOrderDiscounts = (
  subOrders: SubOrder[],
  orderSubtotal: number,
  discountAmount: number,
  couponCode: string | null,
): void => {
  if (discountAmount <= 0 || orderSubtotal <= 0 || subOrders.length === 0) {
    for (const subOrder of subOrders) {
      subOrder.discount = 0;
      subOrder.totalAmount = subOrder.subtotal + subOrder.shippingFee;
    }
    return;
  }

  // Largest-remainder allocation ensures seller discounts sum exactly to discountAmount
  // while keeping 0 <= subOrder.discount <= subOrder.subtotal for every suborder.
  const allocations = subOrders.map((subOrder, index) => {
    const numerator = subOrder.subtotal * discountAmount;
    const base = Math.floor(numerator / orderSubtotal);
    const remainder = numerator % orderSubtotal;
    return { index, base, remainder, max: subOrder.subtotal };
  });

  let leftover =
    discountAmount - allocations.reduce((sum, item) => sum + item.base, 0);

  const byRemainder = [...allocations].sort((a, b) => b.remainder - a.remainder);
  for (const item of byRemainder) {
    if (leftover === 0) break;
    if (item.base < item.max) {
      item.base += 1;
      leftover -= 1;
    }
  }

  for (const item of allocations) {
    const subOrder = subOrders[item.index];
    subOrder.discount = item.base;
    if (couponCode !== null) {
      subOrder.couponCode = couponCode;
    }
    subOrder.totalAmount = subOrder.subtotal + subOrder.shippingFee - item.base;
  }
};

export const checkout = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const session = client.startSession();

  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const { addressId, paymentMethod } = req.body;

    if (typeof addressId !== "string" || !ObjectId.isValid(addressId)) {
      throw new AppError("Invalid address ID", 400);
    }

    const address = await collections.addresses.findOne({
      _id: new ObjectId(addressId),
      userId: customerId,
    });

    if (!address) {
      throw new AppError("Delivery address not found", 404);
    }

    let createdOrder: Order | null = null;

    await session.withTransaction(async () => {
      const cart = await collections.carts.findOne(
        {
          userId: customerId,
          "items.0": { $exists: true },
        },
        { session },
      );

      if (!cart || cart.items.length === 0) {
        throw new AppError("Your cart is empty", 400);
      }
      const groupedItems = new Map<
        string,
        {
          sellerId: string;
          storeId: ObjectId;
          items: OrderItem[];
          subtotal: number;
        }
      >();

      for (const cartItem of cart.items) {
        const variant = await collections.productVariants.findOne(
          {
            _id: cartItem.variantId,
            productId: cartItem.productId,
            isActive: true,
            stock: { $gte: cartItem.quantity },
          },
          { session },
        );

        if (!variant) {
          throw new AppError("A product is unavailable or out of stock", 400);
        }

        const product = await collections.products.findOne(
          {
            _id: cartItem.productId,
            status: "active",
          },
          { session },
        );

        if (!product) {
          throw new AppError("A product is no longer available", 400);
        }

        const [store, category] = await Promise.all([
          collections.stores.findOne(
            {
              _id: product.storeId,
              status: "approved",
            },
            { session },
          ),
          collections.categories.findOne(
            {
              _id: product.categoryId,
              isActive: true,
            },
            { session },
          ),
        ]);

        if (!store || !category) {
          throw new AppError("A seller store or category is unavailable", 400);
        }

        const unitPrice = variant.discountPrice ?? variant.price;
        const subtotal = unitPrice * cartItem.quantity;

        const orderItem: OrderItem = {
          productId: product._id,
          variantId: variant._id,
          productName: product.name,
          variantAttributes: variant.attributes,
          sku: variant.sku,
          image: product.images[0] ?? "",
          unitPrice,
          quantity: cartItem.quantity,
          subtotal,
        };

        const sellerId = product.sellerId;
        const group = groupedItems.get(sellerId);

        if (group) {
          group.items.push(orderItem);
          group.subtotal += subtotal;
        } else {
          groupedItems.set(sellerId, {
            sellerId,
            storeId: store._id,
            items: [orderItem],
            subtotal,
          });
        }

        const stockUpdate = await collections.productVariants.updateOne(
          {
            _id: variant._id,
            isActive: true,
            stock: { $gte: cartItem.quantity },
          },
          {
            $inc: { stock: -cartItem.quantity },
          },
          { session },
        );

        if (stockUpdate.modifiedCount !== 1) {
          throw new AppError("Stock changed. Please try again.", 409);
        }
      }

      const now = new Date();
      const orderId = new ObjectId();

      const shippingFeePerStore = 6000;

      const subOrders: SubOrder[] = Array.from(groupedItems.values()).map(
        (group) => ({
          _id: new ObjectId(),
          orderId,
          sellerId: group.sellerId,
          storeId: group.storeId,
          items: group.items,
          subtotal: group.subtotal,
          shippingFee: shippingFeePerStore,
          discount: 0,
          totalAmount: group.subtotal + shippingFeePerStore,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        }),
      );

      const subtotal = subOrders.reduce(
        (total, item) => total + item.subtotal,
        0,
      );
      let couponId: ObjectId | null = null;
      let couponCode: string | null = null;
      let discountAmount = 0;

      if (req.body.couponCode) {
        const couponResult = await validateCoupon({
          code: req.body.couponCode,
          customerId,
          subtotal,
          session,
        });

        couponId = new ObjectId(couponResult.couponId);
        couponCode = couponResult.code;
        discountAmount = couponResult.discountAmount;

        const couponUpdate = await collections.coupons.updateOne(
          {
            _id: couponId,
            isActive: true,
            startsAt: { $lte: now },
            expiresAt: { $gte: now },
            $or: [
              { usageLimit: null },
              { $expr: { $lt: ["$usageCount", "$usageLimit"] } },
            ],
          },
          {
            $inc: { usageCount: 1 },
            $set: { updatedAt: now },
          },
          { session },
        );

        if (couponUpdate.modifiedCount !== 1) {
          throw new AppError("Coupon is invalid or usage limit reached", 400);
        }

        const usageUpdate = await collections.couponUsages.updateOne(
          {
            couponId,
            customerId,
            usedCount: { $lt: couponResult.perUserLimit },
          },
          {
            $inc: { usedCount: 1 },
            $set: { updatedAt: now },
          },
          { session },
        );

        if (usageUpdate.matchedCount === 0) {
          const existingUsage = await collections.couponUsages.findOne(
            { couponId, customerId },
            { session },
          );

          if (existingUsage) {
            throw new AppError(
              "You have reached this coupon's usage limit",
              400,
            );
          }

          await collections.couponUsages.insertOne(
            {
              _id: new ObjectId(),
              couponId,
              customerId,
              usedCount: 1,
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );
        }

        await collections.couponRedemptions.insertOne(
          {
            _id: new ObjectId(),
            couponId,
            customerId,
            orderId,
            discountAmount,
            createdAt: now,
          },
          { session },
        );
      }

      distributeSubOrderDiscounts(subOrders, subtotal, discountAmount, couponCode);

      const shippingFee = subOrders.reduce(
        (total, item) => total + item.shippingFee,
        0,
      );

      const order: Order = {
        _id: orderId,
        orderNumber: `SF-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`,
        customerId,
        address: {
          fullName: address.fullName,
          phone: address.phone,
          division: address.division,
          district: address.district,
          area: address.area,
          streetAddress: address.streetAddress,
          ...(address.postalCode !== undefined && {
            postalCode: address.postalCode,
          }),
        },
        paymentMethod,
        paymentStatus: "pending",
        orderStatus: "pending",
        subtotal,
        shippingFee,
        discount: discountAmount,
        ...(couponCode !== null && { couponCode }),
        totalAmount: subtotal + shippingFee - discountAmount,
        createdAt: now,
        updatedAt: now,
      };

      await collections.orders.insertOne(order, { session });

      await collections.subOrders.insertMany(subOrders, {
        session,
      });

      const clearCartResult = await collections.carts.updateOne(
        { _id: cart._id, "items.0": { $exists: true } },
        {
          $set: {
            items: [],
            updatedAt: now,
          },
        },
        { session },
      );

      if (clearCartResult.modifiedCount !== 1) {
        throw new AppError("Cart changed during checkout. Please try again.", 409);
      }

      createdOrder = order;
    });

    res.status(201).json({
      success: true,
      message: "Order created successfully",
      data: createdOrder,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

export const getMyOrders = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      collections.orders
        .find({ customerId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collections.orders.countDocuments({ customerId }),
    ]);

    res.status(200).json({
      success: true,
      message: "Orders retrieved successfully",
      data: {
        orders,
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

export const getOrderDetails = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const orderId = parseObjectId(req.params.id, "order ID");

    const order = await collections.orders.findOne({
      _id: orderId,
      customerId,
    });

    if (!order) {
      throw new AppError("Order not found", 404);
    }

    const subOrders = await collections.subOrders
      .find({ orderId: order._id })
      .sort({ createdAt: 1 })
      .toArray();

    const sellerIds = [...new Set(subOrders.map((item) => item.sellerId))];

    const sellers = await Promise.all(
      sellerIds.map(async (sellerId) => {
        const store = await collections.stores.findOne(
          { sellerId },
          { projection: { name: 1, logo: 1, slug: 1 } },
        );

        return {
          sellerId,
          store,
        };
      }),
    );

    res.status(200).json({
      success: true,
      message: "Order details retrieved successfully",
      data: {
        order,
        subOrders,
        sellers,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const cancelMyOrder = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const session = client.startSession();

  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const orderId = parseObjectId(req.params.id, "order ID");

    await session.withTransaction(async () => {
      const order = await collections.orders.findOne(
        {
          _id: orderId,
          customerId,
        },
        { session },
      );

      if (!order) {
        throw new AppError("Order not found", 404);
      }

      if (!["pending", "confirmed"].includes(order.orderStatus)) {
        throw new AppError("This order can no longer be cancelled", 400);
      }

      const subOrders = await collections.subOrders
        .find({ orderId }, { session })
        .toArray();

      for (const subOrder of subOrders) {
        if (!["pending", "confirmed"].includes(subOrder.status)) {
          throw new AppError(
            "One or more seller orders can no longer be cancelled",
            400,
          );
        }
      }

      const now = new Date();
      const cancelOrderResult = await collections.orders.updateOne(
        {
          _id: orderId,
          customerId,
          orderStatus: { $in: ["pending", "confirmed"] },
        },
        {
          $set: {
            orderStatus: "cancelled",
            updatedAt: now,
          },
        },
        { session },
      );

      if (cancelOrderResult.modifiedCount !== 1) {
        throw new AppError("Order could not be cancelled", 409);
      }

      for (const subOrder of subOrders) {
        for (const item of subOrder.items) {
          await collections.productVariants.updateOne(
            { _id: item.variantId },
            { $inc: { stock: item.quantity } },
            { session },
          );
        }
      }

      await collections.subOrders.updateMany(
        { orderId },
        {
          $set: {
            status: "cancelled",
            updatedAt: now,
          },
        },
        { session },
      );

      await collections.payments.updateMany(
        { orderId, status: "pending" },
        {
          $set: {
            status: "failed",
            updatedAt: now,
          },
        },
        { session },
      );

      const redemption = await collections.couponRedemptions.findOneAndDelete(
        { orderId, customerId },
        { session },
      );

      if (redemption) {
        await Promise.all([
          collections.coupons.updateOne(
            { _id: redemption.couponId, usageCount: { $gt: 0 } },
            {
              $inc: { usageCount: -1 },
              $set: { updatedAt: now },
            },
            { session },
          ),
          collections.couponUsages.updateOne(
            {
              couponId: redemption.couponId,
              customerId,
              usedCount: { $gt: 0 },
            },
            {
              $inc: { usedCount: -1 },
              $set: { updatedAt: now },
            },
            { session },
          ),
        ]);
      }
    });

    res.status(200).json({
      success: true,
      message: "Order cancelled successfully",
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

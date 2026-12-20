
import { collections } from "./collection.js";

export const createIndexes = async (): Promise<void> => {
  // Addresses
  await collections.addresses.createIndex({ userId: 1 });

  // Stores
  await collections.stores.createIndex(
    { sellerId: 1 },
    { unique: true }
  );
  await collections.stores.createIndex(
    { slug: 1 },
    { unique: true }
  );

  // Categories
  await collections.categories.createIndex(
    { slug: 1 },
    { unique: true }
  );
  await collections.categories.createIndex({ parentId: 1 });

  // Products
  await collections.products.createIndex(
    { slug: 1 },
    { unique: true }
  );
  await collections.products.createIndex({
    status: 1,
    categoryId: 1,
    createdAt: -1,
  });
  await collections.products.createIndex({
    storeId: 1,
    status: 1,
  });
  await collections.products.createIndex({
    sellerId: 1,
    status: 1,
    createdAt: -1,
  });

  // Product variants
  await collections.productVariants.createIndex(
    { sku: 1 },
    { unique: true }
  );
  await collections.productVariants.createIndex({ productId: 1 });

  // Carts
  await collections.carts.createIndex(
    { userId: 1 },
    { unique: true }
  );

  // Wishlists
  await collections.wishlists.createIndex(
    { userId: 1 },
    { unique: true }
  );

  // Orders
  await collections.orders.createIndex(
    { orderNumber: 1 },
    { unique: true }
  );
  await collections.orders.createIndex({
    customerId: 1,
    createdAt: -1,
  });
  await collections.orders.createIndex({
    orderStatus: 1,
    createdAt: -1,
  });

  // Suborders
  await collections.subOrders.createIndex({ orderId: 1 });
  await collections.subOrders.createIndex({
    sellerId: 1,
    status: 1,
    createdAt: -1,
  });

  // Payments
  await collections.payments.createIndex({ orderId: 1 });
  await collections.payments.createIndex({
    customerId: 1,
    createdAt: -1,
  });
  await collections.payments.createIndex({ status: 1 });
  await collections.payments.createIndex(
    { transactionId: 1 },
    {
      unique: true,
      partialFilterExpression: {
        transactionId: { $type: "string" },
      },
    }
  );
  await collections.payments.createIndex(
    { stripeSessionId: 1 },
    {
      unique: true,
      partialFilterExpression: {
        stripeSessionId: { $type: "string" },
      },
    }
  );
  await collections.payments.createIndex({
    stripeCustomerId: 1,
  });
  await collections.payments.createIndex(
    { stripePaymentIntentId: 1 },
    {
      unique: true,
      partialFilterExpression: {
        stripePaymentIntentId: { $type: "string" },
      },
    }
  );

  // Shipments
  await collections.shipments.createIndex({ subOrderId: 1 });
  await collections.shipments.createIndex(
    { trackingNumber: 1 },
    {
      unique: true,
      partialFilterExpression: {
        trackingNumber: { $type: "string" },
      },
    }
  );

  // Reviews
  await collections.reviews.createIndex(
    { userId: 1, productId: 1 },
    { unique: true }
  );
  await collections.reviews.createIndex({ productId: 1 });
  await collections.reviews.createIndex({
    status: 1,
    createdAt: -1,
  });
  await collections.reviews.createIndex({
    userId: 1,
    status: 1,
  });

  // Coupons
  await collections.coupons.createIndex(
    { code: 1 },
    { unique: true }
  );

  // Coupon redemptions
  await collections.couponRedemptions.createIndex(
    { couponId: 1, customerId: 1, orderId: 1 },
    { unique: true }
  );
  await collections.couponRedemptions.createIndex({
    couponId: 1,
    customerId: 1,
  });

  // Coupon usages
  await collections.couponUsages.createIndex(
    { couponId: 1, customerId: 1 },
    { unique: true }
  );

  // Commissions
  await collections.commissions.createIndex({ sellerId: 1 });
  await collections.commissions.createIndex({
    sellerId: 1,
    createdAt: -1,
  });
  await collections.commissions.createIndex({
    status: 1,
    createdAt: -1,
  });
  await collections.commissions.createIndex(
    { subOrderId: 1 },
    { unique: true }
  );

  // Refunds
  await collections.refunds.createIndex({ orderId: 1 });
  await collections.refunds.createIndex({ paymentId: 1 });
  await collections.refunds.createIndex({
    customerId: 1,
    createdAt: -1,
  });
  await collections.refunds.createIndex({
    status: 1,
    createdAt: -1,
  });
  await collections.refunds.createIndex(
    { refundTransactionId: 1 },
    {
      unique: true,
      partialFilterExpression: {
        refundTransactionId: { $type: "string" },
      },
    }
  );
  await collections.refunds.createIndex(
    { gatewayRefundId: 1 },
    {
      unique: true,
      partialFilterExpression: {
        gatewayRefundId: { $type: "string" },
      },
    }
  );

  // Stripe webhook idempotency events
  await collections.webhookEvents.createIndex(
    { eventId: 1 },
    { unique: true }
  );

  console.log("MongoDB indexes created successfully");
};

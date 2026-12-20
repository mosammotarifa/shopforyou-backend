import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { createIndexes } from "./config/indexes.js";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware.js";
import productRoutes from "./routes/product.routes.js";
import userRoutes from "./routes/user.routes.js";
import storeRoutes from "./routes/store.routes.js";
import adminStoreRoutes from "./routes/admin-store.routes.js";
import adminProductRoutes from "./routes/admin-product.routes.js";
import adminCategoryRoutes from "./routes/admin-category.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import wishlistRoutes from "./routes/wishlist.routes.js";
import addressRoutes from "./routes/address.routes.js";
import orderRoutes from "./routes/order.routes.js";
import sellerOrderRoutes from "./routes/seller-order.routes.js";
import sellerCommissionRoutes from "./routes/seller-commission.routes.js";
import adminCommissionRoutes from "./routes/admin-commission.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import adminReviewRoutes from "./routes/admin-review.routes.js";
import shipmentRoutes from "./routes/shipment.routes.js";
import adminShipmentRoutes from "./routes/admin-shipment.routes.js";
import couponRoutes from "./routes/coupon.routes.js";
import adminCouponRoutes from "./routes/admin-coupon.routes.js";
import refundRoutes from "./routes/refund.routes.js";
import adminRefundRoutes from "./routes/admin-refund.routes.js";
import adminDashboardRoutes from "./routes/admin-dashboard.routes.js";
import sellerDashboardRoutes from "./routes/seller-dashboard.routes.js";
import customerDashboardRoutes from "./routes/customer-dashboard.routes.js";
import { sendResponse } from "./utils/api-response.js";

const app = express();

// Middlewares
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  })
);

// Raw body is required before express.json() for Stripe webhook signature verification
app.use(
  "/api/payments/webhook",
  express.raw({ type: "application/json" })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get("/", (_req, res) => {
  sendResponse(res, 200, {
    success: true,
    message: "ShopForYou API is running",
  });
});

// Routes
app.use("/api/users", userRoutes);
app.use("/api/stores", storeRoutes);
app.use("/api/admin/stores", adminStoreRoutes);
app.use("/api/admin/products", adminProductRoutes);
app.use("/api/admin/categories", adminCategoryRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/seller/orders", sellerOrderRoutes);
app.use("/api/seller/commissions", sellerCommissionRoutes);
app.use("/api/admin/commissions", adminCommissionRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/admin/reviews", adminReviewRoutes);
app.use("/api/shipments", shipmentRoutes);
app.use("/api/admin/shipments", adminShipmentRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/admin/coupons", adminCouponRoutes);
app.use("/api/refunds", refundRoutes);
app.use("/api/admin/refunds", adminRefundRoutes);
app.use("/api/admin/dashboard", adminDashboardRoutes);
app.use("/api/seller/dashboard", sellerDashboardRoutes);
app.use("/api/customer/dashboard", customerDashboardRoutes);

// Error middlewares (must come after all routes)
app.use(notFoundHandler);
app.use(errorHandler);

const startServer = async (): Promise<void> => {
  try {
    await connectDB();
    await createIndexes();

    app.listen(env.PORT, () => {
      console.log(`ShopForYou server running on port ${env.PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

startServer();

export default app;

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express, { type Request, type Response, type NextFunction } from "express";
import { MongoServerError, ObjectId } from "mongodb";
import Stripe from "stripe";

import { validate } from "../middlewares/validate.middleware.js";
import { errorHandler, notFoundHandler } from "../middlewares/error.middleware.js";
import {
  authorizeRoles,
  type UserRole,
} from "../middlewares/role.middleware.js";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";

import {
  adminProductIdSchema,
  rejectProductSchema,
} from "../validators/admin-product.validator.js";
import { updateRefundStatusSchema } from "../validators/admin-refund.validator.js";
import {
  adminCouponQuerySchema,
  couponIdSchema,
} from "../validators/coupon.validator.js";
import { orderIdSchema, orderQuerySchema } from "../validators/order.validator.js";
import {
  sellerOrderIdSchema,
  sellerOrderQuerySchema,
  updateSellerOrderStatusSchema,
} from "../validators/seller-order.validator.js";
import {
  productReviewsParamSchema,
  productSummaryParamSchema,
} from "../validators/review.validator.js";
import {
  refundQuerySchema,
  requestRefundSchema,
} from "../validators/refund.validator.js";
import { createStoreSchema } from "../validators/store.validator.js";
import { sellerCommissionQuerySchema } from "../validators/admin-commission.validator.js";
import { updateShipmentStatusSchema } from "../validators/shipment.validator.js";
import {
  adminCategoryQuerySchema,
  categoryIdSchema,
  createCategorySchema,
  updateCategorySchema,
} from "../validators/category.validator.js";
import {
  initiatePaymentSchema,
  paymentIdSchema,
  paymentQuerySchema,
  verifyStripeSessionSchema,
} from "../validators/payment.validator.js";

const VALID_ID = "507f1f77bcf86cd799439011";

const buildTestServer = async (): Promise<{ server: Server; baseUrl: string }> => {
  process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/shopforyou-test";
  process.env.FRONTEND_URL ??= "http://localhost:3000";
  process.env.STRIPE_SECRET_KEY ??= "sk_test_mock_key_for_unit_tests";
  process.env.STRIPE_WEBHOOK_SECRET ??= "whsec_test_secret_for_unit_tests";
  const { requireApprovedSeller } = await import(
    "../middlewares/approved-seller.middleware.js"
  );
  const { constructStripeWebhookEvent } = await import(
    "../services/stripe.service.js"
  );

  const app = express();
  app.use("/api/payments/webhook", express.raw({ type: "application/json" }));
  app.use(express.json());

  // Fake authenticated user injector for permission tests
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const roleHeader = req.headers["x-test-role"];
    const statusHeader = req.headers["x-test-seller-status"];

    if (typeof roleHeader === "string" && roleHeader.length > 0) {
      (req as AuthenticatedRequest).user = {
        id: VALID_ID,
        role: roleHeader as UserRole,
        sellerStatus: typeof statusHeader === "string" ? statusHeader : "none",
        email: "test@example.com",
        name: "Test User",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    next();
  });

  // Validation routes
  app.get("/orders", validate(orderQuerySchema), (_req, res) => {
    res.json({ success: true, validated: res.locals.validated });
  });
  app.get("/orders/:id", validate(orderIdSchema), (_req, res) => {
    res.json({ success: true });
  });
  app.get("/seller/orders", validate(sellerOrderQuerySchema), (_req, res) => {
    res.json({ success: true, validated: res.locals.validated });
  });
  app.patch(
    "/seller/orders/:id/status",
    validate(updateSellerOrderStatusSchema),
    (_req, res) => {
      res.json({ success: true });
    }
  );
  app.get("/seller/orders/:id", validate(sellerOrderIdSchema), (_req, res) => {
    res.json({ success: true });
  });
  app.delete("/admin/coupons/:id", validate(couponIdSchema), (_req, res) => {
    res.json({ success: true });
  });
  app.get("/admin/coupons", validate(adminCouponQuerySchema), (_req, res) => {
    res.json({ success: true, validated: res.locals.validated });
  });
  app.patch(
    "/admin/products/:id/approve",
    validate(adminProductIdSchema),
    (_req, res) => {
      res.json({ success: true });
    }
  );
  app.patch(
    "/admin/products/:id/reject",
    validate(rejectProductSchema),
    (_req, res) => {
      res.json({ success: true });
    }
  );
  app.get(
    "/reviews/product/:productId",
    validate(productReviewsParamSchema),
    (_req, res) => {
      res.json({ success: true, validated: res.locals.validated });
    }
  );
  app.post("/refunds", validate(requestRefundSchema), (req, res) => {
    res.status(201).json({ success: true, body: req.body });
  });
  app.post("/stores", validate(createStoreSchema), (req, res) => {
    res.status(201).json({ success: true, body: req.body });
  });
  app.get("/refunds", validate(refundQuerySchema), (_req, res) => {
    res.json({ success: true, validated: res.locals.validated });
  });
  app.get(
    "/seller/commissions",
    validate(sellerCommissionQuerySchema),
    (_req, res) => {
      res.json({ success: true, validated: res.locals.validated });
    }
  );

  app.get(
    "/reviews/product/:productId/summary",
    validate(productSummaryParamSchema),
    (_req, res) => {
      res.json({ success: true });
    }
  );
  app.patch(
    "/admin/refunds/:id/status",
    validate(updateRefundStatusSchema),
    (_req, res) => {
      res.json({ success: true });
    }
  );
  app.patch(
    "/shipments/:id/status",
    validate(updateShipmentStatusSchema),
    (_req, res) => {
      res.json({ success: true });
    }
  );
  app.get(
    "/admin/categories",
    validate(adminCategoryQuerySchema),
    (_req, res) => {
      res.json({ success: true, validated: res.locals.validated });
    }
  );
  app.get("/admin/categories/:id", validate(categoryIdSchema), (_req, res) => {
    res.json({ success: true });
  });
  app.post("/admin/categories", validate(createCategorySchema), (req, res) => {
    res.status(201).json({ success: true, body: req.body });
  });
  app.patch(
    "/admin/categories/:id",
    validate(updateCategorySchema),
    (req, res) => {
      res.json({ success: true, body: req.body });
    }
  );
  app.delete("/admin/categories/:id", validate(categoryIdSchema), (_req, res) => {
    res.json({ success: true });
  });
  app.post("/payments/initiate", validate(initiatePaymentSchema), (req, res) => {
    res.json({ success: true, body: req.body });
  });
  app.post(
    "/payments/verify-session",
    validate(verifyStripeSessionSchema),
    (req, res) => {
      res.json({ success: true, body: req.body });
    }
  );
  app.get("/payments", validate(paymentQuerySchema), (_req, res) => {
    res.json({ success: true, validated: res.locals.validated });
  });
  app.get("/payments/:id", validate(paymentIdSchema), (_req, res) => {
    res.json({ success: true });
  });
  app.post("/api/payments/webhook", (req, res) => {
    const signature = req.headers["stripe-signature"];
    if (typeof signature !== "string" || signature.length === 0) {
      throw new AppError("Missing Stripe signature header", 400);
    }
    if (!Buffer.isBuffer(req.body)) {
      throw new AppError("Raw request body is required for Stripe webhook", 400);
    }
    const event = constructStripeWebhookEvent(req.body, signature);
    res.json({ success: true, eventType: event.type });
  });

  // Permission routes
  app.get("/perm/customer", authorizeRoles("customer"), (_req, res) => {
    res.json({ success: true });
  });
  app.get("/perm/admin", authorizeRoles("admin"), (_req, res) => {
    res.json({ success: true });
  });
  app.get(
    "/perm/seller-approved",
    requireApprovedSeller,
    (_req, res) => {
      res.json({ success: true });
    }
  );

  // Error handling routes
  app.get("/err/app", () => {
    throw new AppError("Custom forbidden", 403);
  });
  app.get("/err/dup", () => {
    const dupErr = new MongoServerError({
      message: "E11000 duplicate key error",
      code: 11000,
      keyPattern: { sku: 1 },
    });
    throw dupErr;
  });
  app.get("/err/bson", () => {
    throw new ObjectId("invalid-object-id");
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
};

describe("API validation, permissions, and error hardening", () => {
  let server: Server;
  let baseUrl: string;

  before(async () => {
    const started = await buildTestServer();
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("rejects invalid ObjectId params with 400", async () => {
    const targets = [
      { method: "GET", path: "/orders/not-an-id" },
      { method: "GET", path: "/seller/orders/not-an-id" },
      { method: "DELETE", path: "/admin/coupons/bad-id" },
      { method: "PATCH", path: "/admin/products/bad-id/approve" },
      { method: "GET", path: "/reviews/product/bad-id" },
    ];

    for (const target of targets) {
      const res = await fetch(`${baseUrl}${target.path}`, {
        method: target.method,
      });
      assert.equal(res.status, 400, `${target.method} ${target.path}`);
      const json = (await res.json()) as { success: boolean; message: string };
      assert.equal(json.success, false);
      assert.equal(json.message, "Validation failed");
    }
  });

  it("accepts valid params and stores coerced query on res.locals.validated without failing on Express 5", async () => {
    const res = await fetch(`${baseUrl}/orders?page=2&limit=25`);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      success: boolean;
      validated: { query: { page: number; limit: number } };
    };
    assert.equal(json.success, true);
    assert.equal(json.validated.query.page, 2);
    assert.equal(json.validated.query.limit, 25);
  });

  it("rejects invalid pagination and enum query/body inputs", async () => {
    const badPage = await fetch(`${baseUrl}/admin/coupons?page=abc`);
    assert.equal(badPage.status, 400);

    const badRefundStatus = await fetch(`${baseUrl}/refunds?status=bogus`);
    assert.equal(badRefundStatus.status, 400);

    const badCommLimit = await fetch(`${baseUrl}/seller/commissions?limit=999`);
    assert.equal(badCommLimit.status, 400);

    const badSellerStatus = await fetch(
      `${baseUrl}/seller/orders/${VALID_ID}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "delivered" }),
      }
    );
    assert.equal(badSellerStatus.status, 400);

    const badRejectReason = await fetch(
      `${baseUrl}/admin/products/${VALID_ID}/reject`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "no" }),
      }
    );
    assert.equal(badRejectReason.status, 400);

    const validReject = await fetch(
      `${baseUrl}/admin/products/${VALID_ID}/reject`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Missing safety labels" }),
      }
    );
    assert.equal(validReject.status, 200);

    const invalidRefundProcessing = await fetch(
      `${baseUrl}/admin/refunds/${VALID_ID}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "processing" }),
      }
    );
    assert.equal(invalidRefundProcessing.status, 400);

    const invalidShipmentStatus = await fetch(
      `${baseUrl}/shipments/${VALID_ID}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "returned" }),
      }
    );
    assert.equal(invalidShipmentStatus.status, 400);

    const validSummary = await fetch(
      `${baseUrl}/reviews/product/${VALID_ID}/summary`
    );
    assert.equal(validSummary.status, 200);

    const missingCategoryFields = await fetch(`${baseUrl}/admin/categories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Electronics" }),
    });
    assert.equal(missingCategoryFields.status, 400);

    const validCategoryCreate = await fetch(`${baseUrl}/admin/categories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Electronics",
        slug: "Electronics & Gadgets",
        description: "Phones, laptops, and audio gear",
        image: "https://example.com/cat.png",
      }),
    });
    assert.equal(validCategoryCreate.status, 201);
    const createdCatJson = (await validCategoryCreate.json()) as {
      body: { slug: string };
    };
    assert.equal(createdCatJson.body.slug, "electronics-gadgets");

    const invalidCategoryQuery = await fetch(
      `${baseUrl}/admin/categories?isActive=maybe`
    );
    assert.equal(invalidCategoryQuery.status, 400);

    const invalidCategoryIdDelete = await fetch(
      `${baseUrl}/admin/categories/bad-id`,
      { method: "DELETE" }
    );
    assert.equal(invalidCategoryIdDelete.status, 400);

    const badPaymentOrder = await fetch(`${baseUrl}/payments/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: "bad-id" }),
    });
    assert.equal(badPaymentOrder.status, 400);

    const validPaymentInitiate = await fetch(`${baseUrl}/payments/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: VALID_ID }),
    });
    assert.equal(validPaymentInitiate.status, 200);
    const payInitJson = (await validPaymentInitiate.json()) as {
      body: { mode: string };
    };
    assert.equal(payInitJson.body.mode, "checkout");

    const badVerifySession = await fetch(`${baseUrl}/payments/verify-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "" }),
    });
    assert.equal(badVerifySession.status, 400);

    const partialWithoutAmount = await fetch(`${baseUrl}/refunds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: VALID_ID,
        type: "partial",
        reason: "Defective item arrived",
      }),
    });
    assert.equal(partialWithoutAmount.status, 400);

    const negativeRefundAmount = await fetch(`${baseUrl}/refunds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: VALID_ID,
        type: "partial",
        amount: -500,
        reason: "Defective item arrived",
      }),
    });
    assert.equal(negativeRefundAmount.status, 400);

    const validPartialRefund = await fetch(`${baseUrl}/refunds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: VALID_ID,
        type: "partial",
        amount: 2500,
        reason: "One item was damaged",
      }),
    });
    assert.equal(validPartialRefund.status, 201);

    const storeWithoutEmailPhone = await fetch(`${baseUrl}/stores`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "My Demo Store",
        description: "Selling quality handmade accessories online",
        address: "House 12, Road 5, Dhanmondi, Dhaka",
      }),
    });
    assert.equal(storeWithoutEmailPhone.status, 201);

    const storeInvalidEmail = await fetch(`${baseUrl}/stores`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "My Demo Store",
        description: "Selling quality handmade accessories online",
        address: "House 12, Road 5, Dhanmondi, Dhaka",
        email: "not-an-email",
      }),
    });
    assert.equal(storeInvalidEmail.status, 400);

    const badPaymentQuery = await fetch(`${baseUrl}/payments?status=unknown`);
    assert.equal(badPaymentQuery.status, 400);
  });

  it("verifies raw body Stripe webhook signatures", async () => {
    const payload = JSON.stringify({
      id: "evt_test_123",
      object: "event",
      type: "checkout.session.completed",
      data: { object: { id: "cs_test_123" } },
    });

    const missingSig = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    assert.equal(missingSig.status, 400);

    const invalidSig = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": "t=123,v1=invalid",
      },
      body: payload,
    });
    assert.equal(invalidSig.status, 400);

    const validHeader = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_test_secret_for_unit_tests",
    });
    const validWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": validHeader,
      },
      body: payload,
    });
    assert.equal(validWebhook.status, 200);
    const webhookJson = (await validWebhook.json()) as {
      success: boolean;
      eventType: string;
    };
    assert.equal(webhookJson.success, true);
    assert.equal(webhookJson.eventType, "checkout.session.completed");
  });

  it("enforces role and approved-seller permissions", async () => {
    const unauth = await fetch(`${baseUrl}/perm/customer`);
    assert.equal(unauth.status, 401);

    const customerOnAdmin = await fetch(`${baseUrl}/perm/admin`, {
      headers: { "x-test-role": "customer" },
    });
    assert.equal(customerOnAdmin.status, 403);

    const customerOk = await fetch(`${baseUrl}/perm/customer`, {
      headers: { "x-test-role": "customer" },
    });
    assert.equal(customerOk.status, 200);

    const unauthSellerCheck = await fetch(`${baseUrl}/perm/seller-approved`);
    assert.equal(unauthSellerCheck.status, 401);

    const customerOnSellerApproved = await fetch(`${baseUrl}/perm/seller-approved`, {
      headers: { "x-test-role": "customer" },
    });
    assert.equal(customerOnSellerApproved.status, 403);
  });

  it("maps AppError, SyntaxError, Mongo duplicate key (11000), BSONError, and 404 consistently", async () => {
    const appErr = await fetch(`${baseUrl}/err/app`);
    assert.equal(appErr.status, 403);

    const dupErr = await fetch(`${baseUrl}/err/dup`);
    assert.equal(dupErr.status, 409);
    const dupJson = (await dupErr.json()) as { message: string };
    assert.equal(dupJson.message, "Duplicate value for sku");

    const bsonErr = await fetch(`${baseUrl}/err/bson`);
    assert.equal(bsonErr.status, 400);
    const bsonJson = (await bsonErr.json()) as { message: string };
    assert.equal(bsonJson.message, "Invalid identifier format");

    const badJson = await fetch(`${baseUrl}/admin/products/${VALID_ID}/reject`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });
    assert.equal(badJson.status, 400);
    const badJsonBody = (await badJson.json()) as { message: string };
    assert.equal(badJsonBody.message, "Invalid JSON payload");

    const missingRoute = await fetch(`${baseUrl}/does-not-exist`);
    assert.equal(missingRoute.status, 404);
  });
});

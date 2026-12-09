import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express, { type Request, type Response, type NextFunction } from "express";
import { MongoServerError, ObjectId } from "mongodb";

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
import { refundQuerySchema } from "../validators/refund.validator.js";
import { sellerCommissionQuerySchema } from "../validators/admin-commission.validator.js";
import { updateShipmentStatusSchema } from "../validators/shipment.validator.js";

const VALID_ID = "507f1f77bcf86cd799439011";

const buildTestServer = async (): Promise<{ server: Server; baseUrl: string }> => {
  process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/shopforyou-test";
  process.env.FRONTEND_URL ??= "http://localhost:3000";
  const { requireApprovedSeller } = await import(
    "../middlewares/approved-seller.middleware.js"
  );

  const app = express();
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

# ShopForYou Backend

Multi-vendor e-commerce REST API built with **Express 5**, **TypeScript** (NodeNext ESM), **MongoDB** (native driver with transactions & indexes), **Better Auth**, **Zod**, and **SSLCOMMERZ**.

---

## Tech Stack

- **Runtime & Framework:** Node.js, Express `^5.3.0`, TypeScript (`NodeNext` ESM)
- **Database:** MongoDB (`mongodb ^7.10.0`) — database name `shopforyou`, transactional checkout, stock reservations, refunds, and commissions
- **Authentication & Sessions:** Better Auth (`better-auth`, `@better-auth/mongo-adapter`)
- **Validation:** Zod (`zod ^4.6.7`) via centralized request validation middleware (`body`, `params`, `query`)
- **Payments & Refunds:** SSLCOMMERZ payment initiation, IPN/transaction validation, and gateway refund initiation/status verification

---

## Project Structure

```text
shopforyou-backend/
├── config/
│   ├── auth.ts             # Better Auth configuration & role/sellerStatus hooks
│   ├── collection.ts       # Typed MongoDB collection getters
│   ├── db.ts               # MongoClient connection & getDB helper
│   ├── env.ts              # Required environment validation & typed env exports
│   └── indexes.ts          # MongoDB index creation on startup
├── controllers/            # Route handlers grouped by domain & role
├── middlewares/
│   ├── approved-seller.middleware.ts  # Ensures seller has an approved store (attaches req.store)
│   ├── auth.middleware.ts             # Better Auth session verification (requireAuth)
│   ├── error.middleware.ts            # 404 & unified AppError / JSON / BSON / 11000 error handler
│   ├── role.middleware.ts             # Role guard (authorizeRoles)
│   └── validate.middleware.ts         # Zod schema validator for body/params/query
├── routes/                 # Express routers mounted in index.ts
├── services/               # Coupon, commission, order-status sync, review rating, SSLCOMMERZ services
├── tests/                  # Automated node:test suites
├── types/                  # TypeScript domain interfaces
├── utils/                  # api-response, app-error, dashboard-stats, object-id helpers
├── validators/             # Zod validation schemas
├── index.ts                # Express app setup, route mounting, DB/index init & server startup
├── package.json
└── tsconfig.json
```

---

## Environment Variables

Create a `.env` file in the project root:

```env
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/<db>?retryWrites=true&w=majority
FRONTEND_URL=http://localhost:3000

# Better Auth
BETTER_AUTH_SECRET=your-better-auth-secret
BETTER_AUTH_URL=http://localhost:5000

# SSLCOMMERZ
SSLCOMMERZ_STORE_ID=your-store-id
SSLCOMMERZ_STORE_PASSWORD=your-store-password
SSLCOMMERZ_IS_LIVE=false
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `MONGODB_URI` | Yes | — | MongoDB connection string (`shopforyou` database) |
| `FRONTEND_URL` | Yes | — | Allowed CORS origin & payment callback redirect base URL |
| `PORT` | No | `5000` | HTTP server port |
| `BETTER_AUTH_SECRET` | Recommended | — | Secret used by Better Auth |
| `BETTER_AUTH_URL` | No | `http://localhost:<PORT>` | Base backend URL for Better Auth & SSLCOMMERZ callback URLs |
| `SSLCOMMERZ_STORE_ID` | For payments | `""` | SSLCOMMERZ store ID |
| `SSLCOMMERZ_STORE_PASSWORD` | For payments | `""` | SSLCOMMERZ store password |
| `SSLCOMMERZ_IS_LIVE` | No | `false` | `"true"` for live gateway, `"false"` for sandbox |

---

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Typecheck
npm run typecheck

# 3. Run automated tests (builds TypeScript + executes node:test)
npm test

# 4. Run development server (watches index.ts with .env)
npm run dev

# 5. Build & run production bundle
npm run build
npm start
```

> **Windows PowerShell note:** If `npm` is blocked by PowerShell script execution policy, use `npm.cmd` (e.g., `npm.cmd run dev`, `npm.cmd test`).

---

## Roles & Access Control

- `customer` — default sign-up role; can manage addresses, cart, wishlist, orders, payments, refunds, and verified-purchase reviews.
- `seller` — signs up with `sellerStatus: "pending"`; can create/view/update their store and manage seller orders/shipments/commissions. Product creation and management additionally require an **approved store** (`requireApprovedSeller`).
- `admin` — manages store approvals, product approvals, categories, coupons, reviews, commissions, refunds, shipments overview, and platform dashboard statistics.

Monetary amounts (prices, totals, discounts, commissions, refunds) are stored and processed in **poisha** (100 poisha = 1 BDT) using integer arithmetic.

---

## Core Workflows & Features Implemented

### 1. TypeScript ESM & Unified App Entry
- Configured as ESM (`"type": "module"`) with TypeScript `"module": "NodeNext"` and `"moduleResolution": "NodeNext"` (relative imports use `.js` extensions).
- Combined Express configuration, middleware wiring, all 25 `/api/*` routers, error handlers, MongoDB connection, and index initialization into [index.ts](index.ts).
- Validates required environment variables (`MONGODB_URI`, `FRONTEND_URL`) at startup in [config/env.ts](config/env.ts).

### 2. Authentication & Seller Onboarding (`config/auth.ts`)
- Powered by Better Auth with `@better-auth/mongo-adapter` and `emailAndPassword` enabled.
- Custom `role` input validator allows only `"customer"` or `"seller"` on sign-up (blocking `"admin"` registration).
- Additional user fields include `phone` (optional) and `sellerStatus` (`input: false`, automatically set by `databaseHooks.user.create.before` to `"pending"` for sellers and `"none"` for customers).
- Protected endpoints verify sessions via `requireAuth`, enforce roles via `authorizeRoles(...)`, and enforce approved-store ownership on seller catalog routes via `requireApprovedSeller`.

### 3. Storefront, Catalog & Categories
- Sellers create a store (`status: "pending"`), which admins approve or reject transactionally (syncing `users.sellerStatus` alongside `stores.status`).
- Approved sellers create products (`draft`), attach SKU-unique `productVariants` (price, optional `discountPrice`, stock), and submit them (`pending_review`) for admin approval (`active` / `rejected`) or soft-delete (`deleted`).
- Categories support hierarchical `parentId` links with circular-parent prevention (`ensureNoParentCycle`) and active-only filtering.
- Public product listing supports escaped regex `search` / `brand` matching, price range filtering, sorting, and filtering to `active` products inside `approved` stores and `active` categories.

### 4. Cart, Wishlist, Multi-Vendor Checkout & Order Lifecycle
- Customers manage delivery addresses (`isDefault` auto-assigned on first address and auto-reassigned on delete/unset), carts, and wishlists (using ObjectId `.equals()` matching and approved-store / stock checks).
- Checkout runs inside a MongoDB transaction (`client.startSession()` + `session.withTransaction`):
  - Atomically reads and clears the customer's cart (`modifiedCount === 1` guard prevents duplicate checkout races).
  - Validates active variants, decrements variant stock with `stock >= quantity` guards, groups items by seller into `subOrders`, applies `shippingFeePerStore = 6000` poisha per seller, and creates the parent `order`.
  - Synchronizes parent `orders.orderStatus` across all non-cancelled `subOrders` (`order-status.service.ts`) whenever seller order statuses or shipments advance.
  - Order cancellation (`pending` / `confirmed` only) transactionally cancels parent order + suborders and restores variant stock.

### 5. Coupons & Multi-Seller Discount Distribution
- Coupons support `"percentage"` (basis points with optional `maxDiscountAmount` cap) and `"fixed"` amounts, `minOrderAmount`, active date windows (`startsAt` to `expiresAt`), global `usageLimit`, and `perUserLimit`.
- Inside checkout transactions, coupon validity, global `usageCount`, atomic per-customer counters (`couponUsages`), and per-order redemption records (`couponRedemptions`) are updated atomically.
- Coupon discounts are split across seller `subOrders` using **largest-remainder allocation** (`distributeSubOrderDiscounts`) so seller discounts sum strictly to the parent order discount.

### 6. Payments (`cod` & SSLCOMMERZ)
- Supports both Cash on Delivery (`cod`) and `online` (`SSLCOMMERZ`) checkout orders.
- Payment initiation validates order eligibility, prevents duplicate paid sessions, calls SSLCOMMERZ session API (with timeout & retry-safe pending rollback on failure), and stores the gateway session.
- `success` and `ipn` endpoints verify transactions via SSLCOMMERZ's validation API (`VALID` / `VALIDATED`, matching `tran_id`, amount, and `BDT` currency), atomically mark payment + order `"paid"`, and persist `bankTransactionId` needed for gateway refunds.

### 7. Shipments & Seller Commissions
- Sellers create shipments (`courierName`, unique `trackingNumber`, optional `trackingUrl`) and advance tracking (`processing` -> `shipped` -> `in_transit` -> `out_for_delivery` -> `delivered`).
- Marking a shipment `"delivered"` atomically transitions the linked suborder to `"delivered"`, syncs parent `orderStatus`, and creates a `10%` (`1000` bps) commission record (`commission.service.ts`) in the same transaction.
- Admins view platform commission summaries and manage commission payouts (`pending` -> `approved` / `cancelled` -> `paid`).

### 8. Two-Phase Refunds with SSLCOMMERZ
- `payments` track both `refundedAmount` (completed) and `refundPendingAmount` (reserved) so customers cannot submit overlapping requests exceeding what they paid.
- Customer refund requests atomically reserve `refundPendingAmount` and insert the `refund` (`"requested"`) inside a single transaction.
- Admin rejection or gateway cancellation releases `refundPendingAmount`; admin approval generates a unique `refundTransactionId` before calling SSLCOMMERZ with `bankTransactionId`, records `gatewayRefundId`, and keeps funds reserved in `"processing"` until `verify` confirms SSLCOMMERZ status (`refunded` -> marks refund `"completed"`, updates `refundedAmount`, `payment.status`, and `order.paymentStatus` to `"partially_refunded"` or `"refunded"`).

### 9. Verified-Purchase Reviews & Dashboards
- Customers can submit one review per purchased product only after a suborder containing that product reaches `"delivered"`.
- Approving a review recalculates product `averageRating`, `reviewCount`, and `ratingSummary` (`services/review.service.ts`); public rating summary also returns 1–5 star `distribution`.
- Role-scoped dashboards expose live aggregations:
  - **Admin Dashboard:** users/pending sellers, stores, products, orders & volume, gross/refunded/pending/net payment revenue, commissions, refunds, reviews, and latest 5 orders.
  - **Seller Dashboard:** store summary, product statuses, suborder counts & sales volume, shipment statuses, gross/discount/commission/net/pending/approved/paid earnings, approved review stats, and latest 5 suborders.
  - **Customer Dashboard:** order breakdown & total spent/saved, payment totals (paid, refunded, pending, net), refund & review counts, cart/wishlist/address counts, and latest 5 orders.

---

## MongoDB Collections & Indexes

Defined in [config/collection.ts](config/collection.ts) and initialized on startup by [config/indexes.ts](config/indexes.ts) across 18 collections:
- `user`, `addresses`, `stores`, `categories`, `products`, `productVariants`
- `carts`, `wishlists`, `orders`, `subOrders`, `payments`, `shipments`
- `reviews`, `coupons`, `couponRedemptions`, `couponUsages`, `commissions`, `refunds`

Key unique and compound indexes enforce unique store slugs/sellers, category/product slugs, variant SKUs, cart/wishlist per user, order numbers, unique payment `transactionId` / shipment `trackingNumber`, one review per `(userId, productId)`, coupon codes, unique `(couponId, customerId, orderId)` redemptions, atomic `(couponId, customerId)` usage counters, unique `subOrderId` commissions, and query/dashboard indexes.

---

## API Endpoints

### Health & User
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | API health check |
| `GET` | `/api/users/profile` | Authenticated | Get logged-in user profile |
| `PATCH` | `/api/users/profile` | Authenticated | Update name, image, or phone |

### Catalog & Public Storefront
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/categories` | Public | List active categories |
| `GET` | `/api/products` | Public | Search/filter active products from approved stores & active categories |
| `GET` | `/api/products/:id` | Public | Get active product details, variants, category, and store |
| `GET` | `/api/reviews/product/:productId` | Public | Get approved reviews for a product (paginated) |
| `GET` | `/api/reviews/product/:productId/summary` | Public | Get product rating average, total, and breakdown |

### Customer Shopping & Orders
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/addresses` | Customer | List customer addresses |
| `POST` | `/api/addresses` | Customer | Create address |
| `PATCH` | `/api/addresses/:id` | Customer | Update address / default status |
| `DELETE` | `/api/addresses/:id` | Customer | Delete address (auto-promotes replacement default) |
| `GET` | `/api/cart` | Customer | Get customer cart items & totals |
| `POST` | `/api/cart` | Customer | Add variant to cart |
| `PATCH` | `/api/cart/:itemId` | Customer | Update cart item quantity |
| `DELETE` | `/api/cart/:itemId` | Customer | Remove cart item |
| `GET` | `/api/wishlist` | Customer | Get wishlist items with active price range |
| `POST` | `/api/wishlist` | Customer | Add product to wishlist |
| `DELETE` | `/api/wishlist/:productId` | Customer | Remove product from wishlist |
| `POST` | `/api/coupons/apply` | Customer | Preview/validate coupon against current cart |
| `POST` | `/api/orders/checkout` | Customer | Create transactional multi-seller order from cart |
| `GET` | `/api/orders` | Customer | List customer orders (paginated) |
| `GET` | `/api/orders/:id` | Customer | Get order details with seller suborders & store info |
| `PATCH` | `/api/orders/:id/cancel` | Customer | Cancel pending/confirmed order & restore variant stock |
| `POST` | `/api/reviews` | Customer | Submit review for a delivered purchased product |

### Payments, Shipments, Refunds & Customer Dashboard
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/payments/initiate` | Customer | Create SSLCOMMERZ payment session |
| `GET` | `/api/payments` | Customer | List customer payment history |
| `GET` | `/api/payments/:id` | Customer | Get payment status |
| `POST` | `/api/payments/success` | Public Callback | SSLCOMMERZ success redirect & transaction validation |
| `POST` | `/api/payments/fail` | Public Callback | SSLCOMMERZ failure callback |
| `POST` | `/api/payments/cancel` | Public Callback | SSLCOMMERZ cancel callback |
| `POST` | `/api/payments/ipn` | Public Callback | SSLCOMMERZ Instant Payment Notification verification |
| `GET` | `/api/shipments/my-shipments` | Customer | List shipments for customer orders |
| `GET` | `/api/shipments/:id` | Customer | Get shipment details |
| `POST` | `/api/refunds` | Customer | Request full or partial refund for a paid order |
| `GET` | `/api/refunds` | Customer | List customer refund requests |
| `GET` | `/api/refunds/:id` | Customer | Get refund request details |
| `GET` | `/api/customer/dashboard` | Customer | Customer dashboard statistics (`/` and `/stats`) |

### Seller Management
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/stores` | Seller | Create seller store (starts as `pending`) |
| `GET` | `/api/stores/my-store` | Seller | Get logged-in seller store |
| `PATCH` | `/api/stores/my-store` | Seller | Update seller store profile |
| `POST` | `/api/products` | Approved Seller | Create product (`draft`) |
| `GET` | `/api/products/my-products` | Approved Seller | List seller's non-deleted products |
| `PATCH` | `/api/products/:id` | Approved Seller | Update product |
| `DELETE` | `/api/products/:id` | Approved Seller | Soft-delete product (`status: "deleted"`) |
| `PATCH` | `/api/products/:id/submit` | Approved Seller | Submit draft/rejected product for admin review |
| `POST` | `/api/products/variants` | Approved Seller | Create product variant (`sku`, price, stock) |
| `PATCH` | `/api/products/variants/:id` | Approved Seller | Update product variant |
| `GET` | `/api/seller/orders` | Seller | List seller suborders (paginated) |
| `GET` | `/api/seller/orders/:id` | Seller | Get seller suborder details |
| `PATCH` | `/api/seller/orders/:id/status` | Seller | Advance suborder status (`confirmed`, `processing`, `shipped`) |
| `POST` | `/api/shipments` | Seller | Create shipment for a processing/shipped suborder |
| `PATCH` | `/api/shipments/:id/status` | Seller | Advance shipment (`shipped` -> `in_transit` -> `out_for_delivery` -> `delivered`, creates commission on delivery) |
| `GET` | `/api/seller/commissions` | Seller | List seller commissions & earnings summary |
| `GET` | `/api/seller/dashboard` | Seller | Seller dashboard statistics (`/` and `/stats`) |

### Admin Management
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/admin/stores` | Admin | List stores (optional `status` filter) |
| `PATCH` | `/api/admin/stores/:id/approve` | Admin | Approve pending store & update seller status |
| `PATCH` | `/api/admin/stores/:id/reject` | Admin | Reject pending store with reason |
| `GET` | `/api/admin/products` | Admin | List products pending review |
| `PATCH` | `/api/admin/products/:id/approve` | Admin | Approve pending product |
| `PATCH` | `/api/admin/products/:id/reject` | Admin | Reject pending product with reason |
| `POST` | `/api/categories` | Admin | Create category |
| `PATCH` | `/api/categories/:id` | Admin | Update category (prevents circular parents) |
| `DELETE` | `/api/categories/:id` | Admin | Deactivate category |
| `POST` | `/api/admin/coupons` | Admin | Create coupon |
| `GET` | `/api/admin/coupons` | Admin | List coupons (paginated) |
| `PATCH` | `/api/admin/coupons/:id` | Admin | Update coupon |
| `DELETE` | `/api/admin/coupons/:id` | Admin | Delete coupon |
| `GET` | `/api/admin/reviews` | Admin | List reviews (optional `status` filter) |
| `PATCH` | `/api/admin/reviews/:id/status` | Admin | Approve/reject review (recalculates product rating on approval) |
| `GET` | `/api/admin/shipments` | Admin | List all shipments (paginated, optional `status` filter) |
| `GET` | `/api/admin/shipments/:id` | Admin | Get shipment with linked suborder & parent order |
| `GET` | `/api/admin/commissions` | Admin | List platform commissions with summary |
| `GET` | `/api/admin/commissions/:id` | Admin | Get commission details |
| `PATCH` | `/api/admin/commissions/:id/status` | Admin | Advance commission status (`approved`, `paid`, `cancelled`) |
| `GET` | `/api/admin/refunds` | Admin | List refund requests (filtered & paginated) |
| `GET` | `/api/admin/refunds/:id` | Admin | Get refund with linked order & payment details |
| `PATCH` | `/api/admin/refunds/:id/status` | Admin | Review refund (`approved`, `rejected`, `completed`, `failed`) |
| `POST` | `/api/admin/refunds/:id/process` | Admin | Initiate/retry SSLCOMMERZ refund request |
| `POST` | `/api/admin/refunds/:id/verify` | Admin | Verify refund status with SSLCOMMERZ & finalize balances |
| `GET` | `/api/admin/dashboard` | Admin | Platform-wide admin dashboard statistics (`/` and `/stats`) |

---

## Response & Error Format

Successful responses return JSON in the shape:

```json
{
  "success": true,
  "message": "...",
  "data": {}
}
```

Errors are normalized by `middlewares/error.middleware.ts`:
- `400` — Validation errors (`Validation failed`), malformed JSON (`Invalid JSON payload`), invalid ObjectId/BSON format (`Invalid identifier format`), or domain `AppError`
- `401` — Unauthenticated (`Authentication required`)
- `403` — Unauthorized role or unapproved seller store
- `404` — Resource or route not found
- `409` — Duplicate key conflict (`11000` -> `409`) or concurrent state conflict
- `502` — External SSLCOMMERZ gateway failure or invalid gateway response

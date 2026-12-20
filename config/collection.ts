
import { getDB } from "./db.js";
import type { Address } from "../types/address.types.js";
import type { Cart } from "../types/cart.types.js";
import type { Category } from "../types/category.types.js";
import type { Commission } from "../types/commission.types.js";
import type { Coupon } from "../types/coupon.types.js";
import type { CouponRedemption } from "../types/coupon-redemption.type.js";
import type { CouponUsage } from "../types/coupon-usage.types.js";
import type { Order, SubOrder } from "../types/order.types.js";
import type { Payment } from "../types/payment.types.js";
import type { Product, ProductVariant } from "../types/product.types.js";
import type { Refund } from "../types/refund.types.js";
import type { Review } from "../types/review.types.js";
import type { Shipment } from "../types/shipment.types.js";
import type { Store } from "../types/store.types.js";
import type { WebhookEvent } from "../types/webhook-event.types.js";
import type { Wishlist } from "../types/wishlist.types.js";

export const collections = {
  get users() {
    return getDB().collection("user");
  },

  get addresses() {
    return getDB().collection<Address>("addresses");
  },

  get stores() {
    return getDB().collection<Store>("stores");
  },

  get categories() {
    return getDB().collection<Category>("categories");
  },

  get products() {
    return getDB().collection<Product>("products");
  },

  get productVariants() {
    return getDB().collection<ProductVariant>("productVariants");
  },

  get carts() {
    return getDB().collection<Cart>("carts");
  },

  get wishlists() {
    return getDB().collection<Wishlist>("wishlists");
  },

  get orders() {
    return getDB().collection<Order>("orders");
  },

  get subOrders() {
    return getDB().collection<SubOrder>("subOrders");
  },

  get payments() {
    return getDB().collection<Payment>("payments");
  },

  get shipments() {
    return getDB().collection<Shipment>("shipments");
  },

  get reviews() {
    return getDB().collection<Review>("reviews");
  },

  get coupons() {
    return getDB().collection<Coupon>("coupons");
  },

  get couponRedemptions() {
    return getDB().collection<CouponRedemption>("couponRedemptions");
  },

  get couponUsages() {
    return getDB().collection<CouponUsage>("couponUsages");
  },

  get commissions() {
    return getDB().collection<Commission>("commissions");
  },

  get refunds() {
    return getDB().collection<Refund>("refunds");
  },

  get webhookEvents() {
    return getDB().collection<WebhookEvent>("webhookEvents");
  },
};

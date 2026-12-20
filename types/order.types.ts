
import { ObjectId } from "mongodb";

export type PaymentMethod = "cod" | "online";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled";

export interface OrderItem {
  productId: ObjectId;
  variantId: ObjectId;
  productName: string;
  variantAttributes: Record<string, string>;
  sku: string;
  image: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface Order {
  _id: ObjectId;
  orderNumber: string;
  customerId: string;
  address: Record<string, unknown>;
  paymentMethod: PaymentMethod;
  paymentStatus:
    | "pending"
    | "paid"
    | "failed"
    | "partially_refunded"
    | "refunded";
  orderStatus: OrderStatus;
  subtotal: number;
  shippingFee: number;
  discount: number;
  couponCode?: string;
  totalAmount: number;
  paymentId?: ObjectId;
  stripeCustomerId?: string | null;
  stripeSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubOrder {
  _id: ObjectId;
  orderId: ObjectId;
  sellerId: string;
  storeId: ObjectId;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  discount: number;
  couponCode?: string;
  totalAmount: number;
  status: OrderStatus;
  createdAt: Date;
  updatedAt: Date;
}

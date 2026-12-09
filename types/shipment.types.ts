
import { ObjectId } from "mongodb";

export type ShipmentStatus =
  | "pending"
  | "processing"
  | "shipped"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "failed"
  | "returned";

export interface Shipment {
  _id: ObjectId;
  orderId: ObjectId;
  subOrderId: ObjectId;

  customerId: string;
  sellerId: string;

  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;

  status: ShipmentStatus;

  shippingAddress: Record<string, unknown>;

  shippedAt: Date | null;
  deliveredAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

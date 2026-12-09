import { ObjectId } from "mongodb";

export type StoreStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";

export interface Store {
  _id?: ObjectId;
  sellerId: string;
  name: string;
  slug: string;
  description: string;
  logo?: string | null;
  banner?: string | null;
  email: string;
  phone: string;
  address: string;
  status: StoreStatus;
  rejectionReason?: string | null;
  approvedBy?: string | null;
  approvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

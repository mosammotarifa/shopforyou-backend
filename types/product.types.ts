import { ObjectId } from "mongodb";

export type ProductStatus =
  | "draft"
  | "pending_review"
  | "active"
  | "rejected"
  | "deleted";

export interface ProductRatingSummary {
  averageRating: number;
  totalReviews: number;
}

export interface Product {
  _id?: ObjectId;
  sellerId: string;
  storeId: ObjectId;
  categoryId: ObjectId;
  name: string;
  slug: string;
  description: string;
  images: string[];
  brand?: string;
  status: ProductStatus;
  rejectionReason?: string | null;
  approvedBy?: ObjectId | string | null;
  approvedAt?: Date | null;
  rejectedBy?: ObjectId | string | null;
  rejectedAt?: Date | null;
  averageRating: number;
  reviewCount: number;
  ratingSummary?: ProductRatingSummary;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductVariant {
  _id?: ObjectId;
  productId: ObjectId;
  sku: string;
  attributes: Record<string, string>;
  price: number;
  discountPrice?: number | null;
  stock: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

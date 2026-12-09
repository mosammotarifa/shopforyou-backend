
import { ObjectId } from "mongodb";

export interface WishlistItem {
  productId: ObjectId;
  addedAt: Date;
}

export interface Wishlist {
  _id: ObjectId;
  userId: string;
  items: WishlistItem[];
  createdAt: Date;
  updatedAt: Date;
}

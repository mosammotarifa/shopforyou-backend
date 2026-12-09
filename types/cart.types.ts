
import { ObjectId } from "mongodb";

export interface CartItem {
  _id: ObjectId;
  productId: ObjectId;
  variantId: ObjectId;
  quantity: number;
  addedAt: Date;
}

export interface Cart {
  _id?: ObjectId;
  userId: string;
  items: CartItem[];
  createdAt: Date;
  updatedAt: Date;
}

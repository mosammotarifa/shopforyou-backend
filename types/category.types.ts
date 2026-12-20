import { ObjectId } from "mongodb";

export interface Category {
  _id?: ObjectId;
  name: string;
  slug: string;
  description: string;
  image: string;
  parentId?: ObjectId | null;
  isActive: boolean;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

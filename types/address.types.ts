
import { ObjectId } from "mongodb";

export interface Address {
  _id: ObjectId;
  userId: string;
  fullName: string;
  phone: string;
  division: string;
  district: string;
  area: string;
  streetAddress: string;
  postalCode?: string;
  label: "home" | "office" | "other";
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

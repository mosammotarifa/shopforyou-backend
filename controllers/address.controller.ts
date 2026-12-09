import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";

import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";
import type { Address } from "../types/address.types.js";

// Create address
export const createAddress = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const now = new Date();
    const {
      fullName,
      phone,
      division,
      district,
      area,
      streetAddress,
      postalCode,
      label,
      isDefault,
    } = req.body as {
      fullName: string;
      phone: string;
      division: string;
      district: string;
      area: string;
      streetAddress: string;
      postalCode?: string;
      label: Address["label"];
      isDefault?: boolean;
    };

    const address: Address = {
      _id: new ObjectId(),
      userId,
      fullName: fullName.trim(),
      phone: phone.trim(),
      division: division.trim(),
      district: district.trim(),
      area: area.trim(),
      streetAddress: streetAddress.trim(),
      ...(postalCode !== undefined && { postalCode: postalCode.trim() }),
      label,
      isDefault: Boolean(isDefault),
      createdAt: now,
      updatedAt: now,
    };

    if (address.isDefault) {
      await collections.addresses.updateMany(
        { userId },
        { $set: { isDefault: false, updatedAt: now } }
      );
    }

    const existingCount = await collections.addresses.countDocuments({
      userId,
    });

    if (existingCount === 0) {
      address.isDefault = true;
    }

    await collections.addresses.insertOne(address);

    res.status(201).json({
      success: true,
      message: "Address created successfully",
      data: address,
    });
  } catch (error) {
    next(error);
  }
};

// Get all addresses
export const getMyAddresses = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;

    const addresses = await collections.addresses
      .find({ userId })
      .sort({ isDefault: -1, createdAt: -1 })
      .toArray();

    res.status(200).json({
      success: true,
      data: addresses,
    });
  } catch (error) {
    next(error);
  }
};

// Update address
export const updateAddress = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const addressId = parseObjectId(req.params.id, "address ID");

    const address = await collections.addresses.findOne({
      _id: addressId,
      userId,
    });

    if (!address) {
      throw new AppError("Address not found", 404);
    }

    const {
      fullName,
      phone,
      division,
      district,
      area,
      streetAddress,
      postalCode,
      label,
      isDefault,
    } = req.body as Partial<Address>;

    const now = new Date();
    const updates: Partial<Address> = { updatedAt: now };

    if (fullName !== undefined) updates.fullName = fullName.trim();
    if (phone !== undefined) updates.phone = phone.trim();
    if (division !== undefined) updates.division = division.trim();
    if (district !== undefined) updates.district = district.trim();
    if (area !== undefined) updates.area = area.trim();
    if (streetAddress !== undefined) updates.streetAddress = streetAddress.trim();
    if (postalCode !== undefined) updates.postalCode = postalCode.trim();
    if (label !== undefined) updates.label = label;
    if (isDefault !== undefined) updates.isDefault = isDefault;

    if (updates.isDefault === true) {
      await collections.addresses.updateMany(
        { userId },
        { $set: { isDefault: false, updatedAt: now } }
      );
    }

    await collections.addresses.updateOne(
      { _id: addressId, userId },
      { $set: updates }
    );

    if (updates.isDefault === false && address.isDefault) {
      const replacementDefault = await collections.addresses.findOne(
        { userId, _id: { $ne: addressId } },
        { sort: { createdAt: -1 } }
      );

      if (replacementDefault) {
        await collections.addresses.updateOne(
          { _id: replacementDefault._id, userId },
          { $set: { isDefault: true, updatedAt: now } }
        );
      } else {
        await collections.addresses.updateOne(
          { _id: addressId, userId },
          { $set: { isDefault: true, updatedAt: now } }
        );
      }
    }

    res.status(200).json({
      success: true,
      message: "Address updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

// Delete address
export const deleteAddress = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const addressId = parseObjectId(req.params.id, "address ID");

    const address = await collections.addresses.findOne({
      _id: addressId,
      userId,
    });

    if (!address) {
      throw new AppError("Address not found", 404);
    }

    await collections.addresses.deleteOne({
      _id: address._id,
      userId,
    });

    if (address.isDefault) {
      const nextAddress = await collections.addresses.findOne(
        { userId },
        { sort: { createdAt: -1 } }
      );

      if (nextAddress) {
        await collections.addresses.updateOne(
          { _id: nextAddress._id, userId },
          { $set: { isDefault: true, updatedAt: new Date() } }
        );
      }
    }

    res.status(200).json({
      success: true,
      message: "Address deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

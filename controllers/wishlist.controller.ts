
import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";

import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";
import type { Wishlist, WishlistItem } from "../types/wishlist.types.js";

// Add product to wishlist
export const addToWishlist = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const { productId } = req.body;

    const productObjectId = parseObjectId(productId, "product ID");

    const product = await collections.products.findOne({
      _id: productObjectId,
      status: "active",
    });

    if (!product) {
      throw new AppError("Product not found", 404);
    }

    const store = await collections.stores.findOne({
      _id: product.storeId,
      status: "approved",
    });

    if (!store) {
      throw new AppError("Product store is unavailable", 404);
    }

    const wishlist = await collections.wishlists.findOne({
      userId,
    }) as Wishlist | null;

    const existingItem = wishlist?.items.find((item) =>
      item.productId.equals(productObjectId)
    );

    if (existingItem) {
      throw new AppError("Product already exists in wishlist", 409);
    }

    const newItem: WishlistItem = {
      productId: productObjectId,
      addedAt: new Date(),
    };

    if (!wishlist) {
      const now = new Date();

      await collections.wishlists.insertOne({
        _id: new ObjectId(),
        userId,
        items: [newItem],
        createdAt: now,
        updatedAt: now,
      });
    } else {
      await collections.wishlists.updateOne(
        { _id: wishlist._id },
        {
          $push: { items: newItem },
          $set: { updatedAt: new Date() },
        }
      );
    }

    res.status(201).json({
      success: true,
      message: "Product added to wishlist",
    });
  } catch (error) {
    next(error);
  }
};

// Get wishlist
export const getWishlist = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;

    const wishlist = await collections.wishlists.findOne({
      userId,
    }) as Wishlist | null;

    if (!wishlist) {
      res.status(200).json({
        success: true,
        data: { items: [], totalItems: 0 },
      });
      return;
    }

    const items = await Promise.all(
      wishlist.items.map(async (item) => {
        const product = await collections.products.findOne({
          _id: item.productId,
          status: "active",
        });

        if (!product) {
          return null;
        }

        const store = await collections.stores.findOne({
          _id: product.storeId,
          status: "approved",
        });

        if (!store) {
          return null;
        }

        const variants = await collections.productVariants
          .find({
            productId: item.productId,
            isActive: true,
          })
          .toArray();

        const prices: number[] = variants.map(
          (variant) => (variant.discountPrice ?? variant.price) as number
        );

        return {
          product,
          addedAt: item.addedAt,
          priceRange: {
            min: prices.length ? Math.min(...prices) : null,
            max: prices.length ? Math.max(...prices) : null,
          },
        };
      })
    );

    const validItems = items.filter((item) => item !== null);

    res.status(200).json({
      success: true,
      data: {
        items: validItems,
        totalItems: validItems.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Remove product from wishlist
export const removeFromWishlist = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const productObjectId = parseObjectId(req.params.productId, "product ID");

    const result = await collections.wishlists.updateOne(
      {
        userId,
        "items.productId": productObjectId,
      },
      {
        $pull: {
          items: {
            productId: productObjectId,
          },
        },
        $set: {
          updatedAt: new Date(),
        },
      }
    );

    if (result.modifiedCount === 0) {
      throw new AppError("Wishlist item not found", 404);
    }

    res.status(200).json({
      success: true,
      message: "Product removed from wishlist",
    });
  } catch (error) {
    next(error);
  }
};

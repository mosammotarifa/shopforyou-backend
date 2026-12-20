
import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";
import type { Cart, CartItem } from "../types/cart.types.js";

export const addToCart = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const { variantId, quantity } = req.body;

    const variantObjectId = parseObjectId(variantId, "variant ID");

    const variant = await collections.productVariants.findOne({
      _id: variantObjectId,
      isActive: true,
    });

    if (!variant) {
      throw new AppError("Product variant not found", 404);
    }

    if (variant.stock < quantity) {
      throw new AppError("Insufficient stock", 400);
    }

    const product = await collections.products.findOne({
      _id: variant.productId,
      status: "active",
    });

    if (!product) {
      throw new AppError("Product is unavailable", 404);
    }

    const [store, category] = await Promise.all([
      collections.stores.findOne({
        _id: product.storeId,
        status: "approved",
      }),
      collections.categories.findOne({
        _id: product.categoryId,
        isActive: true,
      }),
    ]);

    if (!store || !category) {
      throw new AppError("Seller store or category is unavailable", 404);
    }

    if (!product._id) {
      throw new AppError("Product is unavailable", 404);
    }

    const now = new Date();

    const cart = await collections.carts.findOne({
      userId,
    }) as Cart | null;

    if (!cart) {
      const newItem: CartItem = {
        _id: new ObjectId(),
        variantId: variantObjectId,
        productId: product._id,
        quantity,
        addedAt: now,
      };

      await collections.carts.insertOne({
        _id: new ObjectId(),
        userId,
        items: [newItem],
        createdAt: now,
        updatedAt: now,
      });

      res.status(201).json({
        success: true,
        message: "Product added to cart",
      });
      return;
    }

    const existingItem = cart.items.find((item) =>
      item.variantId.equals(variantObjectId)
    );

    if (existingItem) {
      const updatedQuantity = existingItem.quantity + quantity;

      if (updatedQuantity > variant.stock) {
        throw new AppError("Insufficient stock", 400);
      }

      await collections.carts.updateOne(
        {
          _id: cart._id,
          "items._id": existingItem._id,
        },
        {
          $set: {
            "items.$.quantity": updatedQuantity,
            updatedAt: now,
          },
        }
      );
    } else {
      const newItem: CartItem = {
        _id: new ObjectId(),
        variantId: variantObjectId,
        productId: product._id,
        quantity,
        addedAt: now,
      };

      await collections.carts.updateOne(
        { _id: cart._id },
        {
          $push: { items: newItem },
          $set: { updatedAt: now },
        }
      );
    }

    res.status(200).json({
      success: true,
      message: "Product added to cart",
    });
  } catch (error) {
    next(error);
  }
};

export const getCart = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;

    const cart = (await collections.carts.findOne({ userId })) as Cart | null;

    if (!cart) {
      res.status(200).json({
        success: true,
        data: { items: [], totalItems: 0, totalAmount: 0 },
      });
      return;
    }

    const items = await Promise.all(
      cart.items.map(async (item: CartItem) => {
        const [product, variant] = await Promise.all([
          collections.products.findOne({
            _id: item.productId,
            status: "active",
          }),
          collections.productVariants.findOne({
            _id: item.variantId,
            isActive: true,
          }),
        ]);

        if (!product || !variant || variant.stock < item.quantity) {
          return null;
        }

        const [store, category] = await Promise.all([
          collections.stores.findOne({
            _id: product.storeId,
            status: "approved",
          }),
          collections.categories.findOne({
            _id: product.categoryId,
            isActive: true,
          }),
        ]);

        if (!store || !category) {
          return null;
        }

        const unitPrice: number = variant.discountPrice ?? variant.price;

        return {
          _id: item._id,
          quantity: item.quantity,
          product: {
            _id: product._id,
            name: product.name,
            images: product.images,
          },
          variant: {
            _id: variant._id,
            sku: variant.sku,
            attributes: variant.attributes,
            price: variant.price,
            discountPrice: variant.discountPrice,
            unitPrice,
            stock: variant.stock,
          },
          subtotal: unitPrice * item.quantity,
        };
      })
    );

    const validItems = items.filter(
      (item): item is NonNullable<typeof item> => item !== null
    );

    const totalItems = validItems.reduce(
      (total, item) => total + item.quantity,
      0
    );

    const totalAmount = validItems.reduce(
      (total, item) => total + item.subtotal,
      0
    );

    res.status(200).json({
      success: true,
      data: {
        items: validItems,
        totalItems,
        totalAmount,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateCartItem = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const itemObjectId = parseObjectId(req.params.itemId, "cart item ID");
    const { quantity } = req.body as { quantity: number };

    const cart = (await collections.carts.findOne({ userId })) as Cart | null;

    if (!cart) {
      throw new AppError("Cart not found", 404);
    }

    const item = cart.items.find((cartItem) =>
      cartItem._id.equals(itemObjectId)
    );

    if (!item) {
      throw new AppError("Cart item not found", 404);
    }

    const variant = await collections.productVariants.findOne({
      _id: item.variantId,
      isActive: true,
    });

    if (!variant || variant.stock < quantity) {
      throw new AppError("Requested quantity is unavailable", 400);
    }

    const product = await collections.products.findOne({
      _id: variant.productId,
      status: "active",
    });

    if (!product) {
      throw new AppError("Product is unavailable", 404);
    }

    const [store, category] = await Promise.all([
      collections.stores.findOne({
        _id: product.storeId,
        status: "approved",
      }),
      collections.categories.findOne({
        _id: product.categoryId,
        isActive: true,
      }),
    ]);

    if (!store || !category) {
      throw new AppError("Seller store or category is unavailable", 404);
    }

    await collections.carts.updateOne(
      {
        _id: cart._id,
        "items._id": item._id,
      },
      {
        $set: {
          "items.$.quantity": quantity,
          updatedAt: new Date(),
        },
      }
    );

    res.status(200).json({
      success: true,
      message: "Cart quantity updated",
    });
  } catch (error) {
    next(error);
  }
};

export const removeCartItem = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;
    const itemObjectId = parseObjectId(req.params.itemId, "cart item ID");

    const result = await collections.carts.updateOne(
      {
        userId,
        "items._id": itemObjectId,
      },
      {
        $pull: {
          items: { _id: itemObjectId },
        },
        $set: {
          updatedAt: new Date(),
        },
      }
    );

    if (result.modifiedCount === 0) {
      throw new AppError("Cart item not found", 404);
    }

    res.status(200).json({
      success: true,
      message: "Item removed from cart",
    });
  } catch (error) {
    next(error);
  }
};

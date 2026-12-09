import type { Request, Response, NextFunction } from "express";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { validateCoupon } from "../services/coupon.service.js";

export const applyCoupon = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const { code } = req.body as { code: string };

    // Get authenticated customer's cart
    const cart = await collections.carts.findOne({
      userId: customerId,
    });

    if (!cart || cart.items.length === 0) {
      throw new AppError("Your cart is empty", 400);
    }

    let subtotal = 0;

    // Calculate subtotal using current database prices
    for (const item of cart.items) {
      const [product, variant] = await Promise.all([
        collections.products.findOne({
          _id: item.productId,
          status: "active",
        }),

        collections.productVariants.findOne({
          _id: item.variantId,
          productId: item.productId,
          isActive: true,
          stock: { $gte: item.quantity },
        }),
      ]);

      if (!product || !variant) {
        throw new AppError(
          "A cart product is unavailable or out of stock",
          400
        );
      }

      const store = await collections.stores.findOne({
        _id: product.storeId,
        status: "approved",
      });

      if (!store) {
        throw new AppError("A product's store is unavailable", 400);
      }

      const unitPrice = variant.discountPrice ?? variant.price;

      subtotal += unitPrice * item.quantity;
    }

    // Validate coupon using server-calculated subtotal
    const result = await validateCoupon({
      code,
      customerId,
      subtotal,
    });

    res.status(200).json({
      success: true,
      message: "Coupon applied successfully",
      data: {
        ...result,
        subtotal,
      },
    });
  } catch (error) {
    next(error);
  }
};

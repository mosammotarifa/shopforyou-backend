import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";
import { parseObjectId } from "../utils/object-id.js";

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildProductSlug = (name: string): string => {
  const baseSlug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  if (!baseSlug) {
    throw new AppError("Invalid product name", 400);
  }

  return `${baseSlug}-${new ObjectId().toHexString().slice(-6)}`;
};

export const createProduct = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { user, store } = req as AuthenticatedRequest;

    if (!store?._id) {
      throw new AppError("Approved store not found", 403);
    }

    const { name, description, categoryId, images, brand } = req.body as {
      name: string;
      description: string;
      categoryId: string;
      images: string[];
      brand?: string;
    };

    const categoryObjectId = parseObjectId(categoryId, "category ID");

    const category = await collections.categories.findOne({
      _id: categoryObjectId,
      isActive: true,
    });

    if (!category) {
      throw new AppError("Active category not found", 404);
    }

    const now = new Date();
    const productData = {
      sellerId: user.id,
      storeId: store._id,
      categoryId: categoryObjectId,
      name: name.trim(),
      slug: buildProductSlug(name),
      description: description.trim(),
      images,
      brand: brand?.trim() ?? "",
      status: "draft" as const,
      averageRating: 0,
      reviewCount: 0,
      ratingSummary: {
        averageRating: 0,
        totalReviews: 0,
      },
      createdAt: now,
      updatedAt: now,
    };

    const result = await collections.products.insertOne(productData);

    sendResponse(res, 201, {
      success: true,
      message: "Product created successfully",
      data: {
        _id: result.insertedId,
        ...productData,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const createProductVariant = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;
    const { productId, sku, attributes, price, discountPrice, stock } =
      req.body as {
        productId: string;
        sku: string;
        attributes: Record<string, string>;
        price: number;
        discountPrice?: number;
        stock: number;
      };

    const productObjectId = parseObjectId(productId, "product ID");

    const product = await collections.products.findOne({
      _id: productObjectId,
      sellerId: user.id,
      status: { $ne: "deleted" },
    });

    if (!product) {
      throw new AppError("Product not found or access denied", 404);
    }

    const normalizedSku = sku.trim();

    const existingVariant = await collections.productVariants.findOne({
      sku: normalizedSku,
    });

    if (existingVariant) {
      throw new AppError("SKU already exists", 409);
    }

    const variantData = {
      productId: productObjectId,
      sku: normalizedSku,
      attributes,
      price,
      discountPrice: discountPrice ?? null,
      stock,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await collections.productVariants.insertOne(variantData);

    sendResponse(res, 201, {
      success: true,
      message: "Product variant created successfully",
      data: {
        _id: result.insertedId,
        ...variantData,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateProductVariant = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;
    const variantId = parseObjectId(req.params.id, "variant ID");
    const { attributes, price, discountPrice, stock, isActive } = req.body as {
      attributes?: Record<string, string>;
      price?: number;
      discountPrice?: number | null;
      stock?: number;
      isActive?: boolean;
    };

    const variant = await collections.productVariants.findOne({
      _id: variantId,
    });

    if (!variant) {
      throw new AppError("Product variant not found", 404);
    }

    const product = await collections.products.findOne({
      _id: variant.productId,
      sellerId: user.id,
      status: { $ne: "deleted" },
    });

    if (!product) {
      throw new AppError("Access denied", 403);
    }

    const effectivePrice = price ?? variant.price;
    const effectiveDiscount =
      discountPrice !== undefined ? discountPrice : variant.discountPrice;

    if (
      effectiveDiscount !== null &&
      effectiveDiscount !== undefined &&
      effectiveDiscount >= effectivePrice
    ) {
      throw new AppError(
        "Discount price must be lower than regular price",
        400
      );
    }

    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (attributes !== undefined) updates.attributes = attributes;
    if (price !== undefined) updates.price = price;
    if (discountPrice !== undefined) updates.discountPrice = discountPrice;
    if (stock !== undefined) updates.stock = stock;
    if (isActive !== undefined) updates.isActive = isActive;

    await collections.productVariants.updateOne(
      { _id: variantId },
      { $set: updates }
    );

    const updatedVariant = await collections.productVariants.findOne({
      _id: variantId,
    });

    sendResponse(res, 200, {
      success: true,
      message: "Product variant updated successfully",
      data: updatedVariant,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyProducts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;

    const products = await collections.products
      .find({ sellerId: user.id, status: { $ne: "deleted" } })
      .sort({ createdAt: -1 })
      .toArray();

    sendResponse(res, 200, {
      success: true,
      message: "Your products retrieved successfully",
      data: products,
    });
  } catch (error) {
    next(error);
  }
};

export const updateProduct = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;
    const productId = parseObjectId(req.params.id, "product ID");
    const { name, description, categoryId, images, brand } = req.body as {
      name?: string;
      description?: string;
      categoryId?: string;
      images?: string[];
      brand?: string;
    };

    const product = await collections.products.findOne({
      _id: productId,
      sellerId: user.id,
      status: { $ne: "deleted" },
    });

    if (!product) {
      throw new AppError("Product not found or access denied", 404);
    }

    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (categoryId !== undefined) {
      const categoryObjectId = parseObjectId(categoryId, "category ID");
      const category = await collections.categories.findOne({
        _id: categoryObjectId,
        isActive: true,
      });

      if (!category) {
        throw new AppError("Active category not found", 404);
      }

      updates.categoryId = categoryObjectId;
    }

    if (name !== undefined) {
      updates.name = name.trim();
      updates.slug = buildProductSlug(name);
    }

    if (description !== undefined) updates.description = description.trim();
    if (images !== undefined) updates.images = images;
    if (brand !== undefined) updates.brand = brand.trim();

    await collections.products.updateOne(
      { _id: productId, sellerId: user.id },
      { $set: updates }
    );

    const updatedProduct = await collections.products.findOne({
      _id: productId,
    });

    sendResponse(res, 200, {
      success: true,
      message: "Product updated successfully",
      data: updatedProduct,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteProduct = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;
    const productId = parseObjectId(req.params.id, "product ID");

    const result = await collections.products.updateOne(
      {
        _id: productId,
        sellerId: user.id,
        status: { $ne: "deleted" },
      },
      {
        $set: {
          status: "deleted",
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      throw new AppError("Product not found or access denied", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Product deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};


export const getAllProducts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const skip = (page - 1) * limit;

    const { search, categoryId, brand, minPrice, maxPrice, sort } = req.query;

    const match: Record<string, unknown> = {
      status: "active",
    };

    if (typeof search === "string" && search.trim()) {
      match.name = {
        $regex: escapeRegex(search.trim()),
        $options: "i",
      };
    }

    if (typeof categoryId === "string" && categoryId.trim().length > 0) {
      if (!ObjectId.isValid(categoryId.trim())) {
        throw new AppError("Invalid category ID", 400);
      }
      match.categoryId = new ObjectId(categoryId.trim());
    }

    if (typeof brand === "string" && brand.trim()) {
      match.brand = {
        $regex: escapeRegex(brand.trim()),
        $options: "i",
      };
    }

    const priceFilter: Record<string, number> = {};

    if (typeof minPrice === "string" && minPrice.trim().length > 0) {
      const parsedMin = Number(minPrice);
      if (!Number.isFinite(parsedMin) || parsedMin < 0) {
        throw new AppError("Invalid minimum price", 400);
      }
      priceFilter.$gte = parsedMin;
    }

    if (typeof maxPrice === "string" && maxPrice.trim().length > 0) {
      const parsedMax = Number(maxPrice);
      if (!Number.isFinite(parsedMax) || parsedMax < 0) {
        throw new AppError("Invalid maximum price", 400);
      }
      priceFilter.$lte = parsedMax;
    }

    if (
      priceFilter.$gte !== undefined &&
      priceFilter.$lte !== undefined &&
      priceFilter.$gte > priceFilter.$lte
    ) {
      throw new AppError("Minimum price cannot exceed maximum price", 400);
    }

    if (
      typeof sort === "string" &&
      sort.length > 0 &&
      !["newest", "price-low", "price-high"].includes(sort)
    ) {
      throw new AppError("Invalid sort option", 400);
    }

    const sortOption =
      sort === "price-low"
        ? { sortPrice: 1 as const, createdAt: -1 as const }
        : sort === "price-high"
          ? { sortPrice: -1 as const, createdAt: -1 as const }
          : { createdAt: -1 as const };

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: "stores",
          localField: "storeId",
          foreignField: "_id",
          as: "storeDoc",
        },
      },
      {
        $lookup: {
          from: "categories",
          localField: "categoryId",
          foreignField: "_id",
          as: "categoryDoc",
        },
      },
      {
        $match: {
          "storeDoc.status": "approved",
          "categoryDoc.isActive": true,
        },
      },
      { $project: { storeDoc: 0, categoryDoc: 0 } },
      {
        $lookup: {
          from: "productVariants",
          let: { pid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$productId", "$$pid"] },
                    { $eq: ["$isActive", true] },
                  ],
                },
              },
            },
          ],
          as: "variants",
        },
      },
      {
        $addFields: {
          minPrice: {
            $min: {
              $map: {
                input: "$variants",
                as: "variant",
                in: {
                  $ifNull: ["$$variant.discountPrice", "$$variant.price"],
                },
              },
            },
          },
        },
      },
      {
        $addFields: {
          sortPrice: {
            $ifNull: [
              "$minPrice",
              sort === "price-high" ? -1 : Number.MAX_SAFE_INTEGER,
            ],
          },
        },
      },
      {
        $match:
          Object.keys(priceFilter).length > 0
            ? { minPrice: priceFilter }
            : {},
      },
      { $sort: sortOption },
      { $project: { sortPrice: 0 } },
      {
        $facet: {
          products: [
            { $skip: skip },
            { $limit: limit },
          ],
          totalCount: [{ $count: "total" }],
        },
      },
    ];

    const [result] = await collections.products
      .aggregate(pipeline)
      .toArray();

    const products = result?.products ?? [];
    const total = result?.totalCount[0]?.total ?? 0;

    sendResponse(res, 200, {
      success: true,
      message: "Products retrieved successfully",
      data: {
        products,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getProductDetails = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const productId = parseObjectId(req.params.id, "product ID");

    const product = await collections.products.findOne({
      _id: productId,
      status: "active",
    });

    if (!product) {
      throw new AppError("Product not found", 404);
    }

    const [variants, category, store] = await Promise.all([
      collections.productVariants
        .find({
          productId,
          isActive: true,
        })
        .toArray(),

      collections.categories.findOne({
        _id: product.categoryId,
        isActive: true,
      }),

      collections.stores.findOne({
        _id: product.storeId,
        status: "approved",
      }),
    ]);

    if (!store || !category) {
      throw new AppError("Product information is unavailable", 404);
    }

    res.status(200).json({
      success: true,
      message: "Product details retrieved successfully",
      data: {
        product,
        variants,
        category,
        store: {
          _id: store._id,
          name: store.name,
          slug: store.slug,
          logo: store.logo,
          description: store.description,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const submitProductForReview = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = (req as AuthenticatedRequest).user;
    const productId = parseObjectId(req.params.id, "product ID");

    const product = await collections.products.findOne({
      _id: productId,
      sellerId: user.id,
      status: { $ne: "deleted" },
    });

    if (!product) {
      throw new AppError("Product not found", 404);
    }

    if (product.status !== "draft" && product.status !== "rejected") {
      throw new AppError(
        "Only draft or rejected products can be submitted",
        400
      );
    }

    const variants = await collections.productVariants.countDocuments({
      productId: product._id,
      isActive: true,
    });

    if (variants === 0) {
      throw new AppError(
        "Add at least one active product variant before submitting",
        400
      );
    }

    const updateResult = await collections.products.updateOne(
      { _id: product._id, status: product.status },
      {
        $set: {
          status: "pending_review",
          rejectionReason: null,
          rejectedBy: null,
          rejectedAt: null,
          updatedAt: new Date(),
        },
      }
    );

    if (updateResult.modifiedCount !== 1) {
      throw new AppError("Product status could not be updated", 409);
    }

    res.status(200).json({
      success: true,
      message: "Product submitted for admin review",
    });
  } catch (error) {
    next(error);
  }
};

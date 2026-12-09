import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import { env } from "../config/env.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { initiateSSLCommerzPayment } from "../services/sslcommerz.service.js";
import { validateSSLCommerzTransaction } from "../services/sslcommerz-validation.service.js";
import type { Payment } from "../types/payment.types.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";

export const initiatePayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const { orderId } = req.body as { orderId: string };

    if (!ObjectId.isValid(orderId)) {
      throw new AppError("Invalid order ID", 400);
    }

    const order = await collections.orders.findOne({
      _id: new ObjectId(orderId),
      customerId,
    });

    if (!order) {
      throw new AppError("Order not found", 404);
    }

    if (
      order.paymentMethod !== "online" ||
      order.paymentStatus !== "pending" ||
      order.orderStatus === "cancelled"
    ) {
      throw new AppError("This order cannot be paid", 400);
    }

    const existingPayment = await collections.payments.findOne({
      orderId: order._id,
      customerId,
    });

    if (existingPayment?.status === "paid") {
      throw new AppError("Order is already paid", 400);
    }

    if (
      existingPayment?.status === "pending" &&
      existingPayment.transactionId
    ) {
      throw new AppError(
        "A payment session already exists for this order",
        409
      );
    }

    if (!ObjectId.isValid(customerId)) {
      throw new AppError("Customer information not found", 404);
    }

    const user = await collections.users.findOne({
      _id: new ObjectId(customerId),
    });

    if (!user || typeof user.email !== "string") {
      throw new AppError("Customer information not found", 404);
    }

    const address = order.address as {
      fullName: string;
      phone: string;
      division: string;
      district: string;
      streetAddress: string;
      postalCode?: string;
    };

    const transactionId = randomUUID();
    const now = new Date();

    const paymentData: Payment = {
      _id: existingPayment?._id ?? new ObjectId(),
      orderId: order._id,
      customerId,
      method: "online",
      status: "pending",
      amount: order.totalAmount,
      refundedAmount: 0,
      refundPendingAmount: 0,
      currency: "BDT",
      transactionId,
      bankTransactionId: null,
      gateway: "sslcommerz",
      paidAt: null,
      createdAt: existingPayment?.createdAt ?? now,
      updatedAt: now,
    };

    if (existingPayment) {
      await collections.payments.updateOne(
        { _id: existingPayment._id },
        {
          $set: {
            transactionId,
            bankTransactionId: existingPayment.bankTransactionId ?? null,
            gateway: "sslcommerz",
            status: "pending",
            amount: order.totalAmount,
            refundedAmount: existingPayment.refundedAmount ?? 0,
            refundPendingAmount: existingPayment.refundPendingAmount ?? 0,
            updatedAt: now,
          },
        }
      );
    } else {
      await collections.payments.insertOne(paymentData);
    }

    let gatewayResponse;
    try {
      gatewayResponse = await initiateSSLCommerzPayment({
        transactionId,
        amount: order.totalAmount,
        customer: {
          name: address.fullName,
          email: user.email,
          phone: address.phone,
          address: address.streetAddress,
          city: address.district,
          postcode: address.postalCode || "0000",
        },
        productName: "ShopForYou Order",
        itemCount: 1,
      });
    } catch (gatewayError) {
      await collections.payments.updateOne(
        { transactionId, status: "pending" },
        {
          $set: {
            status: "failed",
            transactionId: null,
            updatedAt: new Date(),
          },
        }
      );
      throw gatewayError;
    }

    res.status(200).json({
      success: true,
      message: "Payment session created successfully",
      data: {
        transactionId,
        paymentUrl: gatewayResponse.GatewayPageURL,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const paymentSuccess = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { val_id, tran_id } = (req.body ?? {}) as {
      val_id?: unknown;
      tran_id?: unknown;
    };

    if (typeof val_id !== "string" || typeof tran_id !== "string") {
      res.redirect(`${env.FRONTEND_URL}/payment/failed`);
      return;
    }

    const payment = await collections.payments.findOne({
      transactionId: tran_id,
      gateway: "sslcommerz",
    });

    if (!payment) {
      res.redirect(`${env.FRONTEND_URL}/payment/failed`);
      return;
    }

    if (payment.status === "paid") {
      res.redirect(`${env.FRONTEND_URL}/payment/success`);
      return;
    }

    if (payment.status !== "pending") {
      res.redirect(`${env.FRONTEND_URL}/payment/failed`);
      return;
    }

    const validation = await validateSSLCommerzTransaction(val_id);

    if (
      !["VALID", "VALIDATED"].includes(validation.status) ||
      validation.tran_id !== payment.transactionId ||
      Math.round(Number(validation.amount) * 100) !== payment.amount ||
      validation.currency !== "BDT"
    ) {
      res.redirect(`${env.FRONTEND_URL}/payment/failed`);
      return;
    }

    const session = client.startSession();

    try {
      await session.withTransaction(async () => {
        const updatedPayment = await collections.payments.updateOne(
          {
            _id: payment._id,
            status: "pending",
          },
          {
            $set: {
              status: "paid",
              transactionId: validation.tran_id,
              bankTransactionId: validation.bank_tran_id ?? null,
              gatewayResponse: validation,
              paidAt: new Date(),
              updatedAt: new Date(),
            },
          },
          { session }
        );

        if (updatedPayment.modifiedCount === 0) {
          throw new AppError("Payment has already been processed", 409);
        }

        const updatedOrder = await collections.orders.updateOne(
          {
            _id: payment.orderId,
            customerId: payment.customerId,
            paymentStatus: "pending",
            orderStatus: { $ne: "cancelled" },
          },
          {
            $set: {
              paymentStatus: "paid",
              updatedAt: new Date(),
            },
          },
          { session }
        );

        if (updatedOrder.modifiedCount !== 1) {
          throw new AppError("Order cannot be marked as paid", 400);
        }
      });
    } finally {
      await session.endSession();
    }

    res.redirect(`${env.FRONTEND_URL}/payment/success`);
  } catch (error) {
    next(error);
  }
};

export const paymentFail = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { tran_id } = (req.body ?? {}) as { tran_id?: unknown };

    if (typeof tran_id === "string" && tran_id.trim().length > 0) {
      await collections.payments.updateOne(
        {
          transactionId: tran_id,
          gateway: "sslcommerz",
          status: "pending",
        },
        {
          $set: {
            status: "failed",
            updatedAt: new Date(),
          },
        }
      );
    }

    res.redirect(`${env.FRONTEND_URL}/payment/failed`);
  } catch (error) {
    next(error);
  }
};

export const paymentCancel = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { tran_id } = (req.body ?? {}) as { tran_id?: unknown };

    if (typeof tran_id === "string" && tran_id.trim().length > 0) {
      await collections.payments.updateOne(
        {
          transactionId: tran_id,
          gateway: "sslcommerz",
          status: "pending",
        },
        {
          $set: {
            status: "failed",
            updatedAt: new Date(),
          },
        }
      );
    }

    res.redirect(`${env.FRONTEND_URL}/payment/cancelled`);
  } catch (error) {
    next(error);
  }
};

export const paymentIPN = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { val_id, tran_id } = (req.body ?? {}) as {
      val_id?: unknown;
      tran_id?: unknown;
    };

    if (typeof val_id !== "string" || typeof tran_id !== "string") {
      throw new AppError("Invalid IPN notification", 400);
    }

    const payment = await collections.payments.findOne({
      transactionId: tran_id,
      gateway: "sslcommerz",
    });

    if (!payment) {
      throw new AppError("Payment record not found", 404);
    }

    if (payment.status === "paid") {
      res.status(200).json({
        success: true,
        message: "Payment already verified",
      });
      return;
    }

    if (payment.status !== "pending") {
      throw new AppError("Payment is not pending", 400);
    }

    const validation = await validateSSLCommerzTransaction(val_id);

    if (
      !["VALID", "VALIDATED"].includes(validation.status) ||
      validation.tran_id !== payment.transactionId ||
      Math.round(Number(validation.amount) * 100) !== payment.amount ||
      validation.currency !== "BDT"
    ) {
      throw new AppError("IPN payment verification failed", 400);
    }

    const session = client.startSession();

    try {
      await session.withTransaction(async () => {
        const updatedPayment = await collections.payments.updateOne(
          {
            _id: payment._id,
            status: "pending",
          },
          {
            $set: {
              status: "paid",
              bankTransactionId: validation.bank_tran_id ?? null,
              gatewayResponse: validation,
              paidAt: new Date(),
              updatedAt: new Date(),
            },
          },
          { session }
        );

        if (updatedPayment.modifiedCount !== 1) {
          throw new AppError("Payment already processed", 409);
        }

        const updatedOrder = await collections.orders.updateOne(
          {
            _id: payment.orderId,
            customerId: payment.customerId,
            paymentStatus: "pending",
            orderStatus: { $ne: "cancelled" },
          },
          {
            $set: {
              paymentStatus: "paid",
              updatedAt: new Date(),
            },
          },
          { session }
        );

        if (updatedOrder.modifiedCount !== 1) {
          throw new AppError("Order cannot be marked as paid", 400);
        }
      });
    } finally {
      await session.endSession();
    }

    res.status(200).json({
      success: true,
      message: "Payment notification verified",
    });
  } catch (error) {
    next(error);
  }
};

export const getPaymentStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const paymentId = parseObjectId(req.params.id, "payment ID");

    const payment = await collections.payments.findOne({
      _id: paymentId,
      customerId,
    });

    if (!payment) {
      throw new AppError("Payment not found", 404);
    }

    res.status(200).json({
      success: true,
      message: "Payment status retrieved successfully",
      data: {
        paymentId: payment._id,
        orderId: payment.orderId,
        method: payment.method,
        status: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        gateway: payment.gateway,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMyPayments = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const [payments, total] = await Promise.all([
      collections.payments
        .find({ customerId })
        .project({
          gatewayResponse: 0,
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collections.payments.countDocuments({ customerId }),
    ]);

    res.status(200).json({
      success: true,
      message: "Payment history retrieved successfully",
      data: {
        payments,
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

import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export interface InitiateSSLCommerzPaymentInput {
  transactionId: string;
  amount: number; // Amount in poisha
  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    postcode: string;
  };
  productName: string;
  itemCount: number;
}

export interface SSLCommerzResponse {
  status: string;
  failedreason?: string;
  sessionkey?: string;
  GatewayPageURL?: string;
}

const baseUrl = env.SSLCOMMERZ_IS_LIVE
  ? "https://securepay.sslcommerz.com"
  : "https://sandbox.sslcommerz.com";

export const initiateSSLCommerzPayment = async (
  input: InitiateSSLCommerzPaymentInput
): Promise<SSLCommerzResponse> => {
  const amountInBDT = (input.amount / 100).toFixed(2);

  if (Number(amountInBDT) < 10 || Number(amountInBDT) > 500000) {
    throw new AppError("Payment amount must be between 10 and 500000 BDT", 400);
  }

  const backendUrl = env.BETTER_AUTH_URL;

  const payload = new URLSearchParams({
    store_id: env.SSLCOMMERZ_STORE_ID,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD,

    total_amount: amountInBDT,
    currency: "BDT",
    tran_id: input.transactionId,

    success_url: `${backendUrl}/api/payments/success`,
    fail_url: `${backendUrl}/api/payments/fail`,
    cancel_url: `${backendUrl}/api/payments/cancel`,
    ipn_url: `${backendUrl}/api/payments/ipn`,

    cus_name: input.customer.name,
    cus_email: input.customer.email,
    cus_phone: input.customer.phone,
    cus_add1: input.customer.address,
    cus_city: input.customer.city,
    cus_postcode: input.customer.postcode,
    cus_country: "Bangladesh",

    shipping_method: "NO",
    num_of_item: String(input.itemCount),

    product_name: input.productName,
    product_category: "E-commerce",
    product_profile: "physical-goods",
  });

  const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: payload,
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new AppError("SSLCOMMERZ connection failed", 502);
  }

  let result: SSLCommerzResponse;
  try {
    result = (await response.json()) as SSLCommerzResponse;
  } catch {
    throw new AppError("Invalid response from SSLCOMMERZ", 502);
  }

  if (result.status !== "SUCCESS" || !result.GatewayPageURL) {
    throw new AppError(
      result.failedreason || "Payment session creation failed",
      502,
    );
  }

  return result;
};

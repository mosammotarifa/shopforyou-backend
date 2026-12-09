import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export interface SSLCommerzValidationResponse {
  [key: string]: unknown;
  status: string;
  tran_id: string;
  bank_tran_id?: string;
  val_id: string;
  amount: string;
  currency: string;
  risk_level: string;
  risk_title: string;
}

export const validateSSLCommerzTransaction = async (
  valId: string
): Promise<SSLCommerzValidationResponse> => {
  const baseUrl = env.SSLCOMMERZ_IS_LIVE
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";

  const params = new URLSearchParams({
    val_id: valId,
    store_id: env.SSLCOMMERZ_STORE_ID,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD,
    format: "json",
  });

  const response = await fetch(
    `${baseUrl}/validator/api/validationserverAPI.php?${params}`,
    { signal: AbortSignal.timeout(15000) }
  );

  if (!response.ok) {
    throw new AppError("SSLCOMMERZ validation request failed", 502);
  }

  try {
    return (await response.json()) as SSLCommerzValidationResponse;
  } catch {
    throw new AppError("Invalid response from SSLCOMMERZ validation API", 502);
  }
};

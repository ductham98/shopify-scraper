import { checkAccess } from './aliexpress-access';
import crypto from 'node:crypto';
import { normalizeAliExpressProduct } from './aliexpress-product';
import type { ShopifyProduct } from '../types/shopify';

const ALIEXPRESS_SYNC_ENDPOINT = 'https://api-sg.aliexpress.com/sync';

export function hasAliExpressApiCredentials(): boolean {
  return Boolean(
    process.env.ALIEXPRESS_APP_KEY?.trim()
    && process.env.ALIEXPRESS_APP_SECRET?.trim()
    && process.env.ALIEXPRESS_ACCESS_TOKEN?.trim()
  );
}

function signAliExpressParams(params: Record<string, string>, appSecret: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}${params[key]}`)
    .join('');

  return crypto
    .createHmac('sha256', appSecret)
    .update(sorted, 'utf8')
    .digest('hex')
    .toUpperCase();
}

/**
 * Fetches product details in USD from the official AliExpress Open Platform Dropshipping API
 * using server-side credentials (end users do not need an AliExpress account).
 */
export async function fetchAliExpressProductViaApi(productId: string): Promise<ShopifyProduct> {
  const appKey = process.env.ALIEXPRESS_APP_KEY?.trim();
  const appSecret = process.env.ALIEXPRESS_APP_SECRET?.trim();
  const accessToken = process.env.ALIEXPRESS_ACCESS_TOKEN?.trim();

  if (!appKey || !appSecret || !accessToken) {
    throw new Error('Chưa cấu hình ALIEXPRESS_APP_KEY / ALIEXPRESS_APP_SECRET / ALIEXPRESS_ACCESS_TOKEN trên máy chủ.');
  }

  const params: Record<string, string> = {
    app_key: appKey,
    format: 'json',
    method: 'aliexpress.ds.product.get',
    product_id: productId,
    session: accessToken,
    ship_to_country: process.env.ALIEXPRESS_SHIP_TO_COUNTRY?.trim() || 'US',
    sign_method: 'sha256',
    target_currency: 'USD',
    target_language: 'en',
    timestamp: String(Date.now()),
    v: '2.0',
  };

  params.sign = signAliExpressParams(params, appSecret);

  const body = new URLSearchParams(params);
  const res = await fetch(ALIEXPRESS_SYNC_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
      Accept: 'application/json',
    },
    body: body.toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });

  checkAccess(res.status);
  if (!res.ok) {
    throw new Error(`AliExpress API trả về lỗi HTTP ${res.status}.`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const errorResp = data.error_response as Record<string, unknown> | undefined;
  if (errorResp) {
    const msg = String(errorResp.msg || errorResp.sub_msg || 'Lỗi từ AliExpress Open Platform API');
    throw new Error(`AliExpress API: ${msg}`);
  }

  return normalizeAliExpressProduct(data, productId, 'USD');
}

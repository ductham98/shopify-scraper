import { ParsedShopifyUrl } from '../types/shopify';

/**
 * Parses user input to extract the Shopify base store URL and optional collection handle.
 */
export function parseShopifyUrl(input: string): ParsedShopifyUrl {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      isValid: false,
      rawInput: input,
      baseUrl: '',
      type: 'store',
      errorMessage: 'Vui lòng nhập URL của cửa hàng hoặc bộ sưu tập Shopify',
    };
  }

  let normalized = trimmed;
  // If user omitted protocol, prepend https://
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const urlObj = new URL(normalized);
    const host = urlObj.hostname;

    if (!host || !host.includes('.')) {
      return {
        isValid: false,
        rawInput: input,
        baseUrl: '',
        type: 'store',
        errorMessage: 'Tên miền không hợp lệ. Ví dụ: https://example.myshopify.com hoặc https://brand.com',
      };
    }

    const baseUrl = `${urlObj.protocol}//${urlObj.host}`;
    const pathname = urlObj.pathname;

    // Check if URL points directly to a collection:
    // e.g., /collections/mens-shoes or /collections/frontpage/
    const collectionMatch = pathname.match(/\/collections\/([^/?#]+)/i);

    if (collectionMatch && collectionMatch[1]) {
      const handle = decodeURIComponent(collectionMatch[1]).toLowerCase();
      return {
        isValid: true,
        rawInput: input,
        baseUrl,
        type: 'collection',
        collectionHandle: handle,
      };
    }

    return {
      isValid: true,
      rawInput: input,
      baseUrl,
      type: 'store',
    };
  } catch {
    return {
      isValid: false,
      rawInput: input,
      baseUrl: '',
      type: 'store',
      errorMessage: 'Định dạng URL không hợp lệ. Vui lòng kiểm tra lại.',
    };
  }
}

/**
 * Builds the Shopify public JSON endpoint for products pagination.
 */
export function buildProductsEndpoint(baseUrl: string, page: number = 1, limit: number = 250, collectionHandle?: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (collectionHandle && collectionHandle !== 'all') {
    return `${cleanBase}/collections/${encodeURIComponent(collectionHandle)}/products.json?limit=${limit}&page=${page}`;
  }
  return `${cleanBase}/products.json?limit=${limit}&page=${page}`;
}

/**
 * Builds the Shopify public JSON endpoint for collections pagination.
 */
export function buildCollectionsEndpoint(baseUrl: string, page: number = 1, limit: number = 250): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/collections.json?limit=${limit}&page=${page}`;
}

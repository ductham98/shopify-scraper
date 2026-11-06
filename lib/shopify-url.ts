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

export interface ParsedProductUrl {
  isValid: boolean;
  rawUrl: string;
  normalizedUrl: string;
  baseUrl: string;
  handle?: string;
  collectionHandle?: string;
  isShopifyPattern: boolean;
}

/**
 * Parses an individual product link to extract domain, handle, and collection.
 */
export function parseProductUrl(input: string): ParsedProductUrl {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      isValid: false,
      rawUrl: input,
      normalizedUrl: '',
      baseUrl: '',
      isShopifyPattern: false,
    };
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const urlObj = new URL(normalized);
    if (!urlObj.hostname || !urlObj.hostname.includes('.')) {
      return {
        isValid: false,
        rawUrl: input,
        normalizedUrl: normalized,
        baseUrl: '',
        isShopifyPattern: false,
      };
    }

    const baseUrl = `${urlObj.protocol}//${urlObj.host}`;
    const pathname = urlObj.pathname;

    const productMatch = pathname.match(/\/products\/([^/?#]+)/i);
    const collectionMatch = pathname.match(/\/collections\/([^/?#]+)\/products\//i);

    if (productMatch && productMatch[1]) {
      let handle = decodeURIComponent(productMatch[1]).toLowerCase();
      if (handle.endsWith('.json')) handle = handle.replace(/\.json$/, '');
      if (handle.endsWith('.js')) handle = handle.replace(/\.js$/, '');

      return {
        isValid: true,
        rawUrl: input,
        normalizedUrl: normalized,
        baseUrl,
        handle,
        collectionHandle: collectionMatch && collectionMatch[1] ? decodeURIComponent(collectionMatch[1]).toLowerCase() : undefined,
        isShopifyPattern: true,
      };
    }

    return {
      isValid: true,
      rawUrl: input,
      normalizedUrl: normalized,
      baseUrl,
      isShopifyPattern: false,
    };
  } catch {
    return {
      isValid: false,
      rawUrl: input,
      normalizedUrl: normalized,
      baseUrl: '',
      isShopifyPattern: false,
    };
  }
}

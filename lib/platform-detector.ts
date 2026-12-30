import { isFondmartUrl } from './fondmart-url';

/**
 * Platform detection utilities.
 * Determines whether a store is Shopify, WooCommerce or BigCommerce based on URL and API probing.
 */

export type Platform = 'shopify' | 'bigcommerce' | 'woocommerce' | 'custom' | 'unknown';

/**
 * Quick heuristic to guess platform from URL without any network requests.
 */
export function guessPlatformFromUrl(url: string): Platform {
  if (!url) return 'unknown';

  if (isFondmartUrl(url)) return 'custom';

  const lower = url.toLowerCase();

  // Strong Shopify signals
  if (
    lower.includes('myshopify.com') ||
    lower.includes('/collections/') ||
    lower.includes('/products.json') ||
    lower.includes('/collections.json')
  ) {
    return 'shopify';
  }

  if (/\/(?:product|product-category)\//i.test(lower)) return 'woocommerce';

  // BigCommerce signals
  if (
    lower.includes('mybigcommerce.com') ||
    lower.includes('bigcommerce.com')
  ) {
    return 'bigcommerce';
  }

  return 'unknown';
}

/**
 * Detects platform by probing Shopify, WooCommerce and BigCommerce endpoints.
 * Returns the detected platform and confidence.
 */
export async function detectPlatform(baseUrl: string, signal?: AbortSignal): Promise<{
  platform: Platform;
  confidence: 'high' | 'medium' | 'low';
  details: string;
}> {
  const cleanBase = new URL(/^https?:\/\//i.test(baseUrl) ? baseUrl : `https://${baseUrl}`).origin;

  // First try URL-based guess
  const urlGuess = guessPlatformFromUrl(baseUrl);
  if (urlGuess !== 'unknown') {
    return {
      platform: urlGuess,
      confidence: 'high',
      details: `Phát hiện qua URL pattern: ${urlGuess}`,
    };
  }

  // Resolve as soon as a positive probe succeeds; unrelated platforms can be slow or absent.
  const probes: { platform: Platform; endpoint: string; matches: (data: any) => boolean }[] = [
    { platform: 'shopify', endpoint: `/api/shopify/proxy?url=${encodeURIComponent(`${cleanBase}/products.json?limit=1`)}`, matches: (d) => Array.isArray(d.products) },
    { platform: 'bigcommerce', endpoint: `/api/bigcommerce/sitemap?url=${encodeURIComponent(cleanBase)}&type=index`, matches: (d) => Boolean(d.isBigCommerce || d.sitemapTypes?.length) },
    { platform: 'woocommerce', endpoint: `/api/woocommerce?url=${encodeURIComponent(baseUrl)}&action=probe`, matches: (d) => d.isWooCommerce === true },
  ];
  try {
    const platform = await Promise.any(probes.map(async (probe) => {
      const response = await fetch(probe.endpoint, { signal });
      if (!response.ok || !probe.matches(await response.json())) throw new Error('Platform not detected');
      return probe.platform;
    }));
    return { platform, confidence: 'high', details: `Public ${platform} data detected` };
  } catch { /* Standard ecommerce probes failed; check custom website */ }

  try {
    const customRes = await fetch(`/api/custom?url=${encodeURIComponent(baseUrl)}&action=probe`, { signal });
    const customData = await customRes.json().catch(() => ({}));
    if (customRes.ok && customData.isCustom) {
      return {
        platform: 'custom',
        confidence: 'medium',
        details: customData.hasSitemap ? 'Website custom (Sitemap XML)' : 'Website custom (HTML / JSON-LD)',
      };
    }
    if (customData.error) {
      return {
        platform: 'unknown',
        confidence: 'low',
        details: String(customData.error),
      };
    }
  } catch {
    // Fall back to unknown
  }

  // Fall back to unknown when no platform could be confirmed
  return {
    platform: 'unknown',
    confidence: 'low',
    details: 'Không xác định được nền tảng hoặc không thể truy cập website.',
  };
}

/**
 * Platform detection utilities.
 * Determines whether a store is Shopify or BigCommerce based on URL and API probing.
 */

export type Platform = 'shopify' | 'bigcommerce' | 'unknown';

/**
 * Quick heuristic to guess platform from URL without any network requests.
 */
export function guessPlatformFromUrl(url: string): Platform {
  if (!url) return 'unknown';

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
 * Detects platform by probing both Shopify and BigCommerce endpoints.
 * Returns the detected platform and confidence.
 */
export async function detectPlatform(baseUrl: string): Promise<{
  platform: Platform;
  confidence: 'high' | 'medium' | 'low';
  details: string;
}> {
  const cleanBase = baseUrl.replace(/\/+$/, '');

  // First try URL-based guess
  const urlGuess = guessPlatformFromUrl(cleanBase);
  if (urlGuess !== 'unknown') {
    return {
      platform: urlGuess,
      confidence: 'high',
      details: `Phát hiện qua URL pattern: ${urlGuess}`,
    };
  }

  // Try probing both in parallel
  const [shopifyCheck, bigcommerceCheck] = await Promise.allSettled([
    fetch(`/api/shopify/proxy?url=${encodeURIComponent(`${cleanBase}/products.json?limit=1`)}`),
    fetch(`/api/bigcommerce/sitemap?url=${encodeURIComponent(cleanBase)}&type=index`),
  ]);

  // Check Shopify
  if (shopifyCheck.status === 'fulfilled') {
    const res = shopifyCheck.value;
    if (res.ok) {
      try {
        const data = await res.json();
        if (data.products && Array.isArray(data.products)) {
          return {
            platform: 'shopify',
            confidence: 'high',
            details: `Shopify: Phát hiện endpoint /products.json công khai`,
          };
        }
      } catch {
        // Ignore
      }
    }
  }

  // Check BigCommerce
  if (bigcommerceCheck.status === 'fulfilled') {
    const res = bigcommerceCheck.value;
    if (res.ok) {
      try {
        const data = await res.json();
        if (data.isBigCommerce || (data.sitemapTypes && data.sitemapTypes.length > 0)) {
          return {
            platform: 'bigcommerce',
            confidence: 'high',
            details: `BigCommerce: Phát hiện xmlsitemap.php với ${data.sitemapTypes?.join(', ')} types`,
          };
        }
      } catch {
        // Ignore
      }
    }
  }

  // Fall back to medium confidence checks
  return {
    platform: 'unknown',
    confidence: 'low',
    details: 'Không xác định được nền tảng. Thử nhập URL của store chính xác hơn.',
  };
}

import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
];

/**
 * Extracts all JSON-LD blocks from HTML text.
 */
function extractJsonLdBlocks(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const raw = match[1].trim();
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        results.push(...parsed);
      } else {
        results.push(parsed);
      }
    } catch {
      // Skip invalid JSON
    }
  }
  return results;
}

/**
 * Decodes HTML entities in a string.
 */
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ldquo;/g, '\u201C')
    .replace(/&rdquo;/g, '\u201D')
    .replace(/&lsquo;/g, '\u2018')
    .replace(/&rsquo;/g, '\u2019')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

/**
 * Extracts category / collection names from JSON-LD BreadcrumbList, HTML breadcrumbs, and Product schema.
 */
function extractCategories(
  blocks: Record<string, unknown>[],
  html: string,
  productTitle?: string
): string[] {
  const categories: string[] = [];
  const normalizedTitle = (productTitle || '').trim().toLowerCase();

  // 1. JSON-LD BreadcrumbList
  const breadcrumb = blocks.find((b) => b['@type'] === 'BreadcrumbList');
  if (breadcrumb && Array.isArray(breadcrumb['itemListElement'])) {
    const rawItems = breadcrumb['itemListElement'] as Array<Record<string, unknown>>;
    const sortedItems = [...rawItems].sort((a, b) => {
      const posA = Number(a['position']) || 0;
      const posB = Number(b['position']) || 0;
      return posA - posB;
    });

    for (const it of sortedItems) {
      let name = '';
      if (typeof it['name'] === 'string') {
        name = it['name'];
      } else if (it['item'] && typeof it['item'] === 'object') {
        const itemObj = it['item'] as Record<string, unknown>;
        if (typeof itemObj['name'] === 'string') {
          name = itemObj['name'];
        }
      }

      name = decodeHtmlEntities(name.trim());
      if (!name) continue;

      const lower = name.toLowerCase();
      // Skip Home / Trang chủ / Root
      if (lower === 'home' || lower === 'trang chủ' || lower === 'shop' || lower === 'all') {
        continue;
      }
      // Skip if it matches the product title
      if (normalizedTitle && (lower === normalizedTitle || (normalizedTitle.includes(lower) && lower.length > 30))) {
        continue;
      }

      if (!categories.includes(name)) {
        categories.push(name);
      }
    }

    // Exclude the last item if it is the product itself
    if (categories.length > 0 && sortedItems.length > 1) {
      const lastRaw = sortedItems[sortedItems.length - 1];
      let lastName = '';
      if (typeof lastRaw['name'] === 'string') lastName = lastRaw['name'];
      else if (lastRaw['item'] && typeof lastRaw['item'] === 'object') {
        lastName = String((lastRaw['item'] as Record<string, unknown>)['name'] || '');
      }
      lastName = decodeHtmlEntities(lastName.trim());
      if (categories[categories.length - 1] === lastName && sortedItems.length >= 2) {
        categories.pop();
      }
    }
  }

  // 2. Fallback: Parse HTML breadcrumbs
  if (categories.length === 0) {
    const breadcrumbHtmlMatch =
      html.match(/<ul[^>]*class=["'][^"']*breadcrumbs?[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i) ||
      html.match(/<nav[^>]*aria-label=["']breadcrumb["'][^>]*>([\s\S]*?)<\/nav>/i) ||
      html.match(/<ol[^>]*class=["'][^"']*breadcrumb[^"']*["'][^>]*>([\s\S]*?)<\/ol>/i);

    if (breadcrumbHtmlMatch) {
      const bHtml = breadcrumbHtmlMatch[1];
      const liMatches = bHtml.match(/<li[^>]*>([\s\S]*?)<\/li>/gi) || [];
      for (let idx = 0; idx < liMatches.length; idx++) {
        const li = liMatches[idx];
        // Skip last item if active product
        if (idx === liMatches.length - 1 && (li.includes('is-active') || idx > 1)) {
          continue;
        }
        const textMatch = li
          .replace(/<svg[\s\S]*?<\/svg>/gi, '')
          .replace(/<[^>]+>/g, '')
          .trim();
        const cleaned = decodeHtmlEntities(textMatch.replace(/\s+/g, ' ').trim());
        if (!cleaned) continue;
        const lower = cleaned.toLowerCase();
        if (lower === 'home' || lower === 'trang chủ') continue;
        if (!categories.includes(cleaned)) {
          categories.push(cleaned);
        }
      }
    }
  }

  // 3. Fallback: Product schema category property
  if (categories.length === 0) {
    const productBlock = blocks.find((b) => b['@type'] === 'Product') as Record<string, unknown> | undefined;
    if (productBlock && typeof productBlock['category'] === 'string') {
      const rawCat = decodeHtmlEntities(productBlock['category'].trim());
      const parts = rawCat
        .split(/[>/,]/)
        .map((p) => p.trim())
        .filter((p) => p && p.toLowerCase() !== 'home');
      for (const p of parts) {
        if (!categories.includes(p)) categories.push(p);
      }
    }
  }

  return categories;
}

/**
 * Converts a product URL to a handle (slug).
 */
function urlToHandle(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    // Remove leading/trailing slashes
    return pathname.replace(/^\/|\/$/g, '').toLowerCase();
  } catch {
    return url;
  }
}

/**
 * GET /api/bigcommerce/proxy?url=<productUrl>
 *
 * Fetches a BigCommerce product page HTML and extracts:
 * - JSON-LD Product schema (name, sku, price, image, brand, description)
 * - Breadcrumb categories
 *
 * Returns a normalized ShopifyProduct-compatible object.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url');

  if (!targetUrl) {
    return NextResponse.json({ error: 'Thiếu tham số url.' }, { status: 400 });
  }

  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return NextResponse.json({ error: 'Chỉ hỗ trợ HTTP/HTTPS.' }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: 'URL không hợp lệ.' }, { status: 400 });
  }

  const ua = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'User-Agent': ua,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (res.status === 429) {
      return NextResponse.json({ error: 'Rate limit (429). Đang bị giới hạn tốc độ.', rateLimited: true }, { status: 429 });
    }

    if (res.status === 403) {
      return NextResponse.json({ error: 'Trang bị chặn (403). Cloudflare/Bot protection.', blocked: true }, { status: 403 });
    }

    if (res.status === 404) {
      return NextResponse.json({ error: 'Không tìm thấy trang sản phẩm (404).', notFound: true }, { status: 404 });
    }

    if (!res.ok) {
      return NextResponse.json({ error: `HTTP ${res.status} ${res.statusText}` }, { status: res.status });
    }

    const html = await res.text();

    // Check for password/challenge page
    if (html.includes('password') && html.includes('login') && html.length < 10000) {
      return NextResponse.json(
        { error: 'Store được bảo vệ bằng mật khẩu hoặc yêu cầu đăng nhập.', blocked: true },
        { status: 403 }
      );
    }

    const blocks = extractJsonLdBlocks(html);
    const productBlock = blocks.find((b) => b['@type'] === 'Product') as Record<string, unknown> | undefined;

    if (!productBlock) {
      return NextResponse.json(
        { error: 'Không tìm thấy dữ liệu JSON-LD Product trên trang này.' },
        { status: 400 }
      );
    }

    const productTitle = decodeHtmlEntities(String(productBlock['name'] || ''));
    const categories = extractCategories(blocks, html, productTitle);

    // Extract offer data
    const offers = productBlock['offers'] as Record<string, string> | null;
    const price = offers?.['price'] || '';
    const priceCurrency = offers?.['priceCurrency'] || 'USD';
    const availability = offers?.['availability'] || '';
    const isInStock = availability.includes('InStock');

    // Extract brand
    const brand = productBlock['brand'] as Record<string, string> | null;
    const brandName = brand?.['name'] || '';

    // Build a Shopify-compatible product object
    const handle = urlToHandle(targetUrl);
    const rawDescription = String(productBlock['description'] || '');
    const description = decodeHtmlEntities(rawDescription);

    // Extract images - JSON-LD may have single string or array
    const rawImage = productBlock['image'];
    const imageList: string[] = [];
    if (typeof rawImage === 'string') {
      imageList.push(rawImage);
    } else if (Array.isArray(rawImage)) {
      imageList.push(...rawImage.filter((i) => typeof i === 'string'));
    }

    const product = {
      id: String(productBlock['mpn'] || productBlock['sku'] || handle),
      title: productTitle,
      handle,
      body_html: description,
      vendor: brandName,
      product_type: categories[categories.length - 1] || '',
      tags: categories.join(', '),
      published_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      status: isInStock ? 'active' : 'draft',
      collections: categories.length > 0 ? categories : undefined,
      variants: [
        {
          id: String(productBlock['sku'] || handle),
          product_id: String(productBlock['mpn'] || handle),
          title: 'Default Title',
          price: String(price),
          sku: String(productBlock['sku'] || ''),
          position: 1,
          inventory_policy: 'deny',
          fulfillment_service: 'manual',
          inventory_management: 'shopify',
          inventory_quantity: isInStock ? 100 : 0,
          option1: 'Default Title',
          option2: null,
          option3: null,
          compare_at_price: null,
          grams: 0,
          requires_shipping: true,
          taxable: true,
          barcode: String(productBlock['gtin12'] || productBlock['gtin13'] || productBlock['mpn'] || ''),
          weight: 0,
          weight_unit: 'g',
        },
      ],
      images: imageList.map((src, i) => ({
        id: i + 1,
        position: i + 1,
        src,
        alt: String(productBlock['name'] || ''),
        width: undefined,
        height: undefined,
      })),
      options: [{ id: 1, name: 'Title', position: 1, values: ['Default Title'] }],
      // Extra metadata for BigCommerce
      _source: 'bigcommerce',
      _url: targetUrl,
      _currency: priceCurrency,
    };

    return NextResponse.json({ product }, { status: 200 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    clearTimeout(timeoutId);
    return NextResponse.json({ error: `Lỗi khi tải trang: ${msg}` }, { status: 500 });
  }
}

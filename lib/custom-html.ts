import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
];

export class CustomScrapeError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function publicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  return isIP(address) === 6 && /^[23]/.test(address);
}

async function assertPublicUrl(url: URL) {
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !['80', '443'].includes(url.port))
  ) {
    throw new CustomScrapeError('Chỉ hỗ trợ URL HTTP/HTTPS công khai.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((entry) => !publicAddress(entry.address))) {
    throw new CustomScrapeError('Chỉ hỗ trợ website có địa chỉ IP công khai.');
  }
}

export function sameOriginHost(a: URL, b: URL): boolean {
  return a.hostname.toLowerCase().replace(/^www\./, '') === b.hostname.toLowerCase().replace(/^www\./, '');
}

export async function fetchPublicHtml(
  input: URL,
  options: { timeout?: number; accept?: string } = {}
): Promise<{ text: string; url: URL }> {
  let url = input;
  const signal = AbortSignal.timeout(options.timeout || 18000);
  const ua = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

  for (let redirect = 0; redirect < 4; redirect++) {
    await assertPublicUrl(url);
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': ua,
        Accept: options.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
      },
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new CustomScrapeError('Redirect không hợp lệ.');
      url = new URL(location, url);
      continue;
    }

    if (response.status === 429) {
      throw new CustomScrapeError('Website giới hạn tốc độ truy cập (HTTP 429).', 429);
    }

    if (response.status === 403 || response.headers.get('cf-mitigated') === 'challenge') {
      throw new CustomScrapeError('Website bật bảo vệ chống bot / Cloudflare Challenge (HTTP 403).', 403);
    }

    if (!response.ok) {
      throw new CustomScrapeError(`Website trả về lỗi HTTP ${response.status}.`, response.status);
    }

    if (!response.body) {
      throw new CustomScrapeError('Website trả về dữ liệu rỗng.');
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 8 * 1024 * 1024) {
          throw new CustomScrapeError('Trang HTML vượt giới hạn 8 MB.');
        }
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }

    const text = Buffer.concat(chunks).toString('utf8');
    if (
      text.includes('/_____tmd_____/') ||
      (text.includes('Verification Required') && text.length < 40000 && !text.includes('application/ld+json'))
    ) {
      throw new CustomScrapeError('Website yêu cầu xác minh chống bot (CAPTCHA/Challenge).', 403);
    }

    return { text, url };
  }

  throw new CustomScrapeError('Website redirect quá nhiều lần.');
}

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
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function cleanPriceString(raw: unknown): string {
  if (raw == null) return '';
  const text = String(raw).trim();
  const match = text.match(/\d[\d,]*(?:\.\d+)?/);
  if (!match) return '';
  const cleaned = match[0].replace(/,/g, '');
  return /^\d+(?:\.\d+)?$/.test(cleaned) && Number.isFinite(Number(cleaned)) ? cleaned : '';
}

function extractJsonLdBlocks(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        results.push(rec);
        if (rec['mainEntity'] && typeof rec['mainEntity'] === 'object') {
          results.push(rec['mainEntity'] as Record<string, unknown>);
        }
        if (Array.isArray(rec['@graph'])) {
          for (const node of rec['@graph']) {
            if (node && typeof node === 'object') {
              const nodeRec = node as Record<string, unknown>;
              results.push(nodeRec);
              if (nodeRec['mainEntity'] && typeof nodeRec['mainEntity'] === 'object') {
                results.push(nodeRec['mainEntity'] as Record<string, unknown>);
              }
            }
          }
        }
      }
    } catch {
      // Skip malformed JSON-LD
    }
  }
  return results;
}

function hasType(block: Record<string, unknown>, typeName: string): boolean {
  const t = block['@type'];
  if (typeof t === 'string') return t.toLowerCase() === typeName.toLowerCase();
  if (Array.isArray(t)) return t.some((v) => typeof v === 'string' && v.toLowerCase() === typeName.toLowerCase());
  return false;
}

function extractMetaMap(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const metaRegex = /<meta\b([^>]*)>/gi;
  let match;
  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = match[1];
    const nameMatch = attrs.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const contentMatch = attrs.match(/content\s*=\s*["']([^"']*)["']/i);
    if (nameMatch && contentMatch) {
      const key = nameMatch[1].toLowerCase().trim();
      if (!map.has(key)) map.set(key, decodeHtmlEntities(contentMatch[1].trim()));
    }
  }
  return map;
}

function extractMicrodata(html: string): {
  title?: string;
  price?: string;
  currency?: string;
  image?: string;
  description?: string;
  sku?: string;
  brand?: string;
} {
  const readProp = (prop: string): string | undefined => {
    const contentRe = new RegExp(`itemprop\\s*=\\s*["']${prop}["'][^>]*content\\s*=\\s*["']([^"']+)["']`, 'i');
    const contentFirstRe = new RegExp(`content\\s*=\\s*["']([^"']+)["'][^>]*itemprop\\s*=\\s*["']${prop}["']`, 'i');
    const m = html.match(contentRe) || html.match(contentFirstRe);
    if (m?.[1]) return decodeHtmlEntities(m[1].trim());
    const tagRe = new RegExp(`<([a-z0-9]+)[^>]*itemprop\\s*=\\s*["']${prop}["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i');
    const tm = html.match(tagRe);
    if (tm?.[2]) {
      const text = decodeHtmlEntities(tm[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      if (text) return text;
    }
    return undefined;
  };

  const imgMatch = html.match(/itemprop\s*=\s*["']image["'][^>]*(?:src|content|href)\s*=\s*["']([^"']+)["']/i);
  return {
    title: readProp('name'),
    price: cleanPriceString(readProp('price')),
    currency: readProp('priceCurrency')?.toUpperCase(),
    image: imgMatch?.[1],
    description: readProp('description'),
    sku: readProp('sku'),
    brand: readProp('brand'),
  };
}

function extractFromNextData(html: string): {
  title?: string;
  price?: string;
  currency?: string;
  images?: string[];
  description?: string;
  sku?: string;
} {
  const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return {};
  try {
    const root = JSON.parse(match[1]) as unknown;
    const stack: unknown[] = [root];
    let visited = 0;
    while (stack.length && visited < 400) {
      visited++;
      const node = stack.pop();
      if (!node || typeof node !== 'object') continue;
      if (Array.isArray(node)) {
        for (const item of node) stack.push(item);
        continue;
      }
      const rec = node as Record<string, unknown>;
      const title = typeof rec.title === 'string' ? rec.title : typeof rec.name === 'string' ? rec.name : '';
      const rawPrice = rec.price ?? rec.salePrice ?? rec.regularPrice ?? rec.minPrice;
      const price = cleanPriceString(typeof rawPrice === 'object' && rawPrice ? (rawPrice as Record<string, unknown>).amount ?? (rawPrice as Record<string, unknown>).value : rawPrice);
      const rawImgs = rec.images ?? rec.image ?? rec.imageUrl ?? rec.thumbnail;
      if (title && price && rawImgs) {
        return {
          title: decodeHtmlEntities(title.trim()),
          price,
          currency: typeof rec.currency === 'string' ? rec.currency.toUpperCase() : undefined,
          images: Array.isArray(rawImgs)
            ? rawImgs.map((x) => (typeof x === 'string' ? x : typeof x === 'object' && x ? String((x as Record<string, unknown>).url ?? (x as Record<string, unknown>).src ?? '') : '')).filter(Boolean)
            : typeof rawImgs === 'string'
              ? [rawImgs]
              : [],
          description: typeof rec.description === 'string' ? decodeHtmlEntities(rec.description) : undefined,
          sku: typeof rec.sku === 'string' ? rec.sku : undefined,
        };
      }
      for (const val of Object.values(rec)) {
        if (val && typeof val === 'object') stack.push(val);
      }
    }
  } catch {
    // Ignore malformed __NEXT_DATA__
  }
  return {};
}

function extractCategories(blocks: Record<string, unknown>[], html: string, productTitle: string): string[] {
  const categories: string[] = [];
  const normalizedTitle = productTitle.trim().toLowerCase();
  const breadcrumb = blocks.find((b) => hasType(b, 'BreadcrumbList'));

  if (breadcrumb && Array.isArray(breadcrumb['itemListElement'])) {
    const sorted = [...(breadcrumb['itemListElement'] as Record<string, unknown>[])].sort(
      (a, b) => (Number(a['position']) || 0) - (Number(b['position']) || 0)
    );
    for (let i = 0; i < sorted.length; i++) {
      const it = sorted[i];
      let name = '';
      if (typeof it['name'] === 'string') name = it['name'];
      else if (it['item'] && typeof it['item'] === 'object') {
        name = String((it['item'] as Record<string, unknown>)['name'] || '');
      }
      name = decodeHtmlEntities(name.trim());
      if (!name) continue;
      const lower = name.toLowerCase();
      if (['home', 'trang chủ', 'shop', 'all'].includes(lower)) continue;
      if (normalizedTitle && lower === normalizedTitle) continue;
      if (i === sorted.length - 1 && sorted.length >= 2) continue;
      if (!categories.includes(name)) categories.push(name);
    }
  }

  if (!categories.length) {
    const bcMatch =
      html.match(/<nav[^>]*aria-label=["']breadcrumb["'][^>]*>([\s\S]*?)<\/nav>/i) ||
      html.match(/<(?:ul|ol)[^>]*class=["'][^"']*breadcrumbs?[^"']*["'][^>]*>([\s\S]*?)<\/(?:ul|ol)>/i);
    if (bcMatch) {
      const items = bcMatch[1].match(/<li[^>]*>([\s\S]*?)<\/li>/gi) || [];
      for (let i = 0; i < items.length; i++) {
        const text = decodeHtmlEntities(items[i].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
        if (!text || ['home', 'trang chủ'].includes(text.toLowerCase())) continue;
        if (i === items.length - 1 && items.length >= 2) continue;
        if (!categories.includes(text)) categories.push(text);
      }
    }
  }

  return categories;
}

function normalizeImageUrls(rawImage: unknown, baseUrl: string): string[] {
  const urls: string[] = [];
  const pushUrl = (val: unknown) => {
    if (typeof val === 'string' && val.trim()) {
      try {
        const resolved = new URL(val.trim(), baseUrl).href;
        if (/^https?:\/\//i.test(resolved) && !urls.includes(resolved)) urls.push(resolved);
      } catch {
        // Ignore invalid image URL
      }
    } else if (val && typeof val === 'object') {
      const rec = val as Record<string, unknown>;
      pushUrl(rec.url ?? rec.contentUrl ?? rec.src);
    }
  };
  if (Array.isArray(rawImage)) rawImage.forEach(pushUrl);
  else pushUrl(rawImage);
  return urls;
}

function parseOffer(rawOffers: unknown): { price: string; currency: string; inStock: boolean } {
  const list = Array.isArray(rawOffers) ? rawOffers : rawOffers ? [rawOffers] : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const o = entry as Record<string, unknown>;
    if (Array.isArray(o.offers) && o.offers.length > 0) {
      const nested = parseOffer(o.offers);
      if (nested.price) return nested;
    }
    const priceStr = cleanPriceString(o.price ?? o.lowPrice ?? o.highPrice);
    const currency = String(o.priceCurrency || 'USD').toUpperCase();
    const availability = String(o.availability || '');
    const inStock = !availability || availability.includes('InStock') || availability.includes('PreOrder');
    if (priceStr) return { price: priceStr, currency, inStock };
  }
  return { price: '', currency: 'USD', inStock: true };
}

export function extractCustomProduct(html: string, targetUrl: string) {
  const blocks = extractJsonLdBlocks(html);
  const meta = extractMetaMap(html);
  const micro = extractMicrodata(html);
  const nextData = extractFromNextData(html);

  const productGroup = blocks.find((b) => hasType(b, 'ProductGroup'));
  const productBlock = blocks.find((b) => hasType(b, 'Product')) || productGroup;

  let title = '';
  let description = '';
  let brandName = '';
  let images: string[] = [];
  let price = '';
  let currency = 'USD';
  let inStock = true;
  let sku = '';
  let barcode = '';

  if (productBlock) {
    title = decodeHtmlEntities(String(productBlock['name'] || ''));
    description = decodeHtmlEntities(String(productBlock['description'] || ''));
    const brand = productBlock['brand'] ?? productBlock['manufacturer'];
    brandName = typeof brand === 'string'
      ? decodeHtmlEntities(brand)
      : brand && typeof brand === 'object'
        ? decodeHtmlEntities(String((brand as Record<string, unknown>)['name'] || ''))
        : '';
    images = normalizeImageUrls(productBlock['image'], targetUrl);
    const offer = parseOffer(productBlock['offers']);
    price = offer.price;
    currency = offer.currency;
    inStock = offer.inStock;
    sku = String(productBlock['sku'] || '');
    barcode = String(productBlock['gtin13'] || productBlock['gtin12'] || productBlock['mpn'] || '');
  }

  // Fallback chain: Microdata -> __NEXT_DATA__ -> OpenGraph / Twitter / HTML tags
  if (!title) title = micro.title || nextData.title || meta.get('og:title') || meta.get('twitter:title') || '';
  if (!title) {
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1) title = decodeHtmlEntities(h1[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
  }
  if (!title) {
    const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleTag) title = decodeHtmlEntities(titleTag[1].trim());
  }

  if (!description) {
    description = micro.description || nextData.description || meta.get('og:description') || meta.get('description') || '';
  }
  if (!images.length) {
    images = normalizeImageUrls(
      [
        micro.image,
        ...(nextData.images || []),
        meta.get('og:image'),
        meta.get('og:image:secure_url'),
        meta.get('twitter:image'),
      ].filter(Boolean),
      targetUrl
    );
  }
  if (!price) {
    const twitterPrice = /price/i.test(meta.get('twitter:label1') || '') ? meta.get('twitter:data1') : '';
    const metaPrice = meta.get('product:price:amount') || meta.get('og:price:amount') || twitterPrice || '';
    price = micro.price || nextData.price || cleanPriceString(metaPrice);
    currency = (
      meta.get('product:price:currency') ||
      meta.get('og:price:currency') ||
      micro.currency ||
      nextData.currency ||
      currency ||
      'USD'
    ).toUpperCase();
  }
  if (!brandName) {
    brandName = micro.brand || meta.get('product:brand') || meta.get('og:site_name') || '';
  }
  if (!sku && (micro.sku || nextData.sku)) {
    sku = micro.sku || nextData.sku || '';
  }

  if (!title || (!price && !productBlock)) {
    throw new CustomScrapeError('Không tìm thấy dữ liệu sản phẩm (JSON-LD, Microdata, __NEXT_DATA__ hoặc OpenGraph) trên trang này.');
  }

  const handle = new URL(targetUrl).pathname.replace(/^\/|\/$/g, '').toLowerCase() || 'product';
  const categories = extractCategories(blocks, html, title);

  const variants: Record<string, unknown>[] = [];
  const options: Record<string, unknown>[] = [];
  if (productGroup && Array.isArray(productGroup['hasVariant']) && productGroup['hasVariant'].length > 0) {
    const optionValues: string[] = [];
    (productGroup['hasVariant'] as Record<string, unknown>[]).forEach((v, idx) => {
      if (!v || typeof v !== 'object') return;
      const vOffer = parseOffer(v['offers']);
      const vTitle = decodeHtmlEntities(String(v['name'] || v['color'] || v['size'] || `Variant ${idx + 1}`));
      optionValues.push(vTitle);
      variants.push({
        id: String(v['sku'] || `${handle}-v${idx + 1}`),
        title: vTitle,
        price: vOffer.price || price || '0',
        sku: String(v['sku'] || ''),
        position: idx + 1,
        inventory_quantity: vOffer.inStock ? 100 : 0,
        option1: vTitle,
        option2: null,
        option3: null,
        compare_at_price: null,
        requires_shipping: true,
        taxable: true,
        barcode: String(v['gtin13'] || v['gtin12'] || ''),
      });
    });
    if (optionValues.length > 0) {
      options.push({ id: 1, name: 'Option', position: 1, values: optionValues });
    }
  }

  if (!variants.length) {
    variants.push({
      id: sku || handle,
      title: 'Default Title',
      price: price || '0',
      sku,
      position: 1,
      inventory_quantity: inStock ? 100 : 0,
      option1: 'Default Title',
      option2: null,
      option3: null,
      compare_at_price: null,
      requires_shipping: true,
      taxable: true,
      barcode,
    });
    options.push({ id: 1, name: 'Title', position: 1, values: ['Default Title'] });
  }

  return {
    id: String(productBlock?.['mpn'] || sku || handle),
    title,
    handle,
    body_html: description,
    vendor: brandName,
    product_type: categories[categories.length - 1] || '',
    tags: categories.join(', '),
    status: inStock ? 'active' : 'draft',
    collections: categories.length > 0 ? categories : undefined,
    variants,
    images: images.map((src, i) => ({
      id: i + 1,
      position: i + 1,
      src,
      alt: title,
    })),
    options,
    _source: 'custom',
    _url: targetUrl,
    _currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
  };
}

const SKIP_PATH_PATTERN = /^\/$|\/(?:cart|checkout|account|login|register|signup|signin|search|contact|about|privacy|terms|policy|faq|blog|news|articles?|wishlist|compare|tag|author|cdn-cgi)(?:\/|$)/i;

export function parseCustomDiscovery(text: string, inputUrl: string) {
  const base = new URL(inputUrl);
  const sameHost = (candidate: string) => {
    try {
      return sameOriginHost(new URL(candidate, inputUrl), base);
    } catch {
      return false;
    }
  };

  // 1. XML Sitemap Index or Urlset
  const locs = Array.from(
    text.matchAll(/<(?:(?!(?:image|video|news):)\w+:)?loc\b[^>]*>([\s\S]*?)<\/(?:(?!(?:image|video|news):)\w+:)?loc>/gi)
  )
    .map((m) => decodeHtmlEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim()))
    .filter(sameHost);

  if (/<(?:\w+:)?sitemapindex\b/i.test(text)) {
    const productSitemaps = locs.filter((u) => !/(?:post|page|author|tag|blog|news|category|taxonomy)[-_]?sitemap/i.test(u));
    return {
      sitemaps: productSitemaps.length ? productSitemaps : locs,
      products: [] as string[],
      next: [] as string[],
    };
  }

  if (/<(?:\w+:)?urlset\b/i.test(text)) {
    const products = locs.filter((u) => {
      const path = new URL(u).pathname;
      return !SKIP_PATH_PATTERN.test(path);
    });
    return {
      sitemaps: [] as string[],
      products: Array.from(new Set(products)),
      next: [] as string[],
    };
  }

  // 2. HTML Category / Listing page
  const primaryProducts: string[] = [];
  const fallbackProducts: string[] = [];
  const next: string[] = [];

  // Check <link rel="next" href="..."> in <head>
  const headNext = text.match(/<link\b[^>]*rel\s*=\s*["']next["'][^>]*href\s*=\s*["']([^"']+)["']/i);
  if (headNext?.[1] && sameHost(headNext[1])) {
    next.push(new URL(decodeHtmlEntities(headNext[1]), inputUrl).href);
  }

  const anchorRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRegex.exec(text)) !== null) {
    const attrs = match[1];
    const inner = match[2];
    const hrefMatch = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;

    let resolved: URL;
    try {
      resolved = new URL(decodeHtmlEntities(hrefMatch[1]), inputUrl);
    } catch {
      continue;
    }
    if (!sameOriginHost(resolved, base)) continue;
    resolved.hash = '';
    if (resolved.href === base.href) continue;

    const relMatch = attrs.match(/rel\s*=\s*["']([^"']+)["']/i);
    const classMatch = attrs.match(/class\s*=\s*["']([^"']+)["']/i);
    const ariaMatch = attrs.match(/aria-label\s*=\s*["']([^"']+)["']/i);
    const rel = relMatch?.[1] || '';
    const cls = classMatch?.[1] || '';
    const aria = ariaMatch?.[1] || '';

    if (/\bnext\b/i.test(rel) || /\bnext\b/i.test(cls) || /\bnext\b/i.test(aria)) {
      if (!next.includes(resolved.href)) next.push(resolved.href);
      continue;
    }

    if (SKIP_PATH_PATTERN.test(resolved.pathname)) continue;
    if (/\.(?:jpg|jpeg|png|webp|gif|svg|pdf|css|js|xml)$/i.test(resolved.pathname)) continue;

    const looksLikeProduct =
      /\/(?:product|products|item|items|p|dp|shop|san-pham)\//i.test(resolved.pathname) ||
      /<img\b/i.test(inner) ||
      /product/i.test(cls);

    if (looksLikeProduct) {
      if (!primaryProducts.includes(resolved.href)) primaryProducts.push(resolved.href);
    } else if (
      resolved.pathname.length > 3 &&
      !/^\/(?:category|categories|collection|collections|danh-muc)\/?$/i.test(resolved.pathname) &&
      !resolved.search.includes('sort=') &&
      !fallbackProducts.includes(resolved.href)
    ) {
      fallbackProducts.push(resolved.href);
    }
  }

  return {
    sitemaps: [] as string[],
    products: primaryProducts.length ? primaryProducts : fallbackProducts,
    next,
  };
}

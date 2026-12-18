import {
  descriptionHtml,
  escapeHtml,
  field,
  hasDescriptionContent,
  list,
  normalizeAliExpressProduct,
  record,
} from './aliexpress-product';
import { extractAliExpressPage, readAliExpressPageData } from './aliexpress-page';
import type { ShopifyProduct } from '../types/shopify';

const DEFAULT_RAPIDAPI_HOST = 'aliexpress-datahub.p.rapidapi.com';

async function readHttpErrorDetail(res: Response): Promise<string> {
  try {
    const text = (await res.text()).trim();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const msg = field(parsed.message) || field(parsed.error) || field(parsed.msg);
      if (msg) return msg;
    } catch {
      // Plain text error body
    }
    return text.slice(0, 200);
  } catch {
    return '';
  }
}

function extractPriceAmount(value: unknown): string {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const obj = record(value);
    return (
      extractPriceAmount(obj.value)
      || extractPriceAmount(obj.amount)
      || extractPriceAmount(obj.originalPrice)
      || extractPriceAmount(obj.salePrice)
      || extractPriceAmount(obj.formattedAmount)
    );
  }
  const text = field(value);
  if (!text) return '';
  // Handle ranges ("12.99 - 19.99"), currency prefixes ("US $12.99"), and thousand separators ("1,299.00")
  const match = text.match(/\d[\d,]*(?:\.\d+)?/);
  if (!match) return '';
  const cleaned = match[0].replace(/,/g, '');
  return /^\d+(?:\.\d+)?$/.test(cleaned) && Number.isFinite(Number(cleaned)) ? cleaned : '';
}

export function hasRapidApiCredentials(): boolean {
  return Boolean(process.env.RAPIDAPI_KEY?.trim());
}

export function hasScraperApiCredentials(): boolean {
  return Boolean(process.env.SCRAPERAPI_KEY?.trim());
}

/**
 * Fetches an AliExpress product via RapidAPI (AliExpress DataHub: item_detail_2) in USD.
 */
export async function fetchAliExpressViaRapidApi(productId: string): Promise<ShopifyProduct> {
  const apiKey = process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) {
    throw new Error('Chưa cấu hình RAPIDAPI_KEY trên máy chủ.');
  }

  const host = process.env.RAPIDAPI_HOST?.trim() || DEFAULT_RAPIDAPI_HOST;
  const endpoint = `https://${host}/item_detail_2?itemId=${encodeURIComponent(productId)}&currency=USD&region=US`;

  const res = await fetch(endpoint, {
    method: 'GET',
    headers: {
      'x-rapidapi-key': apiKey,
      'x-rapidapi-host': host,
      Accept: 'application/json',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const detail = await readHttpErrorDetail(res);
    throw new Error(detail ? `RapidAPI lỗi HTTP ${res.status}: ${detail}` : `RapidAPI trả về lỗi HTTP ${res.status}.`);
  }

  const raw = (await res.json()) as Record<string, unknown>;
  const result = record(raw.result ?? raw);
  const status = record(result.status);
  if (status.code && String(status.code) !== '200' && String(status.code) !== '0') {
    throw new Error(`RapidAPI lỗi: ${field(status.data) || field(status.msg) || status.code}`);
  }

  const item = record(result.item ?? result);
  const title = field(item.title) || field(item.subject);
  if (!title) {
    throw new Error('RapidAPI không trả về thông tin sản phẩm AliExpress hợp lệ.');
  }

  const images = list(item.images).length
    ? (item.images as unknown[]).map((u) => field(u) || field(record(u).url)).filter(Boolean)
    : Array.isArray(item.images)
      ? item.images.map((u) => field(u)).filter(Boolean)
      : [];

  // Description HTML + embedded description images
  const descObj = record(item.description);
  let detailHtml = descriptionHtml(
    field(descObj.content) || field(descObj.html) || field(item.description),
    'https://www.aliexpress.com'
  );
  if (!hasDescriptionContent(detailHtml) && Array.isArray(descObj.images)) {
    const descImgs = descObj.images
      .map((src) => field(src))
      .filter((src) => /^https?:\/\//i.test(src) || src.startsWith('//'))
      .map((src) => `<p><img src="${escapeHtml(src.startsWith('//') ? `https:${src}` : src)}" alt=""></p>`)
      .join('');
    if (descImgs) detailHtml = descImgs;
  }

  // Properties / Specs
  const properties = list(item.properties, 'list').length
    ? list(item.properties, 'list')
    : Array.isArray(item.properties)
      ? item.properties.map(record)
      : [];
  const specs = properties
    .map((p) => ({
      attr_name: field(p.name) || field(p.attrName),
      attr_value: field(p.value) || field(p.attrValue),
    }))
    .filter((s) => s.attr_name && s.attr_value);

  // SKU properties map (propId:valId -> { name, value, image })
  const skuSection = record(item.sku);
  const propMap = new Map<string, { sku_property_id: string; sku_property_name: string; sku_property_value: string; sku_image?: string }>();
  for (const prop of list(skuSection.props)) {
    const propId = field(prop.pid) || field(prop.skuPropertyId) || field(prop.propertyId);
    const propName = field(prop.name) || field(prop.skuPropertyName);
    for (const val of list(prop.values)) {
      const valId = field(val.vid) || field(val.propertyValueId);
      const valName = field(val.name) || field(val.propertyValueDisplayName);
      const valImg = field(val.image) || field(val.skuPropertyImagePath);
      if (propId && valId && propName && valName) {
        propMap.set(`${propId}:${valId}`, {
          sku_property_id: propId,
          sku_property_name: propName,
          sku_property_value: valName,
          ...(valImg ? { sku_image: valImg.startsWith('//') ? `https:${valImg}` : valImg } : {}),
        });
      }
    }
  }

  // SKUs (supports sku.base, sku.skuList, or item.skus)
  const rawSkus = list(skuSection.base).length
    ? list(skuSection.base)
    : list(skuSection.skuList).length
      ? list(skuSection.skuList)
      : list(item.skus);

  const skuDef = record(skuSection.def);
  const fallbackPrice =
    extractPriceAmount(skuDef.price)
    || extractPriceAmount(skuDef.promotionPrice)
    || extractPriceAmount(record(item.price).originalPrice)
    || extractPriceAmount(item.price);
  const fallbackCurrency = field(skuDef.currency) || 'USD';

  const normalizedSkus = (rawSkus.length ? rawSkus : [{ skuId: productId, price: fallbackPrice }]).map((sku, index) => {
    const priceObj = record(sku.price);
    // Prefer regular/original price, fall back to salePrice/promotionPrice
    const rawPrice =
      extractPriceAmount(priceObj.originalPrice)
      || extractPriceAmount(sku.price)
      || extractPriceAmount(priceObj.salePrice)
      || extractPriceAmount(sku.promotionPrice)
      || fallbackPrice;
    const currency = (field(priceObj.currency) || field(sku.currency) || fallbackCurrency || 'USD').toUpperCase();

    const propPath = field(sku.propMap) || field(sku.skuPropertyIds) || field(sku.skuAttr);
    const keys = propPath.match(/\d+:\d+/g) || [];
    const matchedProps = keys
      .map((k) => propMap.get(k))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));

    const skuImg = field(sku.skuImage) || field(sku.image);
    return {
      sku_id: field(sku.skuId) || field(sku.id) || `${productId}-${index + 1}`,
      sku_code: field(sku.skuCode),
      sku_price: rawPrice,
      currency_code: currency,
      sku_available_stock: field(sku.quantity) || field(sku.stock),
      sku_stock: sku.available ?? true,
      sku_image: skuImg ? (skuImg.startsWith('//') ? `https:${skuImg}` : skuImg) : undefined,
      ae_sku_property_dtos: matchedProps,
    };
  });

  const seller = record(result.seller ?? item.seller);
  const storeName = field(seller.storeTitle) || field(seller.storeName) || field(item.storeName);
  const pkg = record(result.package ?? item.package);
  const grossWeight = extractPriceAmount(pkg.grossWeight ?? pkg.weight);

  const payload = {
    result: {
      ae_item_base_info_dto: {
        subject: title,
        detail: detailHtml,
        currency_code: normalizedSkus[0]?.currency_code || 'USD',
      },
      ae_item_sku_info_dtos: normalizedSkus,
      ae_multimedia_info_dto: { image_urls: images },
      ae_item_properties: specs,
      ae_store_info: { store_name: storeName },
      ...(grossWeight ? { package_info_dto: { gross_weight: grossWeight } } : {}),
    },
  };

  return normalizeAliExpressProduct(payload, productId, normalizedSkus[0]?.currency_code || 'USD');
}

/**
 * Fetches an AliExpress product page via ScraperAPI (bypasses server IP blocks using US residential/proxy IPs)
 * and parses it with the built-in AliExpress page extractor.
 */
export async function fetchAliExpressViaScraperApi(productId: string, host = 'www.aliexpress.com'): Promise<ShopifyProduct> {
  const apiKey = process.env.SCRAPERAPI_KEY?.trim();
  if (!apiKey) {
    throw new Error('Chưa cấu hình SCRAPERAPI_KEY trên máy chủ.');
  }

  const targetUrl = `https://${host}/item/${productId}.html`;
  const baseProxyUrl = `https://api.scraperapi.com?api_key=${encodeURIComponent(apiKey)}&url=${encodeURIComponent(targetUrl)}&country_code=us`;

  const fetchAndExtract = async (render: boolean) => {
    const proxyUrl = render ? `${baseProxyUrl}&render=true` : baseProxyUrl;
    const res = await fetch(proxyUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(render ? 45000 : 30000),
    });

    if (!res.ok) {
      const detail = await readHttpErrorDetail(res);
      throw new Error(detail ? `ScraperAPI lỗi HTTP ${res.status}: ${detail}` : `ScraperAPI trả về lỗi HTTP ${res.status}.`);
    }

    const html = await res.text();
    if (!html || html.includes('/_____tmd_____/')) {
      throw new Error('ScraperAPI không lấy được trang sản phẩm AliExpress (gặp trang xác minh).');
    }

    const embedded = extractAliExpressPage(readAliExpressPageData(html), productId);
    if (!embedded.product.variants.length) {
      throw new Error('ScraperAPI lấy được trang nhưng không tìm thấy biến thể/giá sản phẩm.');
    }
    return embedded;
  };

  let embedded;
  try {
    embedded = await fetchAndExtract(false);
  } catch {
    // Retry once with JS rendering enabled when static HTML lacks product data or hits anti-bot challenge
    embedded = await fetchAndExtract(true);
  }

  if (embedded.descriptionUrl) {
    try {
      const descTarget = new URL(embedded.descriptionUrl.replace(/&amp;/gi, '&'), targetUrl).href;
      const descRes = await fetch(
        `https://api.scraperapi.com?api_key=${encodeURIComponent(apiKey)}&url=${encodeURIComponent(descTarget)}&country_code=us`,
        { cache: 'no-store', signal: AbortSignal.timeout(15000) }
      );
      if (descRes.ok) {
        const detail = descriptionHtml(await descRes.text(), descTarget);
        if (hasDescriptionContent(detail)) {
          embedded.product.body_html = detail + (embedded.product.body_html || '');
        }
      }
    } catch {
      // Non-blocking description fetch
    }
  }

  return embedded.product;
}

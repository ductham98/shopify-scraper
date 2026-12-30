import type { ShopifyProduct, ShopifyVariant } from '../types/shopify';

export interface WooPrices {
  price: string;
  regular_price?: string;
  currency_code: string;
  currency_minor_unit: number;
}
export interface WooAttribute {
  name: string;
  taxonomy?: string | null;
  has_variations?: boolean;
  terms?: { name: string; slug: string }[];
}
export interface WooVariationRef {
  id: number;
  attributes: { name: string; value: string }[];
}
export interface WooProduct {
  id: number;
  parent?: number;
  name: string;
  slug: string;
  type?: string;
  permalink: string;
  sku?: string;
  description?: string;
  short_description?: string;
  prices: WooPrices;
  images: { id: number; src: string; alt?: string }[];
  categories?: { id: number; name: string; slug: string }[];
  tags?: { name: string }[];
  brands?: { name: string }[];
  attributes?: WooAttribute[];
  variations?: WooVariationRef[];
  is_in_stock?: boolean;
  is_on_backorder?: boolean;
  is_password_protected?: boolean;
  low_stock_remaining?: number | null;
}

export function decodeWooText(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|lsquo|rsquo|ldquo|rdquo);|&#(?:\d+|x[\da-f]+);/gi, (entity) => {
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
    if (entity.startsWith('&#')) {
      const code = entity[2].toLowerCase() === 'x' ? parseInt(entity.slice(3), 16) : parseInt(entity.slice(2), 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return named[entity.slice(1, -1).toLowerCase()] || entity;
  });
}

export function wooPrice(value: string | undefined, prices: WooPrices): string {
  const unit = prices.currency_minor_unit;
  if (value == null || !/^\d+$/.test(value) || !Number.isInteger(unit) || unit < 0 || unit > 6) {
    throw new Error('WooCommerce không cung cấp giá hợp lệ.');
  }
  // Store API returns integer minor units, including zero-decimal currencies such as JPY.
  if (!unit) return value;
  const padded = value.padStart(unit + 1, '0');
  return `${padded.slice(0, -unit)}.${padded.slice(-unit)}`;
}

export function normalizeWooProduct(parent: WooProduct, details: WooProduct[] = []): ShopifyProduct {
  if (!parent.id || !parent.name || !parent.slug || !parent.prices?.currency_code) throw new Error('Dữ liệu WooCommerce không hợp lệ.');
  if (parent.is_password_protected) throw new Error('Sản phẩm yêu cầu mật khẩu.');
  if (parent.type && !['simple', 'variable'].includes(parent.type)) throw new Error(`Chưa hỗ trợ sản phẩm WooCommerce loại ${parent.type}.`);
  const refs = parent.variations || [];
  const variable = parent.type === 'variable' || refs.length > 0;
  const attrs = (parent.attributes || []).filter((a) => a.has_variations);
  if (variable && (!attrs.length || !refs.length)) throw new Error('WooCommerce không công bố đủ thuộc tính/biến thể của sản phẩm.');
  const detailMap = new Map(details.map((v) => [v.id, v]));
  const imageMap = new Map(parent.images.map((image) => [image.src, { ...image }]));
  const variants: ShopifyVariant[] = [];
  const seen = new Set<string>();
  const wildcardTuples = new Set<string>();
  for (const ref of variable ? refs : [{ id: parent.id, attributes: [] }]) {
    const detail = variable ? detailMap.get(ref.id) : parent;
    if (!detail || (variable && detail.parent != null && detail.parent !== parent.id)) throw new Error(`Thiếu dữ liệu biến thể ${ref.id}.`);
    if (detail.prices.currency_code !== parent.prices.currency_code) throw new Error('Tiền tệ biến thể không khớp với sản phẩm.');
    // A Woo "Any …" variation represents the actual matching combinations, not fabricated IDs/prices.
    let wildcard = false;
    const choices = attrs.map((attr) => {
      const selected = ref.attributes.find((a) => [attr.name.toLowerCase(), attr.taxonomy?.toLowerCase()].includes(a.name.toLowerCase()))?.value;
      const terms = attr.terms || [];
      if (!selected) {
        wildcard = true;
        if (!terms.length) throw new Error(`Thiếu giá trị thuộc tính ${attr.name}.`);
        return terms.map((term) => decodeWooText(term.name));
      }
      return [decodeWooText(terms.find((t) => t.slug === selected || t.name === selected)?.name || selected)];
    });
    let combinations: string[][] = [[]];
    for (const values of choices) {
      if (combinations.length * values.length > 2048) throw new Error('Quá nhiều tổ hợp biến thể để xuất an toàn.');
      combinations = combinations.flatMap((combo) => values.map((value) => [...combo, value]));
    }
    for (const image of detail.images || []) if (!imageMap.has(image.src)) imageMap.set(image.src, { ...image });
    for (const rawCombo of combinations) {
      // Shopify CSV supports three axes. Fold additional Woo attributes into the third axis.
      const combo = rawCombo.length > 3 ? [...rawCombo.slice(0, 2), rawCombo.slice(2).join(' / ')] : rawCombo;
      const tuple = JSON.stringify(combo);
      if (seen.has(tuple)) {
        // Woo matches overlapping wildcard variations in source order; keep the first matching row.
        if (wildcard || wildcardTuples.has(tuple)) continue;
        throw new Error('Các biến thể WooCommerce có tổ hợp tùy chọn trùng nhau.');
      }
      seen.add(tuple);
      if (wildcard) wildcardTuples.add(tuple);
      const price = wooPrice(detail.prices.price, detail.prices);
      const regular = detail.prices.regular_price ? wooPrice(detail.prices.regular_price, detail.prices) : null;
      variants.push({
        id: `${ref.id}-${variants.length + 1}`, title: combo.join(' / ') || 'Default Title',
        position: variants.length + 1, sku: detail.sku || '', price,
        compare_at_price: regular && Number(regular) > Number(price) ? regular : null,
        option1: combo[0] || 'Default Title', option2: combo[1] || null, option3: combo[2] || null,
        image_id: detail.images?.[0]?.id,
        inventory_policy: detail.is_on_backorder ? 'continue' : 'deny', inventory_management: 'shopify',
        // Exact stock is not public in general. Leave in-stock quantities to the user's export default.
        inventory_quantity: detail.is_in_stock === false ? 0 : detail.low_stock_remaining ?? undefined,
        fulfillment_service: 'manual',
      });
    }
  }
  const categories = (parent.categories || []).map((c) => decodeWooText(c.name));
  return {
    id: `woo-${new URL(parent.permalink).host}-${parent.id}`, title: decodeWooText(parent.name), handle: parent.slug,
    body_html: parent.description || parent.short_description || '',
    vendor: decodeWooText(parent.brands?.[0]?.name || new URL(parent.permalink).hostname.replace(/^www\./, '')),
    product_type: categories[categories.length - 1] || '', tags: (parent.tags || []).map((t) => decodeWooText(t.name)),
    collections: categories, status: 'active', variants,
    images: Array.from(imageMap.values()).map((image, index) => ({ ...image, alt: decodeWooText(image.alt || parent.name), position: index + 1 })),
    options: attrs.length ? (attrs.length > 3 ? [...attrs.slice(0, 2), { name: attrs.slice(2).map((a) => a.name).join(' / ') }] : attrs).map((attr, index) => ({ name: decodeWooText(attr.name), position: index + 1, values: Array.from(new Set(variants.map((v) => [v.option1, v.option2, v.option3][index] || ''))) }))
      : [{ name: 'Title', position: 1, values: ['Default Title'] }],
    _sourceCurrency: parent.prices.currency_code,
  };
}

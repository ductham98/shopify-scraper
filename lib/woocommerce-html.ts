import { decodeWooText, normalizeWooProduct, type WooProduct, type WooAttribute } from './woocommerce-product';

export function htmlAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of Array.from(tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))) attrs[match[1].toLowerCase()] = decodeWooText(match[2] ?? match[3] ?? match[4]);
  return attrs;
}
function plain(html: string) { return decodeWooText(html.replace(/<[^>]*>/g, '').trim()); }
function innerElement(html: string, pattern: RegExp): string {
  const start = pattern.exec(html);
  if (!start) return '';
  const tagName = start[1];
  const tokens = new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'gi');
  tokens.lastIndex = start.index + start[0].length;
  let depth = 1;
  for (let token = tokens.exec(html); token; token = tokens.exec(html)) {
    depth += /^<\//.test(token[0]) ? -1 : 1;
    if (!depth) return html.slice(start.index + start[0].length, token.index);
  }
  return '';
}
export function isWooHtml(html: string) {
  return /woocommerce(?:-page|\/|\.min\.js)|wc-add-to-cart|wc-block-|data-product_variations/i.test(html);
}
function schemas(html: string): Record<string, any>[] {
  const result: Record<string, any>[] = [];
  function walk(value: any) {
    if (!value || typeof value !== 'object') return;
    if (value['@type']) result.push(value);
    if (Array.isArray(value)) value.forEach(walk);
    else Object.values(value).filter((v) => v && typeof v === 'object').forEach(walk);
  }
  for (const m of Array.from(html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi))) {
    try { walk(JSON.parse(m[1])); } catch { /* unrelated or malformed structured data */ }
  }
  return result;
}
export interface WooPageData {
  parent: WooProduct;
  ajaxUrl?: string;
  variations: Record<string, any>[] | null;
  selectors: { key: string; name: string; values: { value: string; label: string }[] }[];
}
export function parseWooHtml(html: string, inputUrl: string): WooPageData {
  if (!isWooHtml(html)) throw new Error('Không nhận diện được trang sản phẩm WooCommerce công khai.');
  const schema = schemas(html).find((s) => [s['@type']].flat().includes('Product')) || {};
  const offer = Array.isArray(schema.offers) ? schema.offers[0] : schema.offers || {};
  const meta: Record<string, string> = {};
  for (const m of Array.from(html.matchAll(/<meta\b[^>]*>/gi))) { const a = htmlAttributes(m[0]); meta[a.property || a.itemprop || a.name] = a.content; }
  const formTag = html.match(/<form\b[^>]*\bdata-product_variations\s*=[\s\S]*?>/i)?.[0] || '';
  const form = htmlAttributes(formTag);
  const selectorHtml = innerElement(html, /<(form)\b[^>]*\bdata-product_variations\s*=[\s\S]*?>/i);
  const selectors: WooPageData['selectors'] = [];
  for (const match of Array.from(selectorHtml.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi))) {
    const attr = htmlAttributes(match[1]);
    const key = attr['data-attribute_name'] || attr.name;
    if (!key?.startsWith('attribute_')) continue;
    const values = Array.from(match[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)).flatMap((o) => {
      const value = htmlAttributes(o[1]).value;
      return value ? [{ value, label: plain(o[2]) }] : [];
    });
    const labelPattern = new RegExp(`<label[^>]*for=["']${(attr.id || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>([\\s\\S]*?)<\\/label>`, 'i');
    const label = plain(selectorHtml.match(labelPattern)?.[1] || key.replace(/^attribute_(?:pa_)?/, '').replace(/[-_]/g, ' '));
    selectors.push({ key, name: label || 'Option', values });
  }
  if (formTag && !selectors.length) throw new Error('Trang WooCommerce không công bố danh sách tùy chọn biến thể.');
  const variable = Boolean(formTag);
  let variations: Record<string, any>[] | null = [];
  if (variable) {
    const raw = JSON.parse(form['data-product_variations'] || 'false');
    if (raw !== false && !Array.isArray(raw)) throw new Error('Dữ liệu biến thể trên trang WooCommerce không hợp lệ.');
    variations = raw === false ? null : raw;
  }
  const currency = String(meta['product:price:currency'] || meta.priceCurrency || offer.priceCurrency || '');
  if (!/^[A-Z]{3}$/i.test(currency)) throw new Error('Không xác minh được tiền tệ của sản phẩm WooCommerce.');
  const minor = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const title = plain(innerElement(html, /<(h1)\b[^>]*class=["'][^"']*product_title[^"']*["'][^>]*>/i)) || decodeWooText(schema.name || meta['og:title'] || '');
  if (!title) throw new Error('Thiếu tên sản phẩm WooCommerce.');
  const id = Number(form['data-product_id'] || html.match(/\bpostid-(\d+)/)?.[1] || html.match(/name=["']add-to-cart["'][^>]*value=["'](\d+)/)?.[1]);
  if (!id) throw new Error('Không xác minh được ID sản phẩm WooCommerce.');
  const images: WooProduct['images'] = [];
  const gallery = innerElement(html, /<(div|figure)\b[^>]*class=["'][^"']*woocommerce-product-gallery(?:__wrapper)?[^"']*["'][^>]*>/i);
  for (const match of Array.from(gallery.matchAll(/<img\b[^>]*>/gi))) {
    const attr = htmlAttributes(match[0]); const src = attr['data-large_image'] || attr['data-src'] || attr.src;
    if (src) { const absolute = new URL(src, inputUrl).href; if (!images.some((i) => i.src === absolute)) images.push({ id: images.length + 1, src: absolute, alt: attr.alt || title }); }
  }
  if (!images.length) for (const image of [schema.image || meta['og:image'] || []].flat()) {
    const src = typeof image === 'string' ? image : image.url;
    if (src) images.push({ id: images.length + 1, src: new URL(src, inputUrl).href, alt: title });
  }
  const categories = Array.from(html.matchAll(/<a\b([^>]*\brel=["'][^"']*tag[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi)).flatMap((m) => {
    const href = htmlAttributes(m[1]).href || '';
    return href.includes('product-category') ? [{ id: 0, name: plain(m[2]), slug: new URL(href, inputUrl).pathname.replace(/\/$/, '').split('/').pop() || '' }] : [];
  });
  const description = innerElement(html, /<(div|section)\b[^>]*id=["'](?:tab-description|description)["'][^>]*>/i)
    || innerElement(html, /<(div)\b[^>]*class=["'][^"']*woocommerce-product-details__short-description[^"']*["'][^>]*>/i) || schema.description || '';
  const price = String(meta['product:price:amount'] || meta.price || offer.price || '');
  const parent: WooProduct = {
    id, name: title, slug: decodeURIComponent(new URL(inputUrl).pathname.replace(/\/$/, '').split('/').pop() || String(id)), permalink: inputUrl,
    type: variable ? 'variable' : 'simple', description, images, categories,
    prices: { price: price ? decimalMinor(price, minor) : '0', currency_code: currency, currency_minor_unit: minor },
    sku: plain(innerElement(html, /<(span)\b[^>]*class=["'][^"']*\bsku\b[^"']*["'][^>]*>/i)) || schema.sku || '',
    is_in_stock: !/outofstock|OutOfStock/i.test(offer.availability || '') && !/class=["'][^"']*stock out-of-stock/.test(html),
    attributes: selectors.map((s): WooAttribute => ({ name: s.name, has_variations: true, terms: s.values.map((v) => ({ name: v.label, slug: v.value })) })),
    variations: [],
  };
  if (!variable && !price) throw new Error('Không xác minh được giá sản phẩm WooCommerce.');
  const rawAjax = html.match(/"wc_ajax_url"\s*:\s*("(?:[^"\\]|\\.)*")/i)?.[1];
  let ajaxUrl: string | undefined;
  if (rawAjax) { try { ajaxUrl = new URL(JSON.parse(rawAjax).replace('%%endpoint%%', 'get_variation'), inputUrl).href; } catch { /* use store root */ } }
  return { parent, variations, selectors, ajaxUrl };
}
export function decimalMinor(value: string | number, unit: number) {
  const string = String(value);
  if (!/^\d+(?:\.\d+)?$/.test(string)) throw new Error('Giá WooCommerce không hợp lệ.');
  const [integer, fraction = ''] = string.split('.');
  return (integer + fraction.padEnd(unit, '0').slice(0, unit)).replace(/^0+(?=\d)/, '');
}
export function normalizeWooHtml(page: WooPageData, variations = page.variations || []) {
  const details: WooProduct[] = [];
  const parent = { ...page.parent, variations: [] as NonNullable<WooProduct['variations']> };
  for (const variation of variations) {
    if (variation.variation_is_visible === false) continue;
    if (!variation.variation_id || variation.display_price == null) throw new Error('Trang WooCommerce thiếu giá hoặc ID biến thể.');
    const attributes = page.selectors.map((s) => ({ name: s.name, value: String(variation.attributes?.[s.key] || '') }));
    parent.variations.push({ id: variation.variation_id, attributes });
    const image = variation.image?.full_src || variation.image?.src;
    const src = image ? new URL(image, parent.permalink).href : '';
    const known = parent.images.find((i) => i.src === src);
    details.push({ ...parent, id: variation.variation_id, parent: parent.id, sku: variation.sku || '',
      prices: { ...parent.prices, price: decimalMinor(variation.display_price, parent.prices.currency_minor_unit), regular_price: decimalMinor(variation.display_regular_price ?? variation.display_price, parent.prices.currency_minor_unit) },
      images: src ? [{ id: known?.id || Number(variation.image_id) || variation.variation_id, src, alt: variation.image?.alt || parent.name }] : [],
      is_in_stock: variation.is_in_stock, is_on_backorder: variation.backorders_allowed,
      low_stock_remaining: typeof variation.max_qty === 'number' && variation.max_qty >= 0 ? variation.max_qty : undefined,
    });
  }
  if (parent.type === 'variable' && !details.length) throw new Error('Không lấy được biến thể đầy đủ từ trang WooCommerce.');
  return normalizeWooProduct(parent, details);
}

export function parseWooDiscovery(text: string, inputUrl: string) {
  const origin = new URL(inputUrl).origin;
  const sameOrigin = (url: string) => { try { return new URL(url, inputUrl).origin === origin; } catch { return false; } };
  const locs = Array.from(text.matchAll(/<(?:(?!(?:image|video|news):)\w+:)?loc\b[^>]*>([\s\S]*?)<\/(?:(?!(?:image|video|news):)\w+:)?loc>/gi)).map((m) => decodeWooText(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim())).filter(sameOrigin);
  if (/<(?:\w+:)?sitemapindex\b/i.test(text)) return { sitemaps: locs.filter((url) => !/(?:category|tag|brand|author|page|post)[-_]sitemap|product[_-](?:cat|tag|brand)[-_]sitemap|wp-sitemap-(?:posts-(?:post|page)|taxonomies|users)/i.test(url)), products: [] as string[], next: [] as string[] };
  const productLocs = locs.filter((url) => {
    const path = new URL(url).pathname;
    return path !== '/' && !/\/(?:shop|store|products)\/?$|\/product-(?:category|tag)\//i.test(path);
  });
  if (/<(?:\w+:)?urlset\b/i.test(text)) return { sitemaps: [] as string[], products: productLocs, next: [] as string[] };
  const products: string[] = [];
  const next: string[] = [];
  for (const match of Array.from(text.matchAll(/<a\b([^>]*)>/gi))) {
    const a = htmlAttributes(match[1]); if (!a.href || !sameOrigin(a.href)) continue;
    const href = new URL(a.href, inputUrl); href.hash = '';
    if (/woocommerce-loop-product__link|woocommerce-LoopProduct-link/i.test(a.class || '')) products.push(href.href);
    if (a.rel === 'next' || /\bnext\s+page-numbers\b/i.test(a.class || '')) next.push(href.href);
  }
  return { sitemaps: [] as string[], products: Array.from(new Set(products)), next: Array.from(new Set(next)) };
}

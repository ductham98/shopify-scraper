import type { ShopifyImage, ShopifyOption, ShopifyProduct, ShopifyVariant } from '../types/shopify';

type RecordData = Record<string, unknown>;

export function record(value: unknown): RecordData {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : {};
}

export function list(value: unknown, ...keys: string[]): RecordData[] {
  const entries = Array.isArray(value) ? value : keys.map((key) => record(value)[key]).find(Array.isArray);
  return (entries || []).map(record);
}

export function field(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  return typeof value === 'number' && Number.isFinite(value)
    && (!Number.isInteger(value) || Number.isSafeInteger(value)) ? String(value) : '';
}

function amount(value: unknown): string {
  const text = field(value);
  return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? text : '';
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function imageUrl(value: unknown, baseUrl?: string): string {
  const source = field(value).replace(/^\/\//, 'https://');
  try {
    if (!source) return '';
    const url = new URL(source, baseUrl);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    // Ignore missing or invalid media URLs.
  }
  return '';
}

const descriptionTags = new Set('p div span h1 h2 h3 h4 h5 h6 br hr ul ol li table thead tbody tfoot tr th td b strong i em u s sub sup blockquote pre'.split(' '));

export function hasDescriptionContent(html: string): boolean {
  if (/<img\s/i.test(html)) return true;
  return Boolean(html.replace(/<[^>]*>/g, '').replace(/&(?:nbsp|#160|#xA0);/gi, '').trim());
}

export function descriptionHtml(html: string, baseUrl?: string): string {
  return html
    .replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|iframe)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    .replace(/<\/?[a-z][a-z0-9:-]*(?=\s|\/?>)(?:"[^"]*"|'[^']*'|[^'"<>])*>|</gi, (token) => {
      const tag = /^<(\/?)([a-z][a-z0-9:-]*)/i.exec(token);
      if (!tag) return '&lt;';
      const [, closing, name] = tag;
      const lower = name.toLowerCase();
      if (lower === 'img' && !closing) {
        const attributes = Array.from(token.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g));
        const get = (key: string) => {
          const match = attributes.find((part) => part[1].toLowerCase() === key);
          return match ? (match[2] ?? match[3] ?? match[4]).replace(/&amp;/gi, '&') : '';
        };
        const src = ['data-src', 'data-original', 'data-lazy-src', 'src']
          .map((key) => imageUrl(get(key), baseUrl)).find(Boolean);
        return src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(get('alt'))}">` : '';
      }
      return descriptionTags.has(lower) ? `<${closing}${lower}>` : '';
    });
}

export function normalizeAliExpressProduct(payload: unknown, requestedId: string, requestedCurrency: string): ShopifyProduct {
  const root = record(payload);
  const response = record(root.aliexpress_ds_product_get_response ?? root);
  const result = record(response.result);
  const base = record(result.ae_item_base_info_dto);
  const title = field(base.subject);
  if (!title) throw new Error('Trang công khai AliExpress không có thông tin sản phẩm.');

  const convertedId = field(record(result.product_id_converter_result).main_product_id);
  const returnedId = field(base.product_id);
  const id = [convertedId, returnedId].find((value) => /^[1-9]\d{5,19}$/.test(value)) || requestedId;
  const media = record(result.ae_multimedia_info_dto);
  const images: ShopifyImage[] = [];
  const imagesByUrl = new Map<string, ShopifyImage>();
  const addImage = (url: unknown) => {
    const src = imageUrl(url);
    if (!src) return;
    let image = imagesByUrl.get(src);
    if (!image) {
      const position = images.length + 1;
      image = { id: `${id}-image-${position}`, src, position };
      imagesByUrl.set(src, image);
      images.push(image);
    }
    return image;
  };

  const gallery = Array.isArray(media.image_urls) ? media.image_urls : field(media.image_urls).split(';');
  for (const src of gallery) addImage(src);

  const properties = list(result.ae_item_properties, 'ae_item_property');
  const specs = properties.flatMap((property) => {
    const name = field(property.attr_name);
    const value = field(property.attr_value);
    return name && value ? [[name, value]] : [];
  });
  const vendor = specs.find(([name]) => /^(?:brand(?: name)?|品牌)$/i.test(name))?.[1]
    || field(base.brand_name) || field(record(result.ae_store_info).store_name);
  const detail = descriptionHtml(field(base.detail));
  const specsHtml = specs.length ? `<ul>${specs.map(([name, value]) =>
    `<li><strong>${escapeHtml(name)}</strong> ${escapeHtml(value)}</li>`).join('')}</ul>` : '';

  const skus = list(result.ae_item_sku_info_dtos, 'ae_item_sku_info_d_t_o', 'ae_item_sku_info_dto');
  if (skus.length > 2048) {
    throw new Error('Số biến thể từ AliExpress nằm ngoài giới hạn Shopify (1–2048).');
  }

  const optionNames = new Map<string, string>();
  const skuOptions = skus.map((sku) => {
    const options = new Map<string, string>();
    let image: ShopifyImage | undefined;
    for (const property of list(sku.ae_sku_property_dtos, 'ae_sku_property_d_t_o', 'ae_sku_property_dto')) {
      const name = field(property.sku_property_name);
      const value = field(property.property_value_definition_name) || field(property.sku_property_value);
      const key = field(property.sku_property_id) || name.toLowerCase();
      if (name && value) {
        if (!optionNames.has(key)) optionNames.set(key, name);
        options.set(key, value);
      }
      const propertyImage = addImage(property.sku_image);
      image ??= propertyImage;
    }
    return { options, image };
  });

  const optionGroups = Array.from(optionNames.keys(), (key) => [key]);
  if (optionGroups.length > 3) optionGroups.push(optionGroups.splice(2).flat());
  const options: ShopifyOption[] = optionGroups.map((keys, index) => ({
    name: keys.map((key) => optionNames.get(key)).join(' / '),
    position: index + 1,
    values: [],
  }));
  if (!options.length) options.push({ name: skus.length === 1 ? 'Title' : 'SKU', position: 1, values: [] });

  const packageInfo = record(result.package_info_dto);
  const weight = amount(packageInfo.gross_weight);
  const currency = (field(skus[0]?.currency_code) || field(base.currency_code) || requestedCurrency).toUpperCase();
  const tuples = new Set<string>();
  const variants: ShopifyVariant[] = skus.map((sku, index) => {
    const skuId = field(sku.sku_id) || field(sku.id);
    const skuCode = field(sku.sku_code);
    const skuCurrency = field(sku.currency_code).toUpperCase();
    const price = amount(sku.sku_price);
    if ((skuCurrency && skuCurrency !== currency) || !/^[A-Z]{3}$/.test(currency)) {
      throw new Error('AliExpress trả về tiền tệ không nhất quán giữa các biến thể.');
    }

    const attributes = skuOptions[index];
    const values = optionGroups.length
      ? optionGroups.map((keys) => {
        const values = keys.map((key) => attributes.options.get(key));
        return values.every(Boolean) ? values.join(' / ') : '';
      })
      : [skus.length === 1 ? 'Default Title' : skuCode || skuId];
    const tuple = JSON.stringify(values);
    if (values.some((value) => !value) || tuples.has(tuple)) {
      throw new Error('AliExpress trả về tổ hợp biến thể trùng hoặc thiếu giá trị tùy chọn.');
    }
    tuples.add(tuple);
    values.forEach((value, position) => {
      const target = options[position].values;
      if (!target.includes(value)) target.push(value);
    });

    const stock = amount(sku.sku_available_stock) || amount(sku.ipm_sku_stock);
    const inventory = stock && Number.isSafeInteger(Number(stock))
      ? Number(stock)
      : String(sku.sku_stock) === 'false' ? 0 : undefined;
    const variantId = `${id}-variant-${index + 1}`;
    const image = addImage(sku.sku_image) || attributes.image;
    if (image) (image.variant_ids ??= []).push(variantId);
    return {
      id: variantId,
      title: values.join(' / '),
      position: index + 1,
      sku: skuCode || skuId || null,
      price,
      compare_at_price: null,
      cost_per_item: price || undefined,
      barcode: field(sku.barcode) || null,
      option1: values[0],
      option2: values[1],
      option3: values[2],
      inventory_quantity: inventory,
      ...(weight && { grams: Math.round(Number(weight) * 1000), weight: Number(weight), weight_unit: 'kg' }),
      image_id: image?.id,
      requires_shipping: true,
    };
  });

  return {
    id: `aliexpress-${id}`,
    handle: `aliexpress-${id}`,
    title,
    body_html: detail + specsHtml || null,
    vendor,
    product_type: field(base.category_name),
    tags: [],
    variants,
    options,
    images,
    status: field(base.product_status_type).toLowerCase() === 'onselling' ? 'active' : 'draft',
    _sourceCurrency: currency,
    _aliexpress: { url: `https://www.aliexpress.com/item/${id}.html`, data: result },
  };
}

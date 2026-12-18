import { escapeHtml, field, list, normalizeAliExpressProduct, record } from './aliexpress-product';

export function readAliExpressPageData(html: string): Record<string, unknown>[] {
  const states: Record<string, unknown>[] = [];
  const assignments = /(?:window\.)?(?:runParams|__INIT_DATA__|__NEXT_DATA__|_init_data_)\s*=\s*\{|<script\b[^>]*\btype\s*=\s*["']application\/(?:ld\+)?json["'][^>]*>\s*\{/gi;
  for (const match of Array.from(html.matchAll(assignments))) {
    const start = match.index + match[0].length - 1;
    const scriptEnd = html.indexOf('</script', start);
    const end = scriptEnd === -1 ? html.length : scriptEnd;
    let depth = 0;
    let quoted = false;
    for (let i = start; i < end; i++) {
      const char = html[i];
      if (quoted && char === '\\') i++;
      else if (char === '"') quoted = !quoted;
      else if (!quoted && char === '{') depth++;
      else if (!quoted && char === '}' && --depth === 0) {
        try {
          // Some page templates wrap strict JSON in an object with an unquoted data key.
          const text = html.slice(start, i + 1).replace(/^\{\s*data\s*:/, '{"data":');
          states.push(record(JSON.parse(text)));
        } catch {
          // Ignore JavaScript expressions and malformed blocks.
        }
        break;
      }
    }
  }
  return states;
}

function firstText(...values: unknown[]): string {
  return values.map(field).find(Boolean) || '';
}

function findSections(states: unknown[]) {
  const components: Record<string, unknown>[] = [];
  const schema: Record<string, unknown>[] = [];
  const stack = states.map(record);
  while (stack.length) {
    const node = stack.pop()!;
    if (node.skuModule || node.skuComponent || node.SKU || node.productInfoComponent || node.titleModule || node.PRODUCT_TITLE || node.TITLE) {
      components.push(node);
    }
    if (node['@type'] === 'Product') schema.push(node);
    stack.push(...Object.values(node).flatMap((value) =>
      Array.isArray(value) ? value.filter((entry) => entry && typeof entry === 'object').map(record)
        : value && typeof value === 'object' ? [record(value)] : []));
  }
  const page = components.find((node) => node.skuModule || node.skuComponent || node.SKU) || components[0] || {};
  return { page, structured: schema[0] || {} };
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value == null ? [] : [value];
}

export function extractAliExpressPage(states: unknown[], id: string, rendered: { title?: string; description?: string } = {}) {
  const { page, structured } = findSections(states);
  const info = record(page.productInfoComponent ?? page.titleModule ?? page.PRODUCT_TITLE ?? page.TITLE);
  const gallery = record(page.imageComponent ?? page.imageModule ?? page.HEADER_IMAGE_PC);
  const sku = record(page.skuComponent ?? page.skuModule ?? page.SKU ?? page.skuInfo);
  const prices = record(page.priceComponent ?? page.priceModule ?? page.PRICE);
  const store = record(page.storeComponent ?? page.storeModule ?? page.SHOP_CARD_PC ?? page.STORE);
  const desc = record(page.descriptionComponent ?? page.descriptionModule ?? page.DESC);
  const offers = record(asArray(structured.offers)[0]);
  const title = firstText(info.subject, info.title, info.productTitle, info.text, structured.name, rendered.title);
  const axes = list(sku.productSKUPropertyList ?? sku.skuPropertyList ?? sku.skuProperties);
  const matrix = list(sku.skuPriceList ?? sku.skuList ?? sku.skuPaths ?? sku.skuPrices);
  const titleFromPage = title.trim();
  if (!titleFromPage) throw new Error('AliExpress không cung cấp dữ liệu sản phẩm trên trang công khai.');
  const singlePrice = firstText(offers.price, record(prices.minAmount).value, record(prices.originalPrice).value);
  const singleCurrency = firstText(offers.priceCurrency, record(prices.minAmount).currency, prices.currencyCode);
  const props = new Map<string, Record<string, unknown>>();
  for (const axis of axes) {
    const key = field(axis.skuPropertyId ?? axis.propertyId);
    const name = firstText(axis.skuPropertyName, axis.propertyName);
    for (const v of list(axis.skuPropertyValues ?? axis.propertyValues)) {
      const valueId = firstText(v.propertyValueId, v.propertyValueIdLong, v.skuPropertyValueId);
      props.set(`${key}:${valueId}`, {
        sku_property_id: key,
        sku_property_name: name,
        sku_property_value: firstText(v.propertyValueDisplayName, v.propertyValueName, v.skuPropertyValueName),
        sku_image: v.skuPropertyImagePath ?? v.propertyValueImage,
      });
    }
  }
  const rows = matrix.length ? matrix.map((item) => {
    const val = record(item.skuVal ?? item.priceInfo ?? item);
    const skuId = firstText(item.skuIdStr, item.skuId, item.id);
    const priceInfo = record(record(prices.skuIdStrPriceInfoMap)[skuId] ?? record(prices.skuPriceInfoMap)[skuId]);
    const sale = record(val.skuActivityAmount ?? val.activityAmount ?? val.salePrice ?? priceInfo.salePrice ?? priceInfo.discountPrice);
    const regular = record(val.skuAmount ?? val.amount ?? val.originalPrice ?? priceInfo.originalPrice);
    const localSale = field(priceInfo.salePriceLocal).match(/\|(\d+(?:\.\d+)?)\|/)?.[1];
    const path = firstText(item.skuAttr, item.skuPropIds, item.skuPath, item.path);
    const keys = path.match(/\d+:\d+/g) || [];
    const matched = keys.map((key) => props.get(key)).filter(Boolean);
    if (axes.length && matched.length !== axes.length) {
      throw new Error('Trang trả về SKU thiếu giá trị tùy chọn. Không thể xuất đủ biến thể.');
    }
    return {
      sku_id: skuId,
      sku_code: item.skuCode,
      sku_price: firstText(regular.value, val.price, item.price),
      offer_sale_price: firstText(sale.value, val.salePrice, localSale),
      currency_code: firstText(sale.currency, regular.currency, val.currencyCode, singleCurrency),
      sku_available_stock: val.availQuantity ?? val.inventory ?? item.skuStock,
      sku_stock: val.isAvailable ?? item.salable,
      sku_image: item.skuImage,
      barcode: item.barcode,
      ae_sku_property_dtos: matched,
    };
  }) : !axes.length && singlePrice ? [{ sku_price: singlePrice, currency_code: singleCurrency }] : [];
  const quotedCurrency = firstText(...rows.map((row) => row.currency_code), singleCurrency);
  const currency = /^[a-z]{3}$/i.test(quotedCurrency) ? quotedCurrency : '';

  const description = firstText(desc.descriptionHtml, desc.description, info.description, rendered.description);
  const detail = description || (field(structured.description) ? `<p>${escapeHtml(field(structured.description))}</p>` : '');
  const spec = record(page.specsComponent ?? page.specsModule ?? page.PRODUCT_PROP_PC);
  const specs = list(spec.props ?? spec.productProperties ?? spec.showedProps).map((prop) => ({
    attr_name: firstText(prop.attrName, prop.name),
    attr_value: firstText(prop.attrValue, prop.value),
  }));
  const imgs = [...asArray(gallery.imagePathList ?? gallery.imagePaths ?? gallery.images), ...asArray(structured.image)]
    .map((entry) => firstText(entry, record(entry).url, record(entry).src)).filter(Boolean);
  const result = {
    ae_item_base_info_dto: { subject: title, detail, currency_code: currency },
    ae_item_sku_info_dtos: currency ? rows : rows.map((row) => ({ ...row, sku_price: '', offer_sale_price: '', currency_code: '' })),
    ae_multimedia_info_dto: { image_urls: imgs },
    ae_item_properties: specs,
    ae_store_info: { store_name: firstText(store.storeName, record(structured.brand).name, structured.brand) },
  };
  const product = normalizeAliExpressProduct({ result }, id, currency || 'USD');
  if (!currency) product._sourceCurrency = undefined;
  product._aliexpress = { url: `https://www.aliexpress.com/item/${id}.html`, data: { page, structured } };
  return { product, descriptionUrl: firstText(desc.descriptionUrl, desc.pcDescUrl, desc.descUrl, desc.msiteDescUrl), hasMatrix: matrix.length > 0, hasDescription: Boolean(detail.trim()) };
}

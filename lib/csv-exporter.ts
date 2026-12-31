import { ShopifyProduct, ShopifyCollection, ExportConfig, PriceAdjustment } from '../types/shopify';
import { getHighestExchangeRate } from './currency';
import { calculateAdjustedPrice } from './price-adjustment';

/**
 * Escapes a cell according to standard RFC-4180 CSV specifications.
 */
export function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Normalizes tags from array or string into comma-separated string
 */
function normalizeTags(tags: string | string[], extraTag?: string, extraCollections?: string[]): string {
  let tagList: string[] = [];
  if (Array.isArray(tags)) {
    tagList = tags.map((t) => t.trim()).filter(Boolean);
  } else if (typeof tags === 'string') {
    tagList = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }

  if (extraTag && extraTag.trim()) {
    const cleanExtra = extraTag.trim();
    if (!tagList.includes(cleanExtra)) {
      tagList.push(cleanExtra);
    }
  }

  if (extraCollections && extraCollections.length > 0) {
    for (const col of extraCollections) {
      const cleanCol = col.trim();
      if (cleanCol && !tagList.includes(cleanCol)) {
        tagList.push(cleanCol);
      }
    }
  }

  return tagList.join(', ');
}

/**
 * Calculates adjusted price based on multiplier and exchange rate
 */
function calculatePrice(rawPrice: string | null | undefined, multiplier: number, exchangeRate: number = 1.0, adjustment?: PriceAdjustment): string {
  if (!rawPrice) return '';
  const num = parseFloat(rawPrice);
  if (isNaN(num)) return rawPrice;
  const adjusted = calculateAdjustedPrice(num, multiplier, exchangeRate, adjustment);
  return adjusted.toFixed(2);
}

/**
 * Standard Shopify Product Import CSV headers
 */
export const SHOPIFY_PRODUCT_HEADERS_BASE = [
  'Handle',
  'Title',
  'Body (HTML)',
  'Vendor',
  'Product Category',
  'Type',
  'Tags',
  'Collection',
  'Published',
  'Option1 Name',
  'Option1 Value',
  'Option2 Name',
  'Option2 Value',
  'Option3 Name',
  'Option3 Value',
  'Variant SKU',
  'Variant Grams',
  'Variant Inventory Tracker',
  'Variant Inventory Qty',
  'Variant Inventory Policy',
  'Variant Fulfillment Service',
  'Variant Price',
  'Variant Compare At Price',
  'Variant Requires Shipping',
  'Variant Taxable',
  'Variant Barcode',
  'Image Src',
  'Image Position',
  'Image Alt Text',
  'Gift Card',
  'SEO Title',
  'SEO Description',
  'Google Shopping / Google Product Category',
  'Google Shopping / Gender',
  'Google Shopping / Age Group',
  'Google Shopping / MPN',
  'Google Shopping / Condition',
  'Google Shopping / Custom Product',
  'Google Shopping / Custom Label 0',
  'Google Shopping / Custom Label 1',
  'Google Shopping / Custom Label 2',
  'Google Shopping / Custom Label 3',
  'Google Shopping / Custom Label 4',
  'Variant Image',
  'Variant Weight Unit',
  'Variant Tax Code',
  'Cost per item',
  'Status',
];

/**
 * Converts an array of Shopify products into the official Shopify Product Import CSV format.
 */
export function generateShopifyProductCsv(products: ShopifyProduct[], config: ExportConfig): string {
  const includeCollection = config.includeCollectionColumn !== false;
  
  const headers = includeCollection
    ? SHOPIFY_PRODUCT_HEADERS_BASE
    : SHOPIFY_PRODUCT_HEADERS_BASE.filter((h) => h !== 'Collection');

  const rows: string[][] = [headers];

  for (const product of products) {
    const handle = product.handle || '';
    const title = product.title || '';
    const bodyHtml = product.body_html || '';
    const vendor = config.vendorOverride?.trim() ? config.vendorOverride.trim() : (product.vendor || '');
    const productType = product.product_type || '';
    
    // In Shopify Product CSV import:
    // The "Collection" column ONLY accepts ONE single manual collection name.
    // If multiple collections are comma-separated ("Col A, Col B"), Shopify literally creates
    // a single collection named "Col A, Col B" instead of adding to Col A and Col B!
    // Therefore, if targetCollection is specified, use that; otherwise use the primary/first collection.
    // To ensure products are grouped into all their collections in Shopify, all collections
    // are automatically added to the "Tags" column so Shopify Automated Collections work seamlessly.
    const customCol = config.targetCollection?.trim();
    const collectionVal = customCol
      ? customCol
      : (product.collections && product.collections.length > 0)
        ? String(product.collections[0]).trim()
        : '';

    const effectiveCollections = [
      ...(product.collections || []),
      ...(customCol ? [customCol] : []),
    ];

    const tags = normalizeTags(
      product.tags,
      config.customTag,
      config.autoAddCollectionToTags !== false ? effectiveCollections : undefined
    );
    const published = 'true';
    const status = config.status === 'original' ? (product.status || 'active') : config.status;

    const variants = product.variants && product.variants.length > 0 ? product.variants : [];
    const images = (config.includeImages && product.images && product.images.length > 0) ? product.images : [];

    // Map image_id to image URL for variants
    const imageMap = new Map<string | number, string>();
    for (const img of images) {
      if (img.id && img.src) {
        imageMap.set(img.id, img.src);
      }
    }

    const option1Name = product.options?.[0]?.name || 'Title';
    const option2Name = product.options?.[1]?.name || '';
    const option3Name = product.options?.[2]?.name || '';

    // Total rows for this product is max of variants count, images count, or 1
    const totalProductRows = Math.max(variants.length, images.length, 1);

    for (let i = 0; i < totalProductRows; i++) {
      const isFirstRow = i === 0;
      const variant = variants[i];
      const image = images[i];

      // Option values
      let opt1Val = '';
      let opt2Val = '';
      let opt3Val = '';

      if (variant) {
        opt1Val = variant.option1 || (isFirstRow && variants.length === 1 ? 'Default Title' : '');
        opt2Val = variant.option2 || '';
        opt3Val = variant.option3 || '';
      } else if (isFirstRow) {
        opt1Val = 'Default Title';
      }

      // Variant Image
      let variantImage = '';
      if (variant && variant.image_id && imageMap.has(variant.image_id)) {
        variantImage = imageMap.get(variant.image_id) || '';
      }

      // Variant inventory
      const inventoryQty = variant
        ? (variant.inventory_quantity != null ? String(variant.inventory_quantity) : String(config.defaultInventoryQty))
        : String(config.defaultInventoryQty);

      // Calculate exchange rate for this specific product based on its detected currency
      const productCurrency = product._sourceCurrency || 'USD';
      const targetCurrency = config.targetCurrency || 'USD';
      const productExchangeRate = (config.targetMarket === 'ORIGINAL' || targetCurrency === 'ORIGINAL')
        ? 1.0
        : (productCurrency === targetCurrency)
          ? 1.0
          : (product._exchangeRate && product._exchangeRate > 0)
            ? product._exchangeRate
            : (config.exchangeRate && config.sourceCurrency === productCurrency)
              ? config.exchangeRate
              : getHighestExchangeRate(productCurrency, targetCurrency);

      const price = variant ? calculatePrice(variant.price, config.priceMultiplier, productExchangeRate, config.priceAdjustment) : '';
      let comparePrice = variant ? calculatePrice(variant.compare_at_price, config.priceMultiplier, productExchangeRate, config.priceAdjustment) : '';
      // A compare-at price equal to or below the selling price is no longer a valid discount.
      if (config.priceAdjustment && config.priceAdjustment.value > 0 && comparePrice && price && Number(comparePrice) <= Number(price)) {
        comparePrice = '';
      }

      const row: string[] = [
        handle, // Handle
        isFirstRow ? title : '', // Title
        isFirstRow ? bodyHtml : '', // Body (HTML)
        isFirstRow ? vendor : '', // Vendor
        '', // Product Category
        isFirstRow ? productType : '', // Type
        isFirstRow ? tags : '', // Tags
        ...(includeCollection ? [isFirstRow ? collectionVal : ''] : []), // Collection
        isFirstRow ? published : '', // Published
        isFirstRow ? option1Name : '', // Option1 Name
        variant ? opt1Val : '', // Option1 Value
        isFirstRow ? option2Name : '', // Option2 Name
        variant ? opt2Val : '', // Option2 Value
        isFirstRow ? option3Name : '', // Option3 Name
        variant ? opt3Val : '', // Option3 Value
        variant?.sku || '', // Variant SKU
        variant?.grams != null ? String(variant.grams) : (variant ? '0' : ''), // Variant Grams
        variant ? (variant.inventory_management || 'shopify') : '', // Variant Inventory Tracker
        variant ? inventoryQty : '', // Variant Inventory Qty
        variant ? (variant.inventory_policy || 'deny') : '', // Variant Inventory Policy
        variant ? (variant.fulfillment_service || 'manual') : '', // Variant Fulfillment Service
        price, // Variant Price
        comparePrice, // Variant Compare At Price
        variant ? (variant.requires_shipping === false ? 'FALSE' : 'TRUE') : '', // Variant Requires Shipping
        variant ? (variant.taxable === false ? 'FALSE' : 'TRUE') : '', // Variant Taxable
        variant?.barcode || '', // Variant Barcode
        image?.src || '', // Image Src
        image ? String(i + 1) : '', // Image Position
        image?.alt || '', // Image Alt Text
        'FALSE', // Gift Card
        isFirstRow ? title : '', // SEO Title
        isFirstRow ? (bodyHtml ? bodyHtml.replace(/<[^>]*>?/gm, '').slice(0, 320) : '') : '', // SEO Description
        '', // Google Shopping / Google Product Category
        '', // Google Shopping / Gender
        '', // Google Shopping / Age Group
        '', // Google Shopping / MPN
        '', // Google Shopping / Condition
        '', // Google Shopping / Custom Product
        '', // Google Shopping / Custom Label 0
        '', // Google Shopping / Custom Label 1
        '', // Google Shopping / Custom Label 2
        '', // Google Shopping / Custom Label 3
        '', // Google Shopping / Custom Label 4
        variantImage, // Variant Image
        variant ? (variant.weight_unit || 'g') : '', // Variant Weight Unit
        '', // Variant Tax Code
        variant ? calculatePrice(variant.cost_per_item, 1, productExchangeRate) : '', // Cost per item
        isFirstRow ? status : '', // Status
      ];

      rows.push(row);
    }
  }

  // Generate CSV text with UTF-8 BOM
  const csvContent = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${csvContent}`;
}

/**
 * Standard Collections CSV headers
 */
export const SHOPIFY_COLLECTION_HEADERS = [
  'Handle',
  'Title',
  'Body (HTML)',
  'Sort Order',
  'Products Count',
  'Image Src',
  'Image Alt Text',
  'Published',
  'Updated At',
];

/**
 * Converts an array of Shopify collections into CSV format.
 */
export function generateShopifyCollectionCsv(collections: ShopifyCollection[]): string {
  const rows: string[][] = [SHOPIFY_COLLECTION_HEADERS];

  for (const col of collections) {
    const row: string[] = [
      col.handle || '',
      col.title || '',
      col.body_html || '',
      col.sort_order || 'best-selling',
      col.products_count != null ? String(col.products_count) : '',
      col.image?.src || '',
      col.image?.alt || '',
      col.published_at ? 'TRUE' : 'FALSE',
      col.updated_at || '',
    ];
    rows.push(row);
  }

  const csvContent = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${csvContent}`;
}

/**
 * Generates a Shopify Product CSV specifically for a single collection,
 * assigning this collection to all matching products.
 */
export function generateShopifyProductCsvForCollection(
  products: ShopifyProduct[],
  collectionTitle: string,
  config: ExportConfig
): string {
  const cleanTitle = collectionTitle.trim();
  const lowerTitle = cleanTitle.toLowerCase();

  const matchingProducts = products.filter((p) => {
    if (config.targetCollection?.trim().toLowerCase() === lowerTitle) {
      return true;
    }
    if (!p.collections || p.collections.length === 0) return false;
    return p.collections.some((c) => c.trim().toLowerCase() === lowerTitle);
  });

  const colConfig: ExportConfig = {
    ...config,
    includeCollectionColumn: true,
    targetCollection: cleanTitle,
  };

  return generateShopifyProductCsv(matchingProducts, colConfig);
}

/**
 * Generates Collection - Product Mapping CSV
 */
export function generateCollectionProductMappingCsv(
  collectionTitle: string,
  collectionHandle: string,
  products: ShopifyProduct[]
): string {
  const headers = ['Collection Name', 'Product Handle', 'Product Title', 'Product Vendor'];
  const rows: string[][] = [headers];

  for (const p of products) {
    const colList = p.collections && p.collections.length > 0 ? p.collections : [collectionTitle || 'All'];
    for (const c of colList) {
      rows.push([c, p.handle || '', p.title || '', p.vendor || '']);
    }
  }

  const csvContent = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${csvContent}`;
}

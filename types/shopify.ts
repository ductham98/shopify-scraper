export interface ShopifyImage {
  id?: number | string;
  product_id?: number | string;
  position: number;
  created_at?: string;
  updated_at?: string;
  alt?: string | null;
  width?: number;
  height?: number;
  src: string;
  variant_ids?: (number | string)[];
}

export interface ShopifyOption {
  id?: number | string;
  product_id?: number | string;
  name: string;
  position: number;
  values: string[];
}

export interface ShopifyVariant {
  id?: number | string;
  product_id?: number | string;
  title: string;
  price: string;
  sku: string | null;
  position: number;
  inventory_policy?: string;
  compare_at_price?: string | null;
  fulfillment_service?: string;
  inventory_management?: string | null;
  option1?: string | null;
  option2?: string | null;
  option3?: string | null;
  created_at?: string;
  updated_at?: string;
  taxable?: boolean;
  barcode?: string | null;
  grams?: number;
  image_id?: number | string | null;
  weight?: number;
  weight_unit?: string;
  cost_per_item?: string;
  inventory_quantity?: number;
  requires_shipping?: boolean;
}

export interface ShopifyProduct {
  id: number | string;
  title: string;
  handle: string;
  body_html: string | null;
  published_at?: string | null;
  created_at?: string;
  updated_at?: string;
  vendor: string;
  product_type: string;
  tags: string | string[];
  variants: ShopifyVariant[];
  images: ShopifyImage[];
  options: ShopifyOption[];
  status?: string;
  template_suffix?: string | null;
  collections?: string[];
  _sourceCurrency?: string;
  _targetCurrency?: string;
  _originalPrice?: string;
  _exchangeRate?: number;
}

export interface ShopifyCollection {
  id: number | string;
  handle: string;
  title: string;
  body_html?: string | null;
  updated_at?: string;
  published_at?: string | null;
  sort_order?: string;
  template_suffix?: string | null;
  products_count?: number;
  image?: {
    src: string;
    alt?: string | null;
    width?: number;
    height?: number;
  } | null;
}

export interface ParsedShopifyUrl {
  isValid: boolean;
  rawInput: string;
  baseUrl: string;
  type: 'store' | 'collection';
  collectionHandle?: string;
  errorMessage?: string;
}

export interface PriceAdjustment {
  direction: 'increase' | 'decrease';
  unit: 'amount' | 'percent';
  value: number;
}

export interface ExportConfig {
  status: 'active' | 'draft' | 'original';
  priceMultiplier: number;
  priceAdjustment?: PriceAdjustment;
  customTag: string;
  vendorOverride: string;
  defaultInventoryQty: number;
  includeImages: boolean;
  includeCollectionColumn: boolean;
  autoAddCollectionToTags: boolean;
  targetCollection?: string;
  targetMarket?: string;
  targetCurrency?: string;
  sourceCurrency?: string;
  exchangeRate?: number;
}

export interface CrawlStats {
  totalPages: number;
  totalProducts: number;
  totalVariants: number;
  totalImages: number;
  totalCollections: number;
  startTime: number;
  endTime?: number;
}

export interface FailedUrlItem {
  index: number;
  url: string;
  reason: string;
}

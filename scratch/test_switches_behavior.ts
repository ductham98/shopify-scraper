import { generateShopifyProductCsv } from '../lib/csv-exporter';
import { ShopifyProduct, ExportConfig } from '../types/shopify';

const sampleProducts = [
  {
    id: 1,
    title: 'UK Wool Coat',
    handle: 'uk-wool-coat',
    body_html: '<p>Desc</p>',
    vendor: 'British Co',
    product_type: 'Coat',
    tags: ['outerwear'],
    collections: ['Original UK Winter'],
    _sourceCurrency: 'GBP',
    _targetCurrency: 'USD',
    _originalPrice: '50.00',
    _exchangeRate: 1.34,
    variants: [
      {
        id: 101,
        title: 'M',
        price: '50.00',
        sku: 'UK-M',
      },
    ],
  },
] as unknown as ShopifyProduct[];

// 1. Both switches OFF
const configBothOff: ExportConfig = {
  status: 'active',
  priceMultiplier: 1.0,
  customTag: '',
  vendorOverride: '',
  targetCollection: '',
  targetMarket: 'ORIGINAL',
  targetCurrency: 'ORIGINAL',
  defaultInventoryQty: 100,
  includeImages: false,
  includeCollectionColumn: true,
  autoAddCollectionToTags: true,
};

const csvBothOff = generateShopifyProductCsv(sampleProducts, configBothOff);
console.log('--- 1. Both Switches OFF ---');
console.log(csvBothOff.trim());
if (!csvBothOff.includes('50.00')) {
  throw new Error('Price should remain original 50.00 when auto convert is OFF');
}
if (csvBothOff.includes('67.00')) {
  throw new Error('Price should NOT be converted when auto convert is OFF');
}
if (!csvBothOff.includes('Original UK Winter')) {
  throw new Error('Original collection should be kept when custom collection is OFF');
}

// 2. Both switches ON
const configBothOn: ExportConfig = {
  status: 'active',
  priceMultiplier: 1.0,
  customTag: '',
  vendorOverride: '',
  targetCollection: 'Special Holiday 2026',
  targetMarket: 'US',
  targetCurrency: 'USD',
  defaultInventoryQty: 100,
  includeImages: false,
  includeCollectionColumn: true,
  autoAddCollectionToTags: true,
};

const csvBothOn = generateShopifyProductCsv(sampleProducts, configBothOn);
console.log('\n--- 2. Both Switches ON ---');
console.log(csvBothOn.trim());
if (!csvBothOn.includes('67.00')) {
  throw new Error('Price should be converted (50 * 1.34 = 67.00) when auto convert is ON');
}
if (!csvBothOn.includes('Special Holiday 2026')) {
  throw new Error('Custom collection should be present when custom collection is ON');
}

console.log('\n✅ ALL SWITCH BEHAVIOR TESTS PASSED!');


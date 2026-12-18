import assert from 'node:assert/strict';
import { extractAliExpressPage } from '../lib/aliexpress-page';
import { parseAliExpressDisplayedPrice } from '../lib/aliexpress-rendered';
import { generateShopifyProductCsv } from '../lib/csv-exporter';
import type { ExportConfig } from '../types/shopify';

// 1. Test parseAliExpressDisplayedPrice across currencies
assert.deepEqual(parseAliExpressDisplayedPrice('250.000₫'), { amount: '250000', currency: 'VND' });
assert.deepEqual(parseAliExpressDisplayedPrice('125,000 VNĐ'), { amount: '125000', currency: 'VND' });
assert.deepEqual(parseAliExpressDisplayedPrice('€25.99'), { amount: '25.99', currency: 'EUR' });
assert.deepEqual(parseAliExpressDisplayedPrice('£19.50'), { amount: '19.50', currency: 'GBP' });
assert.deepEqual(parseAliExpressDisplayedPrice('US $12.50'), { amount: '12.50', currency: 'USD' });
assert.deepEqual(parseAliExpressDisplayedPrice('$12.50'), { amount: '12.50', currency: 'USD' });

// 2. Test extractAliExpressPage with VND salePrice fallback (no originalPrice, non-USD)
const sampleState = {
  data: {
    productInfoComponent: { subject: 'Test AliExpress VND Product' },
    imageComponent: { imagePathList: ['https://ae01.alicdn.com/kf/sample.jpg'] },
    descriptionComponent: { descriptionHtml: '<p>Great product</p>' },
    priceComponent: {
      currencyCode: 'VND',
      salePrice: { value: '250000', currency: 'VND' },
    },
    skuComponent: {
      productSKUPropertyList: [
        {
          skuPropertyId: 14,
          skuPropertyName: 'Color',
          skuPropertyValues: [{ propertyValueId: 1, propertyValueDisplayName: 'Black' }],
        },
      ],
      skuPriceList: [
        {
          skuIdStr: '1001',
          skuAttr: '14:1',
          skuVal: { salePrice: { value: '250000', currency: 'VND' }, availQuantity: 10 },
        },
      ],
    },
  },
};

const extracted = extractAliExpressPage([sampleState], '1005013393438304');
assert.equal(extracted.product._sourceCurrency, 'VND');
assert.equal(extracted.product.variants[0].price, '250000');

// 3. Test CSV export converts AliExpress VND product to USD using _exchangeRate
extracted.product._targetCurrency = 'USD';
extracted.product._exchangeRate = 0.00004;

const config: ExportConfig = {
  status: 'active',
  priceMultiplier: 1.0,
  customTag: '',
  vendorOverride: '',
  defaultInventoryQty: 10,
  includeImages: true,
  includeCollectionColumn: true,
  autoAddCollectionToTags: false,
  targetMarket: 'ORIGINAL',
  targetCurrency: 'ORIGINAL',
};

const csv = generateShopifyProductCsv([extracted.product], config);
assert.ok(csv.includes(',10.00,'), `Expected converted USD price 10.00 in CSV, got:\n${csv}`);

console.log('AliExpress non-USD display & USD conversion tests passed!');

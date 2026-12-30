import assert from 'node:assert/strict';
import { parseShopifyUrl } from '../lib/shopify-url';
import { wooBaseUrl } from '../lib/woocommerce-store';

// 1. Store URL
const store = parseShopifyUrl('https://example-woo.com');
assert.equal(store.isValid, true);
assert.equal(store.type, 'store');
assert.equal(store.baseUrl, 'https://example-woo.com');

// 2. WooCommerce single category URL
const cat1 = parseShopifyUrl('https://example-woo.com/product-category/shoes/');
assert.equal(cat1.isValid, true);
assert.equal(cat1.type, 'collection');
assert.equal(cat1.collectionHandle, 'shoes');
assert.equal(cat1.baseUrl, 'https://example-woo.com');

// 3. WooCommerce nested category URL with pagination
const cat2 = parseShopifyUrl('https://example-woo.com/product-category/clothing/hoodies/page/2/');
assert.equal(cat2.isValid, true);
assert.equal(cat2.type, 'collection');
assert.equal(cat2.collectionHandle, 'hoodies');

// 4. wooBaseUrl strips /product-category/... cleanly
assert.equal(wooBaseUrl('https://example-woo.com/product-category/clothing/hoodies/').href, 'https://example-woo.com/');
assert.equal(wooBaseUrl('https://example-woo.com/shop/').href, 'https://example-woo.com/');

console.log('WooCommerce store & category URL parsing tests passed!');

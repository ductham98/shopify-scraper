import { parseProductUrl, checkUnsupportedPlatform } from '../lib/shopify-url';

const testUrls = [
  // 1. Shopify valid product
  'https://allbirds.com/products/mens-tree-runners',
  // 2. Shopify with collection
  'https://gymshark.com/collections/hoodies/products/crest-hoodie-black',
  // 3. Shopee
  'https://shopee.vn/product/123456/78910',
  // 4. Lazada
  'https://www.lazada.vn/products/ao-thun-nam-i12345.html',
  // 5. Tiki
  'https://tiki.vn/dien-thoai-iphone-15-pro-max-chinh-hang-p272445851.html',
  // 6. Amazon
  'https://www.amazon.com/dp/B08N5WRWNW',
  // 7. TikTok
  'https://www.tiktok.com/@shop/video/12345678',
  // 8. AliExpress
  'https://aliexpress.com/item/100500123456.html',
  // 9. Generic non-Shopify without /products/
  'https://example.com/shop/item-abc',
  // 10. Malformed
  'not-a-valid-url',
];

console.log('--- TESTING URL PARSER & CLASSIFIER ---');
testUrls.forEach((url, i) => {
  const parsed = parseProductUrl(url);
  console.log(`\n[#${i + 1}] Input: ${url}`);
  console.log(`  Valid: ${parsed.isValid}`);
  console.log(`  Shopify Pattern: ${parsed.isShopifyPattern}`);
  console.log(`  Unsupported Platform: ${parsed.isUnsupportedPlatform ? `YES (${parsed.unsupportedPlatformName})` : 'NO'}`);
  if (parsed.handle) console.log(`  Handle: ${parsed.handle}`);
  if (parsed.collectionHandle) console.log(`  Collection: ${parsed.collectionHandle}`);
});


import { generateShopifyProductCsv } from '../lib/csv-exporter';
import { ShopifyProduct, ExportConfig } from '../types/shopify';

const sampleProducts = [
  {
    id: 1,
    title: 'Product With Original Collection',
    handle: 'prod-with-original',
    body_html: '<p>Desc</p>',
    vendor: 'Nike',
    product_type: 'Shoes',
    tags: ['sneaker', 'running'],
    collections: ['Original Shoes'],
    variants: [
      {
        id: 101,
        title: '42',
        price: '120.00',
        sku: 'SHOE-42',
      },
    ],
  },
  {
    id: 2,
    title: 'Product Without Collection',
    handle: 'prod-without-col',
    body_html: '<p>Desc 2</p>',
    vendor: 'Adidas',
    product_type: 'Hat',
    tags: ['cap'],
    collections: [],
    variants: [
      {
        id: 201,
        title: 'One Size',
        price: '30.00',
        sku: 'HAT-1',
      },
    ],
  },
] as unknown as ShopifyProduct[];

// TEST CASE 1: With Custom Collection
const configWithCustomCol: ExportConfig = {
  status: 'active',
  priceMultiplier: 1.0,
  customTag: '',
  vendorOverride: '',
  targetCollection: 'Best Sellers 2026',
  defaultInventoryQty: 100,
  includeImages: false,
  includeCollectionColumn: true,
  autoAddCollectionToTags: true,
};

const csvWithCustom = generateShopifyProductCsv(sampleProducts, configWithCustomCol);
console.log('--- TEST 1: CSV With Custom Collection ---');
const linesWithCustom = csvWithCustom.split('\r\n');
const headers = linesWithCustom[0].split(',');
const colIndex = headers.indexOf('Collection');
const tagsIndex = headers.indexOf('Tags');

console.log(`Column 'Collection' index: ${colIndex}, 'Tags' index: ${tagsIndex}`);

for (let i = 1; i < linesWithCustom.length; i++) {
  const line = linesWithCustom[i];
  if (!line.trim()) continue;
  // Parse CSV line simply
  console.log(`Line ${i}: ${line.slice(0, 100)}...`);
  if (!line.includes('Best Sellers 2026')) {
    throw new Error(`Line ${i} does not contain custom collection 'Best Sellers 2026'!`);
  }
}

// TEST CASE 2: Without Custom Collection (empty string) - "k thì bỏ qua"
const configWithoutCustomCol: ExportConfig = {
  status: 'active',
  priceMultiplier: 1.0,
  customTag: '',
  vendorOverride: '',
  targetCollection: '',
  defaultInventoryQty: 100,
  includeImages: false,
  includeCollectionColumn: true,
  autoAddCollectionToTags: true,
};

const csvWithoutCustom = generateShopifyProductCsv(sampleProducts, configWithoutCustomCol);
console.log('\n--- TEST 2: CSV Without Custom Collection ---');
if (!csvWithoutCustom.includes('Original Shoes')) {
  throw new Error('Product 1 should retain original collection!');
}
if (csvWithoutCustom.includes('Best Sellers 2026')) {
  throw new Error('Custom collection should not appear when not configured!');
}

console.log('\n✅ ALL CUSTOM COLLECTION TESTS PASSED!');


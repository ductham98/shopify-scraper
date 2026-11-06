import { fetchLiveWiseRate } from '../lib/currency';
import { generateShopifyProductCsv } from '../lib/csv-exporter';
import { ShopifyProduct, ExportConfig } from '../types/shopify';

async function main() {
  console.log('--- Testing Live Wise Rate Fetching ---');
  
  const cadRate = await fetchLiveWiseRate('CAD', 'USD', 'http://localhost:3000');
  const gbpRate = await fetchLiveWiseRate('GBP', 'USD', 'http://localhost:3000');
  const eurRate = await fetchLiveWiseRate('EUR', 'USD', 'http://localhost:3000');

  console.log(`Live Wise CAD -> USD: ${cadRate}`);
  console.log(`Live Wise GBP -> USD: ${gbpRate}`);
  console.log(`Live Wise EUR -> USD: ${eurRate}`);

  if (cadRate <= 0 || gbpRate <= 0 || eurRate <= 0) {
    throw new Error('Wise rates failed to fetch');
  }

  const sampleProducts = [
    {
      id: 1,
      title: 'Canadian Maple Jacket',
      handle: 'canadian-maple-jacket',
      body_html: '<p>Warm jacket</p>',
      vendor: 'Canada Outfitters',
      product_type: 'Apparel',
      tags: ['jacket', 'warm'],
      collections: ['Jackets'],
      _sourceCurrency: 'CAD',
      _targetCurrency: 'USD',
      _originalPrice: '100.00',
      _exchangeRate: cadRate,
      variants: [
        {
          id: 101,
          product_id: 1,
          title: 'M',
          price: '100.00',
          sku: 'CA-JKT-M',
          position: 1,
          inventory_quantity: 10,
          requires_shipping: true,
          taxable: true,
        },
      ],
      images: [{ id: 1, position: 1, src: 'https://example.com/jacket.jpg' }],
    },
    {
      id: 2,
      title: 'London Wool Coat',
      handle: 'london-wool-coat',
      body_html: '<p>British coat</p>',
      vendor: 'Savile Row',
      product_type: 'Coat',
      tags: ['coat'],
      collections: ['Winter'],
      _sourceCurrency: 'GBP',
      _targetCurrency: 'USD',
      _originalPrice: '50.00',
      _exchangeRate: gbpRate,
      variants: [
        {
          id: 201,
          product_id: 2,
          title: 'L',
          price: '50.00',
          sku: 'UK-COAT-L',
          position: 1,
          inventory_quantity: 5,
          requires_shipping: true,
          taxable: true,
        },
      ],
      images: [{ id: 2, position: 1, src: 'https://example.com/coat.jpg' }],
    },
    {
      id: 3,
      title: 'Parisian Silk Scarf',
      handle: 'parisian-silk-scarf',
      body_html: '<p>Fine silk</p>',
      vendor: 'Maison Paris',
      product_type: 'Accessories',
      tags: ['scarf'],
      collections: ['Accessories'],
      _sourceCurrency: 'EUR',
      _targetCurrency: 'USD',
      _originalPrice: '80.00',
      _exchangeRate: eurRate,
      variants: [
        {
          id: 301,
          product_id: 3,
          title: 'One Size',
          price: '80.00',
          sku: 'FR-SCARF',
          position: 1,
          inventory_quantity: 20,
          requires_shipping: true,
          taxable: true,
        },
      ],
      images: [{ id: 3, position: 1, src: 'https://example.com/scarf.jpg' }],
    },
  ] as unknown as ShopifyProduct[];

  const exportConfig: ExportConfig = {
    status: 'active',
    priceMultiplier: 1.0,
    customTag: '',
    vendorOverride: '',
    autoAddCollectionToTags: true,
    targetMarket: 'US',
    targetCurrency: 'USD',
    defaultInventoryQty: 100,
    includeImages: true,
    includeCollectionColumn: true,
  };

  const csv = generateShopifyProductCsv(sampleProducts, exportConfig);
  const lines = csv.split('\n');
  console.log('\n--- Generated CSV Rows ---');
  for (const line of lines) {
    if (line.includes('canadian-maple-jacket') || line.includes('london-wool-coat') || line.includes('parisian-silk-scarf')) {
      const parts = line.split(',');
      const handle = parts[0];
      const title = parts[1];
      // Find price column
      console.log(`Row: ${handle} | ${title} | Full: ${line.slice(0, 120)}...`);
    }
  }

  // Check expected prices:
  const expectedCadUsd = (100 * cadRate).toFixed(2);
  const expectedGbpUsd = (50 * gbpRate).toFixed(2);
  const expectedEurUsd = (80 * eurRate).toFixed(2);

  console.log(`\nExpected CAD converted: ${expectedCadUsd}`);
  console.log(`Expected GBP converted: ${expectedGbpUsd}`);
  console.log(`Expected EUR converted: ${expectedEurUsd}`);

  if (!csv.includes(expectedCadUsd)) {
    throw new Error(`CSV missing expected CAD price: ${expectedCadUsd}`);
  }
  if (!csv.includes(expectedGbpUsd)) {
    throw new Error(`CSV missing expected GBP price: ${expectedGbpUsd}`);
  }
  if (!csv.includes(expectedEurUsd)) {
    throw new Error(`CSV missing expected EUR price: ${expectedEurUsd}`);
  }

  console.log('\n✅ ALL ASSERTIONS PASSED! Live Wise rate applied dynamically per product in CSV export!');
}

main().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});


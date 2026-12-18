import assert from 'node:assert/strict';
import {
  fetchAliExpressViaRapidApi,
  fetchAliExpressViaScraperApi,
  hasRapidApiCredentials,
  hasScraperApiCredentials,
} from '../lib/aliexpress-third-party';
import { generateShopifyProductCsv } from '../lib/csv-exporter';

async function run() {
  const origFetch = globalThis.fetch;
  const origRapidKey = process.env.RAPIDAPI_KEY;
  const origScraperKey = process.env.SCRAPERAPI_KEY;

  try {
    // 1. Credentials checks
    delete process.env.RAPIDAPI_KEY;
    delete process.env.SCRAPERAPI_KEY;
    assert.equal(hasRapidApiCredentials(), false);
    assert.equal(hasScraperApiCredentials(), false);

    process.env.RAPIDAPI_KEY = 'test-rapid-key';
    process.env.SCRAPERAPI_KEY = 'test-scraper-key';
    assert.equal(hasRapidApiCredentials(), true);
    assert.equal(hasScraperApiCredentials(), true);

    // 2. Test RapidAPI normalization (formatted prices, propMap, desc images, weight)
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      assert.match(url, /aliexpress-datahub\.p\.rapidapi\.com\/item_detail_2\?itemId=1005013393438304/);
      return new Response(
        JSON.stringify({
          result: {
            status: { code: 200 },
            seller: { storeTitle: 'Test Store' },
            package: { grossWeight: '0.45' },
            item: {
              title: 'Wireless Mechanical Keyboard',
              images: ['//ae01.alicdn.com/kf/main.jpg'],
              description: { images: ['//ae01.alicdn.com/kf/desc1.jpg'] },
              properties: { list: [{ name: 'Brand Name', value: 'KeyPro' }] },
              sku: {
                def: { price: '$49.99', currency: 'USD' },
                props: [
                  {
                    pid: 14,
                    name: 'Color',
                    values: [
                      { vid: 1, name: 'Black', image: '//ae01.alicdn.com/kf/black.jpg' },
                      { vid: 2, name: 'White', image: '//ae01.alicdn.com/kf/white.jpg' },
                    ],
                  },
                ],
                base: [
                  {
                    skuId: 'sku-1',
                    propMap: '14:1',
                    price: { originalPrice: { value: '59.99' }, currency: 'USD' },
                    quantity: 15,
                  },
                  {
                    skuId: 'sku-2',
                    propMap: '14:2',
                    price: 'US $64.50',
                    quantity: 8,
                  },
                ],
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const rapidProduct = await fetchAliExpressViaRapidApi('1005013393438304');
    assert.equal(rapidProduct.title, 'Wireless Mechanical Keyboard');
    assert.equal(rapidProduct.vendor, 'KeyPro');
    assert.equal(rapidProduct.variants.length, 2);
    assert.equal(rapidProduct.variants[0].price, '59.99');
    assert.equal(rapidProduct.variants[1].price, '64.50');
    assert.equal(rapidProduct.variants[0].grams, 450);
    assert.match(rapidProduct.body_html || '', /https:\/\/ae01\.alicdn\.com\/kf\/desc1\.jpg/);

    // Verify CSV export works cleanly
    const csv = generateShopifyProductCsv([rapidProduct], {
      status: 'active',
      priceMultiplier: 1.5,
      customTag: 'ali-clone',
      vendorOverride: '',
      defaultInventoryQty: 10,
      includeImages: true,
      includeCollectionColumn: false,
      autoAddCollectionToTags: false,
      targetMarket: 'US',
      targetCurrency: 'USD',
    });
    assert.match(csv, /Wireless Mechanical Keyboard/);
    assert.match(csv, /89\.99/); // 59.99 * 1.5 = 89.985 -> 89.99

    // 3. Test RapidAPI HTTP error detail extraction
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: 'You are not subscribed to this API.' }), { status: 403 })) as typeof fetch;
    await assert.rejects(
      () => fetchAliExpressViaRapidApi('1005013393438304'),
      /RapidAPI lỗi HTTP 403: You are not subscribed to this API\./
    );

    // 4. Test ScraperAPI with &render=true fallback when initial HTML hits anti-bot
    let scraperCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      scraperCalls++;
      if (!url.includes('render=true')) {
        return new Response('<html><script>location="/_____tmd_____/punish"</script></html>', { status: 200 });
      }
      const embedded = {
        titleModule: { subject: 'Rendered AliExpress Product' },
        imageModule: { imagePathList: ['//ae01.alicdn.com/kf/rendered.jpg'] },
        descriptionModule: { descriptionHtml: '<p>Rendered description</p>' },
        skuModule: {
          productSKUPropertyList: [
            {
              skuPropertyId: 14,
              skuPropertyName: 'Color',
              skuPropertyValues: [{ propertyValueId: 1, propertyValueDisplayName: 'Red' }],
            },
          ],
          skuPriceList: [
            {
              skuId: '9001',
              skuAttr: '14:1#Red',
              skuVal: { skuAmount: { value: 25, currency: 'USD' }, availQuantity: 5 },
            },
          ],
        },
      };
      return new Response(`<script>window.runParams = { data: ${JSON.stringify(embedded)} };</script>`, { status: 200 });
    }) as typeof fetch;

    const scraperProduct = await fetchAliExpressViaScraperApi('1005013393438304', 'vi.aliexpress.com');
    assert.equal(scraperCalls, 2);
    assert.equal(scraperProduct.title, 'Rendered AliExpress Product');
    assert.equal(scraperProduct.variants[0].price, '25');
    assert.equal(scraperProduct._sourceCurrency, 'USD');

    console.log('All third-party AliExpress API tests passed!');
  } finally {
    globalThis.fetch = origFetch;
    if (origRapidKey === undefined) delete process.env.RAPIDAPI_KEY;
    else process.env.RAPIDAPI_KEY = origRapidKey;
    if (origScraperKey === undefined) delete process.env.SCRAPERAPI_KEY;
    else process.env.SCRAPERAPI_KEY = origScraperKey;
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

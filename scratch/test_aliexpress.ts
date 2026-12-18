import type { Page, Response } from 'playwright';
import { captureAliExpressDescription, parseAliExpressDisplayedPrice } from '../lib/aliexpress-rendered';
import assert from 'node:assert/strict';
import { extractAliExpressPage, readAliExpressPageData } from '../lib/aliexpress-page';
import { descriptionHtml, hasDescriptionContent, normalizeAliExpressProduct } from '../lib/aliexpress-product';
import { generateShopifyProductCsv } from '../lib/csv-exporter';
import { parseProductUrl } from '../lib/shopify-url';

const id = '1005001234567';
const aliUrl = `https://vi.aliexpress.com/item/${id}.html?currency=VND`;
assert.equal(parseProductUrl(aliUrl).aliExpressProductId, id);
assert.equal(parseProductUrl('https://s.click.aliexpress.com/e/example').isAliExpress, true);
assert.equal(parseProductUrl('https://s.click.aliexpress.com/e/example').aliExpressProductId, undefined);
assert.equal(parseProductUrl(`https://aliexpress.com.example.org/item/${id}.html`).isAliExpress, undefined);
assert.equal(parseProductUrl('https://shop.example/collections/shoes/products/boots').collectionHandle, 'shoes');
assert.equal(parseProductUrl('https://shopee.vn/item/123').isUnsupportedPlatform, true);

const color = (value: string) => ({
  sku_property_id: 14,
  sku_property_name: 'Color',
  sku_property_value: value,
  sku_image: `//example.com/${value.toLowerCase()}.jpg`,
});
const raw = {
  ae_item_base_info_dto: {
    product_id: id,
    subject: 'Trail shoes',
    product_status_type: 'onSelling',
    currency_code: 'USD',
    detail: '<p onclick="unsafe">Trail shoes<script>unsafe</script><img data-src="//example.com/detail.jpg"></p>',
  },
  ae_item_properties: { ae_item_property: [{ attr_name: 'Brand Name', attr_value: 'Example & Co' }] },
  package_info_dto: { gross_weight: '0.35', package_length: 20 },
  ae_multimedia_info_dto: { image_urls: '//example.com/red.jpg;https://example.com/gallery.jpg' },
  ae_item_sku_info_dtos: {
    ae_item_sku_info_d_t_o: [
      { sku_code: 'RED', sku_price: '20', offer_sale_price: '16', sku_available_stock: 0,
        barcode: '00123', ae_sku_property_dtos: { ae_sku_property_d_t_o: [color('Red')] } },
      { sku_code: 'BLUE', sku_price: '20', sku_stock: true, ae_sku_property_dtos: [color('Blue')] },
    ],
  },
};

const product = normalizeAliExpressProduct({ aliexpress_ds_product_get_response: { result: raw } }, id, 'USD');
assert.equal(product.handle, `aliexpress-${id}`);
assert.equal(product.vendor, 'Example & Co');
assert.equal(product.images.length, 3);
assert.equal(product.images[0].id, product.variants[0].image_id);
assert.deepEqual(product.options[0].values, ['Red', 'Blue']);
assert.equal(product.variants[0].inventory_quantity, 0);
assert.equal(product.variants[0].grams, 350);
assert.equal(product._aliexpress?.data.package_info_dto, raw.package_info_dto);
assert.match(product.body_html || '', /https:\/\/example\.com\/detail\.jpg/);
assert.doesNotMatch(product.body_html || '', /unsafe/);

const csv = generateShopifyProductCsv([product], {
  status: 'original',
  priceMultiplier: 2,
  customTag: '',
  vendorOverride: '',
  defaultInventoryQty: 100,
  includeImages: true,
  includeCollectionColumn: true,
  autoAddCollectionToTags: false,
  targetCurrency: 'VND',
  targetMarket: 'VN',
});
const [headers, first, second] = csv.slice(1).split('\r\n').map((row) => row.split(','));
const cell = (row: string[], header: string) => row[headers.indexOf(header)];
assert.equal(cell(first, 'Variant Price'), '40.00');
assert.equal(cell(first, 'Variant Compare At Price'), '');
assert.equal(cell(first, 'Cost per item'), '20.00');
assert.equal(cell(first, 'Variant Barcode'), '00123');
assert.equal(cell(first, 'Variant Image'), 'https://example.com/red.jpg');
assert.equal(cell(second, 'Variant Inventory Qty'), '0');
const embedded = {
  titleModule: { subject: 'Trail shoes' },
  imageModule: { imagePathList: ['//example.com/gallery.jpg'] },
  descriptionModule: { descriptionUrl: '//ae01.alicdn.com/product-description.html', descriptionHtml: '<p>Trail shoes</p>' },
  skuModule: {
    productSKUPropertyList: [
      { skuPropertyId: 14, skuPropertyName: 'Color', skuPropertyValues: [
        { propertyValueId: 1, propertyValueDisplayName: 'Red', skuPropertyImagePath: '//example.com/red.jpg' },
        { propertyValueId: 2, propertyValueDisplayName: 'Blue', skuPropertyImagePath: '//example.com/blue.jpg' },
      ] },
    ],
    skuPriceList: [
      { skuId: '123', skuAttr: '14:1#Red', skuVal: { skuAmount: { value: 20, currency: 'USD' }, skuActivityAmount: { value: 16, currency: 'USD' } } },
      { skuId: '345', skuAttr: '14:2#Blue', skuVal: { skuAmount: { value: 22, currency: 'USD' }, availQuantity: 0 } },
    ],
  },
};
const html = `<script>window.runParams = { data: ${JSON.stringify(embedded)} };</script>`;
const extracted = extractAliExpressPage(readAliExpressPageData(html), id);
assert(extracted.hasMatrix);
assert.equal(extracted.product.variants.length, 2);
assert.deepEqual(extracted.product.variants.map(({ price, option1 }) => [price, option1]), [['20', 'Red'], ['22', 'Blue']]);
assert.equal(extracted.product.images.length, 3);
assert.equal(extracted.product.variants[1].inventory_quantity, 0);
assert.equal(extracted.product.body_html, '<p>Trail shoes</p>');
assert.match(extracted.descriptionUrl, /alicdn/);
const modern = extractAliExpressPage([{ data: { result: {
  PRODUCT_TITLE: { text: 'Trail shoes' },
  HEADER_IMAGE_PC: { imagePathList: ['//example.com/gallery.jpg'] },
  DESC: { pcDescUrl: 'https://pdp.aliexpress-media.com/product/description/pc/example' },
  SKU: {
    skuProperties: embedded.skuModule.productSKUPropertyList,
    skuPaths: [
      { skuIdStr: '12000041323329390', path: '14:1', skuStock: 0 },
      { skuIdStr: '12000041323329391', path: '14:2', skuStock: 12 },
    ],
  },
  PRICE: { skuIdStrPriceInfoMap: {
    '12000041323329390': { originalPrice: { value: 250000, currency: 'VND' }, salePriceLocal: '215.000 ₫|215000|' },
    '12000041323329391': { originalPrice: { value: 260000, currency: 'VND' }, salePriceLocal: '230.000 ₫|230000|' },
  } },
} } }], id);
assert(modern.hasMatrix);
assert.equal(modern.product._sourceCurrency, 'VND');
assert.deepEqual(modern.product.variants.map(({ sku, price, option1 }) => [sku, price, option1]), [
  ['12000041323329390', '250000', 'Red'], ['12000041323329391', '260000', 'Blue'],
]);
assert.match(modern.descriptionUrl, /aliexpress-media/);
const partial = extractAliExpressPage([{ '@type': 'Product', name: 'Partial product', description: 'Description' }], id);
assert.equal(partial.hasMatrix, false);
assert.equal(partial.product.variants.length, 0);
assert.equal(partial.product.body_html, '<p>Description</p>');
assert.throws(() => extractAliExpressPage([], id), /không cung cấp/);
assert.deepEqual(parseAliExpressDisplayedPrice('195.288 ₫'), { amount: '195288', currency: 'VND' });
assert.deepEqual(parseAliExpressDisplayedPrice('US$1,200.45'), { amount: '1200.45', currency: 'USD' });
assert.deepEqual(parseAliExpressDisplayedPrice('1.145,50 €'), { amount: '1145.50', currency: 'EUR' });
assert.deepEqual(parseAliExpressDisplayedPrice('US $20.00'), { amount: '20.00', currency: 'USD' });
assert.equal(parseAliExpressDisplayedPrice('US$8.00 - US$12.00'), undefined);
assert.equal(hasDescriptionContent('<div></div><p>&nbsp;</p>'), false);
assert.equal(
  descriptionHtml('<img src="placeholder.gif" data-src="/details.jpg">', 'https://pdp.aliexpress-media.com/description/desc.htm'),
  '<img src="https://pdp.aliexpress-media.com/details.jpg" alt="">',
);

async function checkDescriptionDocument() {
  let receive: (response: Response) => void = () => assert.fail('Description listener was not registered');
  const page = { on(event: string, callback: typeof receive) {
    assert.equal(event, 'response');
    receive = callback;
  } } as unknown as Page;
  const readDocument = captureAliExpressDescription(page, id);
  const response = (productId: string, body: string) => ({
    url: () => `https://pdp.aliexpress-media.com/product/description/pc/v2/en_US/desc.htm?productId=${productId}`,
    ok: () => true,
    headers: () => ({ 'content-type': 'text/html; charset=UTF-8' }),
    text: async () => body,
  } as unknown as Response);
  receive(response('1005001234568', '<p>Another product</p>'));
  receive(response(id, '<p>Full description</p><img data-src="/details.jpg"><script>unsafe</script>'));
  assert.equal(await readDocument(), '<p>Full description</p><img src="https://pdp.aliexpress-media.com/details.jpg" alt="">');
}

void checkDescriptionDocument().then(() => console.log('AliExpress URL, normalization, description HTML, and Shopify CSV checks passed.'));

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const cache = new Map();
function moduleUrl(path) {
  if (cache.has(path.href)) return cache.get(path.href);
  let js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  js = js.replace(/from ['"]([.][^'"]+)['"]/g, (_, specifier) => `from '${moduleUrl(new URL(specifier + '.ts', path))}'`);
  const url = 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
  cache.set(path.href, url);
  return url;
}
const { normalizeWooProduct, wooPrice } = await import(moduleUrl(new URL('../lib/woocommerce-product.ts', import.meta.url)));
const { generateShopifyProductCsv, generateShopifyProductCsvForCollection } = await import(moduleUrl(new URL('../lib/csv-exporter.ts', import.meta.url)));
const { parsePriceAdjustmentValue, calculateAdjustedPrice } = await import(moduleUrl(new URL('../lib/price-adjustment.ts', import.meta.url)));
const { formatCurrencyPrice } = await import(moduleUrl(new URL('../lib/currency.ts', import.meta.url)));
const { wooBaseUrl, sameWooStore, fetchWoo, readWooProduct } = await import(moduleUrl(new URL('../lib/woocommerce-store.ts', import.meta.url)));
const { detectPlatform, guessPlatformFromUrl } = await import(moduleUrl(new URL('../lib/platform-detector.ts', import.meta.url)));

const makeParent = () => ({
  id: 11, name: 'Dress &amp; Belt', slug: 'dress-belt', type: 'variable', permalink: 'https://store.example/product/dress-belt/',
  description: '<p>Full description</p>', prices: { price: '8990', regular_price: '12000', currency_code: 'USD', currency_minor_unit: 2 },
  images: [{ id: 21, src: 'https://store.example/main.jpg' }], categories: [{ id: 7, slug: 'dresses', name: 'Dresses' }],
  attributes: [{ name: 'Color', has_variations: true, terms: [{ name: 'Black', slug: 'black' }, { name: 'Blue', slug: 'blue' }] }, { name: 'Size', has_variations: true, terms: [{ name: 'Small', slug: 'small' }] }],
  variations: [{ id: 12, attributes: [{ name: 'Color', value: 'black' }, { name: 'Size', value: 'small' }] }, { id: 13, attributes: [{ name: 'Color', value: 'blue' }, { name: 'Size', value: 'small' }] }],
});
const makeDetails = () => [12, 13].map((id) => ({ ...makeParent(), id, parent: 11, sku: `SKU-${id}`, prices: { ...makeParent().prices, price: id === 12 ? '8990' : '9990' }, is_in_stock: id === 12, images: [{ id: id + 20, src: `https://store.example/${id}.jpg` }] }));
const config = { status: 'original', priceMultiplier: 1, customTag: '', vendorOverride: '', defaultInventoryQty: 27, includeImages: true, includeCollectionColumn: true, autoAddCollectionToTags: true, targetCurrency: 'ORIGINAL' };

function csvRows(csv) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"') { if (quoted && csv[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if (c === '\n' && !quoted) { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); rows.push(row); rows[0][0] = rows[0][0].replace(/^\uFEFF/, '');
  return rows;
}

test('minor units: USD, JPY, three decimals and zero; invalid price fails', () => {
  assert.equal(wooPrice('8990', makeParent().prices), '89.90');
  assert.equal(wooPrice('1234', { currency_minor_unit: 0 }), '1234');
  assert.equal(wooPrice('12', { currency_minor_unit: 3 }), '0.012');
  assert.equal(wooPrice('0', makeParent().prices), '0.00');
  assert.throws(() => wooPrice('', makeParent().prices));
});
test('all actual variants retain option labels, prices, SKU, stock and linked images', () => {
  const p = normalizeWooProduct(makeParent(), makeDetails());
  assert.equal(p.title, 'Dress & Belt'); assert.equal(p.handle, 'dress-belt');
  assert.deepEqual(p.variants.map((v) => [v.option1, v.option2, v.price, v.sku]), [['Black', 'Small', '89.90', 'SKU-12'], ['Blue', 'Small', '99.90', 'SKU-13']]);
  assert.equal(p.variants[0].inventory_quantity, undefined); assert.equal(p.variants[1].inventory_quantity, 0);
  assert.equal(p.variants[0].image_id, 32); assert.equal(p.images.length, 3);
});
test('Shopify CSV retains variant prices, compare-at, image, category and configured inventory', () => {
  const rows = csvRows(generateShopifyProductCsv([normalizeWooProduct(makeParent(), makeDetails())], config));
  const index = (name) => rows[0].indexOf(name);
  assert.ok(rows.every((r) => r.length === rows[0].length));
  assert.equal(rows[1][index('Variant Price')], '89.90'); assert.equal(rows[2][index('Variant Price')], '99.90');
  assert.equal(rows[1][index('Variant Compare At Price')], '120.00');
  assert.equal(rows[1][index('Variant Inventory Qty')], '27'); assert.equal(rows[2][index('Variant Inventory Qty')], '0');
  assert.equal(rows[2][index('Variant Image')], 'https://store.example/13.jpg');
  assert.equal(rows[1][index('Collection')], 'Dresses');
});
test('custom pricing supports four modes with decimal values and clamps reductions at zero', () => {
  for (const [direction, unit, value, expected] of [
    ['increase', 'amount', 10.25, 110.25], ['decrease', 'amount', 10.25, 89.75],
    ['increase', 'percent', 20, 120], ['decrease', 'percent', 20, 80],
    ['decrease', 'amount', 120, 0], ['decrease', 'percent', 100, 0],
  ]) {
    assert.equal(calculateAdjustedPrice(100, 1, 1, { direction, unit, value }), expected);
  }
  assert.equal(calculateAdjustedPrice(100, 2, 1.5, { direction:'increase', unit:'amount', value:10 }), 310);
  assert.equal(calculateAdjustedPrice(100, 2, 1.5, { direction:'decrease', unit:'percent', value:10 }), 270);
  assert.equal(calculateAdjustedPrice(19.99, 1, 1, { direction:'increase', unit:'percent', value:10 }), 21.99);
});
test('custom price input allows zero and decimals and rejects invalid prices', () => {
  assert.equal(parsePriceAdjustmentValue('', 'increase','amount'), 0);
  assert.equal(parsePriceAdjustmentValue('12.5','decrease','amount'), 12.5);
  assert.equal(parsePriceAdjustmentValue('100','decrease','percent'), 100);
  for (const invalid of ['-1', 'abc', 'NaN', 'Infinity', '1e3', '1.2.3']) {
    assert.equal(parsePriceAdjustmentValue(invalid,'increase','amount'), null);
  }
  assert.equal(parsePriceAdjustmentValue('100.1','decrease','percent'), null);
  assert.equal(parsePriceAdjustmentValue('150','increase','percent'), 150);
});
test('custom price adjusts all variant CSVs and preview consistently without mutating raw prices or cost', () => {
  const product = normalizeWooProduct(makeParent(), makeDetails());
  product.variants[0].cost_per_item = '20.00';
  product.variants[1].compare_at_price = null;
  const original = JSON.stringify(product);
  const custom = { ...config, targetCurrency:'CAD', priceMultiplier:2, priceAdjustment:{ direction:'increase',unit:'amount',value:5 } };
  product._exchangeRate = 1.5;
  const rows = csvRows(generateShopifyProductCsv([product], custom));
  const index = name => rows[0].indexOf(name);
  assert.equal(rows[1][index('Variant Price')], '274.70');
  assert.equal(rows[2][index('Variant Price')], '304.70');
  assert.equal(rows[1][index('Variant Compare At Price')], '365.00');
  assert.equal(rows[2][index('Variant Compare At Price')], '');
  assert.equal(rows[1][index('Cost per item')], '30.00');
  assert.match(formatCurrencyPrice('89.90','CAD',1.5,2,'USD',custom.priceAdjustment), /274\.70 CAD$/);
  const collection = csvRows(generateShopifyProductCsvForCollection([product],'Dresses',custom));
  assert.equal(collection[1][collection[0].indexOf('Variant Price')], '274.70');
  const decreased = csvRows(generateShopifyProductCsv([product], { ...config, priceAdjustment:{ direction:'decrease',unit:'percent',value:100 }}));
  assert.equal(decreased[1][index('Variant Price')], '0.00');
  assert.equal(decreased[1][index('Variant Compare At Price')], '');
  delete product._exchangeRate;
  assert.equal(JSON.stringify(product), original);
});
test('missing variant data, duplicate combinations, unsupported types/options fail explicitly', () => {
  assert.throws(() => normalizeWooProduct(makeParent(), makeDetails().slice(0, 1)), /13/);
  const p = makeParent(); p.variations[1].attributes = p.variations[0].attributes;
  assert.throws(() => normalizeWooProduct(p, makeDetails()), /trùng/);
  assert.throws(() => normalizeWooProduct({ ...makeParent(), type: 'grouped' }, []), /grouped/);
  const many = makeParent();
  many.attributes.push({ name: 'Material', has_variations: true, terms: [{ name: 'Cotton', slug: 'cotton' }] }, { name: 'Fit', has_variations: true, terms: [{ name: 'Regular', slug: 'regular' }] });
  const normalized = normalizeWooProduct(many, makeDetails());
  assert.equal(normalized.options.length, 3); assert.equal(normalized.options[2].name, 'Material / Fit');
  assert.equal(normalized.variants[0].option3, 'Cotton / Regular');
});
test('simple products use a default variant, no false sale price', () => {
  const parent = { ...makeParent(), type: 'simple', variations: [], attributes: [], prices: { ...makeParent().prices, regular_price: '8990' } };
  const p = normalizeWooProduct(parent);
  assert.equal(p.variants.length, 1); assert.equal(p.variants[0].compare_at_price, null); assert.equal(p.variants[0].option1, 'Default Title');
});
test('Any attribute expands real Woo wildcard combinations using its price and SKU', () => {
  const p = makeParent(); p.variations = [{ id: 12, attributes: [{ name: 'Size', value: 'small' }] }];
  const result = normalizeWooProduct(p, makeDetails());
  assert.deepEqual(result.variants.map((v) => v.option1), ['Black', 'Blue']);
  assert.ok(result.variants.every((v) => v.sku === 'SKU-12' && v.price === '89.90'));
});
test('Woo store URLs preserve WordPress subdirectories', () => {
  for (const input of ['https://store.example/wordpress/product/dress/', 'https://store.example/wordpress/shop/', 'https://store.example/wordpress']) assert.equal(wooBaseUrl(input).href, 'https://store.example/wordpress/');
  assert.throws(() => wooBaseUrl('https://user:secret@store.example'));
});
test('new Woo proxy refuses private network destinations', async () => {
  for (const input of ['http://127.0.0.1', 'http://10.0.0.1', 'http://169.254.169.254', 'http://[::1]']) await assert.rejects(fetchWoo(wooBaseUrl(input), 'products'), /công khai/);
});
test('variation pagination preserves variants past the first 100', async () => {
  const original = globalThis.fetch;
  const parent = makeParent();
  parent.variations = Array.from({ length: 101 }, (_, i) => ({ id: 1000 + i, attributes: [{ name: 'Color', value: 'Black' }, { name: 'Size', value: String(i) }] }));
  const details = parent.variations.map((v) => ({ ...makeDetails()[0], id: v.id }));
  const pages = [];
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/11')) return Response.json(parent);
    pages.push(u.searchParams.get('page'));
    return Response.json(details.slice((Number(u.searchParams.get('page')) - 1) * 100, Number(u.searchParams.get('page')) * 100), { headers: { 'x-wp-totalpages': '2' } });
  };
  try {
    const product = await readWooProduct(new URL('https://8.8.8.8/'), '11');
    assert.equal(product.variants.length, 101); assert.deepEqual(pages, ['1', '2']);
  } finally { globalThis.fetch = original; }
});
test('platform detection recognises Woo while preserving Shopify and BigCommerce', async () => {
  assert.equal(guessPlatformFromUrl('https://store.example/product/dress/'), 'woocommerce');
  const original = globalThis.fetch;
  for (const platform of ['woocommerce', 'shopify', 'bigcommerce']) {
    globalThis.fetch = async (url) => Response.json(url.includes(`/api/${platform}`) ? platform === 'woocommerce' ? { isWooCommerce: true } : platform === 'shopify' ? { products: [] } : { isBigCommerce: true } : {});
    try { assert.equal((await detectPlatform('https://store.example')).platform, platform); }
    finally { globalThis.fetch = original; }
  }
});

const { parseWooHtml, normalizeWooHtml, parseWooDiscovery } = await import(moduleUrl(new URL('../lib/woocommerce-html.ts', import.meta.url)));
const { readWooHtmlProduct } = await import(moduleUrl(new URL('../lib/woocommerce-fallback.ts', import.meta.url)));
function htmlFixture(ajax = false) {
  const row = { variation_id: 12, attributes: { attribute_pa_color: 'black' }, display_price: 89.9, display_regular_price: 120, sku: 'BLACK-12', is_in_stock: true, image: { full_src: 'https://8.8.8.8/black.jpg' } };
  return `<html><body class="woocommerce woocommerce-page postid-11"><meta property="product:price:currency" content="USD"><meta property="product:price:amount" content="89.9"><h1 class="product_title">Dress &amp; Belt</h1><div class="woocommerce-product-gallery"><figure><img data-large_image="https://8.8.8.8/main.jpg" alt="Dress"></figure></div><div id="tab-description"><h2>Description</h2><div><p>Nested body</p></div><p>Last paragraph</p></div><form class="variations_form" data-product_id="11" data-product_variations='${ajax ? 'false' : JSON.stringify([row]).replace(/"/g, '&quot;')}'><label for="pa_color">Color</label><select id="pa_color" name="attribute_pa_color"><option value="">Choose</option><option value="black">Black</option></select></form></body></html>`;
}
test('Woo HTML fallback reads embedded variation JSON, full nested description, labels and images', () => {
  const page = parseWooHtml(htmlFixture(), 'https://8.8.8.8/product/dress/');
  const product = normalizeWooHtml(page);
  assert.equal(product.title, 'Dress & Belt');
  assert.ok(product.body_html.includes('Last paragraph'));
  assert.equal(product.options[0].name, 'Color'); assert.equal(product.variants[0].option1, 'Black');
  assert.equal(product.variants[0].price, '89.90'); assert.equal(product.variants[0].sku, 'BLACK-12');
  assert.equal(product.images.length, 2);
});
test('HTML AJAX fallback verifies each actual option using the public get_variation endpoint', async () => {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    if (!init.body) return new Response(htmlFixture(true));
    requests.push({ url: String(url), body: String(init.body) });
    return Response.json({ variation_id: 12, display_price: 89.9, sku: 'BLACK-12', is_in_stock: true });
  };
  try {
    const product = await readWooHtmlProduct(new URL('https://8.8.8.8/product/dress/'), new URL('https://8.8.8.8/'));
    assert.equal(product.variants[0].price, '89.90'); assert.equal(product.variants[0].option1, 'Black');
    assert.ok(requests[0].url.includes('wc-ajax=get_variation')); assert.ok(requests[0].body.includes('attribute_pa_color=black'));
  } finally { globalThis.fetch = original; }
});
test('REST query fallback works when pretty wp-json routes are disabled', async () => {
  const original = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return String(url).includes('/wp-json/') ? new Response('Not found', { status: 404 }) : Response.json([makeParent()]);
  };
  try {
    const result = await fetchWoo(new URL('https://8.8.8.8/'), 'products');
    assert.equal(result.data[0].id, 11); assert.ok(calls[1].includes('rest_route='));
  } finally { globalThis.fetch = original; }
});
test('discovery follows product sitemaps and custom product permalinks, excluding foreign domains', () => {
  const index = parseWooDiscovery('<sitemapindex><sitemap><loc>https://store.example/product-sitemap.xml</loc></sitemap><sitemap><loc>https://store.example/page-sitemap.xml</loc></sitemap><sitemap><loc>https://evil.example/products.xml</loc></sitemap></sitemapindex>', 'https://store.example/sitemap_index.xml');
  assert.deepEqual(index.sitemaps, ['https://store.example/product-sitemap.xml']);
  const products = parseWooDiscovery('<urlset><url><loc><![CDATA[https://store.example/custom/dress/]]></loc></url></urlset>', 'https://store.example/product-sitemap.xml');
  assert.deepEqual(products.products, ['https://store.example/custom/dress/']);
  const shop = parseWooDiscovery('<a class="woocommerce-LoopProduct-link" href="/product/dress/">Dress</a><a class="next page-numbers" href="/shop/page/2/">Next</a>', 'https://store.example/shop/');
  assert.deepEqual(shop.products, ['https://store.example/product/dress/']); assert.deepEqual(shop.next, ['https://store.example/shop/page/2/']);
});
test('product sitemap archive/shop entries and taxonomy maps are not imported as products', () => {
  const index = parseWooDiscovery('<sitemapindex><sitemap><loc>https://store.example/product_cat-sitemap.xml</loc></sitemap><sitemap><loc>https://store.example/product-sitemap.xml</loc></sitemap></sitemapindex>', 'https://store.example/sitemap_index.xml');
  assert.deepEqual(index.sitemaps, ['https://store.example/product-sitemap.xml']);
  const data = parseWooDiscovery('<urlset><url><loc>https://store.example/shop/</loc></url><url><loc>https://store.example/product/dress/</loc></url></urlset>', 'https://store.example/product-sitemap.xml');
  assert.deepEqual(data.products, ['https://store.example/product/dress/']);
});
test('source variation order resolves overlapping Woo Any attributes without duplicate Shopify tuples', () => {
  const parent = makeParent();
  parent.variations[1].attributes = [{ name: 'Color', value: '' }, { name: 'Size', value: 'small' }];
  const p = normalizeWooProduct(parent, makeDetails());
  assert.deepEqual(p.variants.map((v) => [v.option1, v.price]), [['Black', '89.90'], ['Blue', '99.90']]);
});
test('a visible HTML variation without a price fails rather than dropping it silently', () => {
  const parsed = parseWooHtml(htmlFixture(), 'https://store.example/product/dress/');
  assert.throws(() => normalizeWooHtml(parsed, [{ variation_id: 1 }]), /thiếu giá/);
});
test('sitemap image and video locations are not treated as product pages', () => {
  const data = parseWooDiscovery('<urlset><url><loc>https://store.example/product/dress/</loc><image:image><image:loc>https://store.example/dress.jpg</image:loc></image:image><video:video><video:loc>https://store.example/dress.mp4</video:loc></video:video></url></urlset>', 'https://store.example/product-sitemap.xml');
  assert.deepEqual(data.products, ['https://store.example/product/dress/']);
});
test('canonical www and HTTPS redirects remain in the same store; foreign hosts remain rejected', () => {
  assert.equal(sameWooStore(new URL('http://store.example'), new URL('https://www.store.example')), true);
  assert.equal(sameWooStore(new URL('https://store.example'), new URL('https://store.example.evil.example')), false);
  assert.equal(sameWooStore(new URL('https://store.example'), new URL('https://store.example:9000')), false);
});

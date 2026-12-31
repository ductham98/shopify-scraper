import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const cache = new Map();
function moduleUrl(path) {
  if (cache.has(path.href)) return cache.get(path.href);
  let js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  js = js.replace(/from ['"]([.][^'"]+)['"]/g, (_, specifier) => `from '${moduleUrl(new URL(specifier + '.ts', path))}'`);
  js = js.replace(/from ['"]next\/dist\/compiled\/acorn['"]/g, `from '${pathToFileURL(require.resolve('next/dist/compiled/acorn')).href}'`);
  const url = 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
  cache.set(path.href, url);
  return url;
}
const { extractCustomProduct, parseCustomDiscovery } = await import(moduleUrl(new URL('../lib/custom-html.ts', import.meta.url)));
const { guessPlatformFromUrl } = await import(moduleUrl(new URL('../lib/platform-detector.ts', import.meta.url)));
const { parseShopifyUrl } = await import(moduleUrl(new URL('../lib/shopify-url.ts', import.meta.url)));
const { fondmartPageNumber, sameFondmartListing, nextFondmartPage, fondmartPageUrl, parseFondmartPageRange, canAdvanceFondmartPage, assertFondmartPageProgress } = await import(moduleUrl(new URL('../lib/fondmart-url.ts', import.meta.url)));
const { generateShopifyProductCsv } = await import(moduleUrl(new URL('../lib/csv-exporter.ts', import.meta.url)));
const category = 'https://fondmart.com/women-clothing/tops/';
const product = 'https://fondmart.com/product/example-shirt-f00123456.html';
// Synthetic HTML matching the public labels observed on FondMart; not a captured live response.
const detail = `<h1>Example Shirt</h1><div>Vendor: Test Vendor</div><div>SKU: F00123456</div><div>USD 12.00 /Piece</div>
<div>Color: White<img alt="product - wholesale Example Shirt - White" data-src="https://cdn.example.com/white.jpg"></div>
<div>Size:</div><div>S <span>USD 12.00</span><span>In Stock</span></div><div>M USD 13.50 <span>Temporarily Out of Stock</span></div>
<button>Add to Cart</button><h2>Description</h2><div>Weight: 220g</div><div>Main Composition: Cotton</div>Show more Size Chart More From This Vendor`;
test('FondMart category starts in custom category mode and product avoids Woo classification', () => {
  assert.equal(guessPlatformFromUrl(category), 'custom');
  assert.equal(guessPlatformFromUrl(product), 'custom');
  assert.equal(parseShopifyUrl(category).type, 'collection');
  assert.equal(parseShopifyUrl('https://fondmart.com/').type, 'store');
  assert.equal(guessPlatformFromUrl('https://notfondmart.com/product/test'), 'woocommerce');
});
test('discovery filters nonproduct links, removes tracking and follows actual pagination link', () => {
  const data = parseCustomDiscovery(`<a href="/product/example-shirt-f00123456.html?isCreateVisitInStation=true">Product</a><a href="${product}">Duplicate</a><a href="/women-clothing/dresses/"><img src="/category.jpg"></a><a href="/women-clothing/tops/page/2/">2</a>`, category);
  assert.deepEqual(data.products, [product]);
  assert.deepEqual(data.next, [`${category}page/2/`]);
});
test('SSR without usable pagination href advances via the verified FondMart route up to total pages', () => {
  const html = `<a href="${product}">Product</a><div class="pageNumber-wrap"><a href="javascript:;" class="number-page active">1</a><a href="javascript:;" class="number-page">2</a></div>Total <strong>117</strong> pages`;
  const first = parseCustomDiscovery(html, category);
  assert.deepEqual(first.next, [`${category}page/2/`]);
  assert.deepEqual(first.pagination,{current:1,total:117});
  assert.equal(first.warning,undefined);
  const second = parseCustomDiscovery(html, `${category}page/2/`);
  assert.deepEqual(second.next,[`${category}page/3/`]);
  const last = parseCustomDiscovery(html, `${category}page/117/`);
  assert.deepEqual(last.next,[]);
  assert.equal(last.pagination.current,117);
});
test('FondMart pagination preserves listing filters and ignores cross-category or far-ahead links', () => {
  const html = `<a href="${product}">Product</a><a rel="next" href="/women-clothing/dresses/page/2/">Next</a><a href="/women-clothing/tops/page/99/">99</a>Total 117 pages`;
  const result = parseCustomDiscovery(html, `${category}?minPrice=10&sort=price`);
  assert.deepEqual(result.next,[`${category}page/2/?minPrice=10&sort=price`]);
  assert.equal(sameFondmartListing(new URL(`${category}?sort=price&minPrice=10`),new URL(result.next[0])),true);
  assert.equal(fondmartPageNumber(new URL(result.next[0])),2);
});
test('FondMart empty pages / repeated links halt, overlaps with new products are allowed', () => {
  const first = new Set([product]);
  assert.throws(()=>assertFondmartPageProgress([product],first,2), /đã quét/);
  assert.throws(()=>assertFondmartPageProgress([],first,2), /không trả về sản phẩm/);
  assert.doesNotThrow(()=>assertFondmartPageProgress([product,product.replace('123456','123457')],first,2));
  assert.doesNotThrow(()=>assertFondmartPageProgress([product],new Set(),1));
  const data = parseCustomDiscovery('Total 117 pages', `${category}page/2/`);
  assert.deepEqual(data.next,[]); assert.ok(data.warning);
});
test('FondMart does not invent page count from embedded script or follow a next link beyond last page', () => {
  const data = parseCustomDiscovery(`<a href="${product}">Product</a><script>const label = 'Total 117 pages'</script>`,category);
  assert.deepEqual(data.next,[]);
  const last = parseCustomDiscovery(`<a href="${product}">Product</a><a href="${category}page/118/">Next</a>Total 117 pages`,`${category}page/117/`);
  assert.deepEqual(last.next,[]);
});
test('pagination traverses every announced page without skipping or looping', () => {
  let url = category;
  const pages = [];
  for (let i=1; i<=117; i++) {
    pages.push(url);
    const data = parseCustomDiscovery(`<a href="${product}">Product</a>Total 117 pages`,url);
    assert.equal(data.pagination.current,i);
    url = data.next[0];
  }
  assert.equal(url,undefined); assert.equal(new Set(pages).size,117);
  assert.equal(nextFondmartPage(new URL(`${category}?page=2`)),`${category}page/3/`);
});
test('page range accepts empty and one-sided bounds, rejects invalid ranges', () => {
  assert.deepEqual(parseFondmartPageRange('', ''), { start: 1, end: undefined });
  assert.deepEqual(parseFondmartPageRange('', '10'), { start: 1, end: 10 });
  assert.deepEqual(parseFondmartPageRange('11', ''), { start: 11, end: undefined });
  assert.deepEqual(parseFondmartPageRange('11', '11'), { start: 11, end: 11 });
  for (const [first, last] of [['0','10'], ['-1',''], ['2.5','10'], ['abc','10'], ['1','0'], ['11','10'], ['1','2.5'], ['1','1e3'], ['9007199254740992','']]) {
    assert.equal(parseFondmartPageRange(first, last), null);
  }
});
test('range crawler jumps directly to start and follows discovery through inclusive bounds', () => {
  const input = new URL(`${category}page/8/?sort=price&minPrice=10#products`);
  function crawl(first, last, total = 117) {
    const range = parseFondmartPageRange(first, last);
    let url = fondmartPageUrl(input, range.start);
    const pages = [];
    while (url) {
      const data = parseCustomDiscovery(`<a href="${product}">Product</a>Total ${total} pages`, url);
      pages.push(data.pagination.current);
      assert.equal(new URL(url).search, '?sort=price&minPrice=10');
      assert.equal(new URL(url).hash, '');
      url = canAdvanceFondmartPage(data.pagination.current, range, total) ? data.next[0] : undefined;
    }
    return pages;
  }
  assert.deepEqual(crawl('1','10'), Array.from({length:10}, (_,i)=>i+1));
  assert.deepEqual(crawl('11','20'), Array.from({length:10}, (_,i)=>i+11));
  assert.deepEqual(crawl('11','11'), [11]);
  assert.deepEqual(crawl('115','200'), [115,116,117]);
  assert.deepEqual(crawl('115',''), [115,116,117]);
  assert.deepEqual(crawl('',''), Array.from({length:117}, (_,i)=>i+1));
  assert.equal(fondmartPageUrl(new URL(`${category}?page=11&sort=price`),1), `${category}?sort=price`);
  assert.equal(canAdvanceFondmartPage(20, parseFondmartPageRange('11','20')), false);
});
test('one-color detail retains actual size prices, images and stock without inventing variant SKUs', () => {
  const p = extractCustomProduct(detail, product);
  assert.equal(p.title, 'Example Shirt'); assert.equal(p.id, 'F00123456'); assert.equal(p._currency, 'USD');
  assert.deepEqual(p.variants.map(v => [v.option1,v.option2,v.price,v.inventory_quantity,v.sku]), [['White','S','12.00',undefined,null],['White','M','13.50',0,null]]);
  assert.equal(p.images[0].src, 'https://cdn.example.com/white.jpg');
  const csv = generateShopifyProductCsv([p], {status:'original', priceMultiplier:1,customTag:'',vendorOverride:'',defaultInventoryQty:20,includeImages:true,includeCollectionColumn:true,autoAddCollectionToTags:true,targetCurrency:'ORIGINAL'});
  assert.match(csv,/13\.50/); assert.match(csv,/White/);
});
test('incomplete or multi-color data fails explicitly instead of creating fake variants', () => {
  assert.throws(() => extractCustomProduct(detail.replace('In Stock','Unknown'), product), /tồn kho/);
  assert.throws(() => extractCustomProduct(detail.replace('</div>\n<div>Size:', '<img alt="product - wholesale Example Shirt - Black" src="/black.jpg"></div>\n<div>Size:'), product), /màu/);
  assert.throws(() => extractCustomProduct(detail.replace('M USD 13.50','M EUR 13.50'), product));
});
test('existing generic JSON-LD support remains available', () => {
  const p = extractCustomProduct(`<script type="application/ld+json">{"@type":"Product","name":"Lamp","image":"/lamp.jpg","offers":{"price":"19.00","priceCurrency":"EUR"}}</script>`, 'https://example.com/p/lamp');
  assert.equal(p.title,'Lamp'); assert.equal(p.variants[0].price,'19.00'); assert.equal(p._currency,'EUR');
});

// The actual public Nuxt 2 source uses parameter references, Array(n) + index writes,
// imageList, variantColorGroupInfo and sonSku. This compact fixture preserves that structure.
const nuxtHtml = `<div>USD 12.50 /Piece</div><script>window.__NUXT__=(function(a,b,c,d){d[0]=b;return {data:[{productDetail:{sku:a,title:"Example Shirt",supplier:"Test Vendor",image:b,imageList:d,variantColorGroupInfo:{White:[{sku:a,code:"1",sonSku:"F00123456-1",picture:b,size:"S",actualPrice:12.5,price:15,channelInventory:25}],Black:[{sku:a,code:"2",sonSku:"F00123456-2",picture:c,size:"M",actualPrice:13.75,price:13.75,channelInventory:0}]},descText:[{attributeEnName:"Fabric",attributeValueEnName:"Cotton"}]},navigation:[{name:"Tops"}]}],state:{ignored:makeSomething()}}})("F00123456","https://cdn.example.com/white.jpg","https://cdn.example.com/black.jpg",Array(1));</script>`;
test('Nuxt SSR data resolves original image URLs and every color-specific variant, SKU, price and quantity', () => {
  const p = extractCustomProduct(nuxtHtml, product);
  assert.deepEqual(p.variants.map(v => [v.option1,v.option2,v.sku,v.price,v.inventory_quantity,v.image_id]), [['White','S','F00123456-1','12.50',undefined,1],['Black','M','F00123456-2','13.75',0,2]]);
  assert.equal(p.variants[0].compare_at_price, '15.00'); assert.equal(p.variants[1].compare_at_price, null);
  assert.deepEqual(p.images.map(i=>i.src), ['https://cdn.example.com/white.jpg','https://cdn.example.com/black.jpg']);
  assert.deepEqual(p.collections,['Tops']); assert.match(p.body_html,/Cotton/);
  const csv = generateShopifyProductCsv([p], {status:'original',priceMultiplier:1,customTag:'',vendorOverride:'',defaultInventoryQty:100,includeImages:true,includeCollectionColumn:true,autoAddCollectionToTags:true,targetCurrency:'ORIGINAL'});
  assert.match(csv,/F00123456-2/); assert.match(csv,/13\.75/);
});
test('Nuxt data parser rejects arbitrary calls, missing inventory, duplicate combinations and incorrect product URL', () => {
  assert.throws(() => extractCustomProduct(nuxtHtml.replace('channelInventory:25','channelInventory:evil()'), product), /không được hỗ trợ/);
  assert.throws(() => extractCustomProduct(nuxtHtml.replace('channelInventory:25','channelInventory:null'), product), /tồn kho/);
  assert.throws(() => extractCustomProduct(nuxtHtml.replace('F00123456-2','F00123456-1').replace('code:"2"','code:"1"'), product), /trùng/);
  assert.throws(() => extractCustomProduct(nuxtHtml, product.replace('123456','123457')), /không khớp/);
});
if (process.env.FONDMART_HTML) test('actual downloaded FondMart HTML: F00375644', () => {
  const p = extractCustomProduct(readFileSync(process.env.FONDMART_HTML,'utf8'), 'https://fondmart.com/product/spring-summer-ladies-lace-deep-v-f00375644.html');
  assert.equal(p.id,'F00375644'); assert.equal(p.variants.length,4); assert.equal(p.images.length >= 13,true);
  assert.ok(p.variants.every(v => v.price === '13.33' && v.option1 === 'White' && v.sku.startsWith('F00375644-')));
  console.log('Live source fixture:', p.variants.map(v=>({size:v.option2,price:v.price,sku:v.sku,inventory:v.inventory_quantity})), 'images:',p.images.length);
});

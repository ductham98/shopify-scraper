import assert from 'node:assert/strict';
import { extractCustomProduct, parseCustomDiscovery } from '../lib/custom-html';

// 1. JSON-LD @graph with Product + BreadcrumbList
const graphHtml = `
<html><head>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home" },
        { "@type": "ListItem", "position": 2, "name": "Jackets" },
        { "@type": "ListItem", "position": 3, "name": "Denim Jacket" }
      ]
    },
    {
      "@type": "Product",
      "name": "Denim Jacket",
      "description": "Classic blue denim jacket",
      "sku": "DJ-001",
      "brand": { "@type": "Brand", "name": "CustomBrand" },
      "image": ["/img/jacket-1.jpg", "https://cdn.example.com/jacket-2.jpg"],
      "offers": { "@type": "Offer", "price": "79.50", "priceCurrency": "USD", "availability": "https://schema.org/InStock" }
    }
  ]
}
</script>
</head><body></body></html>`;

const p1 = extractCustomProduct(graphHtml, 'https://custom-store.com/product/denim-jacket');
assert.equal(p1.title, 'Denim Jacket');
assert.equal(p1.vendor, 'CustomBrand');
assert.equal(p1.variants[0].price, '79.50');
assert.equal(p1.images.length, 2);
assert.equal(p1.images[0].src, 'https://custom-store.com/img/jacket-1.jpg');
assert.deepEqual(p1.collections, ['Jackets']);

// 2. OpenGraph / Meta fallback
const ogHtml = `
<html><head>
  <meta property="og:title" content="Minimalist Desk Lamp" />
  <meta property="og:description" content="Warm LED desk lamp" />
  <meta property="og:image" content="https://custom-store.com/lamp.png" />
  <meta property="product:price:amount" content="45.00" />
  <meta property="product:price:currency" content="EUR" />
  <meta property="og:site_name" content="LampCo" />
</head><body></body></html>`;

const p2 = extractCustomProduct(ogHtml, 'https://custom-store.com/items/lamp');
assert.equal(p2.title, 'Minimalist Desk Lamp');
assert.equal(p2.variants[0].price, '45.00');
assert.equal(p2._currency, 'EUR');
assert.equal(p2.vendor, 'LampCo');

// 3. ProductGroup with variants
const groupHtml = `
<html><head>
<script type="application/ld+json">
{
  "@type": "ProductGroup",
  "name": "Cotton Tee",
  "hasVariant": [
    { "@type": "Product", "name": "Small / Black", "sku": "TEE-S", "offers": { "price": "19.99", "priceCurrency": "USD" } },
    { "@type": "Product", "name": "Large / Black", "sku": "TEE-L", "offers": { "price": "21.99", "priceCurrency": "USD" } }
  ]
}
</script>
</head></html>`;

const p3 = extractCustomProduct(groupHtml, 'https://custom-store.com/p/cotton-tee');
assert.equal(p3.variants.length, 2);
assert.equal(p3.variants[1].price, '21.99');

// 4. Discovery: HTML category page + pagination
const catHtml = `
<html><body>
  <a href="/product/item-1"><img src="/1.jpg" />Item 1</a>
  <a href="/p/item-2">Item 2</a>
  <a href="/cart">Cart</a>
  <a href="/category/tees?page=2" rel="next">Next</a>
</body></html>`;
const disc = parseCustomDiscovery(catHtml, 'https://custom-store.com/category/tees');
assert.deepEqual(disc.products, ['https://custom-store.com/product/item-1', 'https://custom-store.com/p/item-2']);
assert.deepEqual(disc.next, ['https://custom-store.com/category/tees?page=2']);

console.log('Custom HTML & discovery tests passed!');

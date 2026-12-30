import { isWooHtml, normalizeWooHtml, parseWooHtml, parseWooDiscovery } from './woocommerce-html';
import { readWooResource, sameWooStore, WooError } from './woocommerce-store';

export async function probeWooHtml(base: URL) {
  const page = await readWooResource(base, { accept: 'text/html', timeout: 10000 });
  if (!isWooHtml(page.text)) throw new WooError('Không phát hiện WooCommerce công khai.');
  return true;
}

export async function readWooHtmlProduct(input: URL, base: URL) {
  if (!sameWooStore(input, base)) throw new WooError('URL sản phẩm phải cùng store.');
  const page = await readWooResource(input, { accept: 'text/html' });
  const parsed = parseWooHtml(page.text, page.url.href);
  if (parsed.variations !== null) return normalizeWooHtml(parsed);
  // Large Woo catalogs omit embedded variations. Ask the same public endpoint used by the product form.
  let combinations: Record<string, string>[] = [{}];
  for (const selector of parsed.selectors) {
    if (!selector.values.length || combinations.length * selector.values.length > 2048) throw new WooError('Không thể kiểm tra đầy đủ tổ hợp biến thể WooCommerce.');
    combinations = combinations.flatMap((combo) => selector.values.map((v) => ({ ...combo, [selector.key]: v.value })));
  }
  const rows: Record<string, any>[] = [];
  const endpoint = new URL(parsed.ajaxUrl || base.href);
  if (!sameWooStore(endpoint, base)) throw new WooError('Endpoint biến thể phải cùng store.');
  endpoint.searchParams.set('wc-ajax', 'get_variation');
  const deadline = Date.now() + 40000;
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(4, combinations.length) }, async () => {
    while (cursor < combinations.length) {
      if (Date.now() > deadline) throw new WooError('Store phản hồi chậm; chưa xác minh hết biến thể.');
      const combo = combinations[cursor++];
      const response = await readWooResource(endpoint, { body: new URLSearchParams({ product_id: String(parsed.parent.id), ...combo }), timeout: Math.max(1000, deadline - Date.now()) });
      const value = JSON.parse(response.text);
      if (value === false) continue; // This combination is explicitly unavailable, not a missing request.
      if (!value || !value.variation_id || value.display_price == null) throw new WooError('Endpoint WooCommerce không trả về dữ liệu biến thể đầy đủ.');
      // Fix the wildcard to this verified combination so each option tuple is exported exactly once.
      rows.push({ ...value, attributes: combo });
    }
  }));
  // One wildcard variation can back several actual option tuples; unique virtual refs preserve each tuple.
  const expanded = rows.map((row, index) => ({ ...row, variation_id: Number(parsed.parent.id) * 100000 + index + 1 }));
  return normalizeWooHtml(parsed, expanded);
}

export async function discoverWooPage(base: URL, path?: string) {
  if (path) {
    const url = new URL(path, base);
    if (!sameWooStore(url, base)) throw new WooError('Sitemap phải cùng store WooCommerce.');
    const page = await readWooResource(url, { accept: 'text/xml,application/xml,text/html', timeout: 15000 });
    return parseWooDiscovery(page.text, page.url.href);
  }
  const candidates = ['sitemap_index.xml', 'wp-sitemap.xml', 'sitemap.xml'].map((path) => new URL(path, base));
  try {
    const robots = await readWooResource(new URL('robots.txt', base), { accept: 'text/plain', timeout: 4000 });
    for (const match of Array.from(robots.text.matchAll(/^Sitemap:\s*(\S+)/gmi))) {
      const url = new URL(match[1], base);
      if (sameWooStore(url, base) && !candidates.some((c) => c.href === url.href)) candidates.unshift(url);
    }
  } catch { /* robots.txt is optional */ }
  try {
    const found = await Promise.any(candidates.slice(0, 5).map(async (url) => {
      const page = await readWooResource(url, { accept: 'text/xml,application/xml', timeout: 8000 });
      if (!/<(?:\w+:)?(?:sitemapindex|urlset)\b/i.test(page.text)) throw new Error('Not XML sitemap');
      return { sitemaps: [page.url.href], products: [], next: [] };
    }));
    return found;
  } catch {
    const shop = new URL('shop/', base);
    const page = await readWooResource(shop, { accept: 'text/html', timeout: 10000 });
    const result = parseWooDiscovery(page.text, shop.href);
    if (!result.products.length) throw new WooError('Store không công bố API, sitemap sản phẩm hoặc danh sách shop đọc được.');
    return result;
  }
}

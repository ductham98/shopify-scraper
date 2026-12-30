import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { normalizeWooProduct, type WooProduct } from './woocommerce-product';

export class WooError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function wooBaseUrl(input: string): URL {
  const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port))) throw new WooError('URL WooCommerce không hợp lệ.');
  url.pathname = url.pathname.split(/\/(?:product|product-category|wp-json)(?:\/|$)/i)[0].replace(/\/shop\/?$/i, '').replace(/\/+$/, '') + '/';
  url.search = '';
  url.hash = '';
  return url;
}

// Treat conventional www and HTTPS canonical redirects as the same storefront.
export function sameWooStore(a: URL, b: URL): boolean {
  return a.hostname.toLowerCase().replace(/^www\./, '') === b.hostname.toLowerCase().replace(/^www\./, '')
    && [a, b].every((url) => ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && (!url.port || ['80', '443'].includes(url.port)));
}

function publicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)));
  }
  // Public IPv6 unicast only; excludes local, mapped IPv4, multicast and link-local ranges.
  return isIP(address) === 6 && /^[23]/.test(address);
}

async function assertPublicUrl(url: URL) {
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port))) throw new WooError('Chỉ hỗ trợ URL HTTP/HTTPS công khai.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((entry) => !publicAddress(entry.address))) throw new WooError('Chỉ hỗ trợ store có địa chỉ IP công khai.');
}

export async function readWooResource(input: URL, options: { body?: URLSearchParams; timeout?: number; accept?: string } = {}) {
  let url = input;
  const signal = AbortSignal.timeout(options.timeout || 18000);
  for (let redirect = 0; redirect < 4; redirect++) {
    await assertPublicUrl(url);
    const response = await fetch(url, { cache: 'no-store', signal, redirect: 'manual',
      method: options.body ? 'POST' : 'GET', body: options.body,
      headers: { Accept: options.accept || 'application/json', ...(options.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new WooError('WooCommerce redirect không hợp lệ.');
      const target = new URL(location, url);
      if (!sameWooStore(target, input) && options.body) throw new WooError('Store chuyển endpoint biến thể sang tên miền khác.');
      url = target;
      continue;
    }
    if (!response.ok) throw new WooError(`WooCommerce HTTP ${response.status}: ${response.status === 429 ? 'Store giới hạn truy cập; hãy tăng thời gian chờ rồi thử lại.' : 'Không đọc được dữ liệu công khai.'}`, response.status);
    if (!response.body) throw new WooError('Store trả về dữ liệu rỗng.');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 8 * 1024 * 1024) throw new WooError('Dữ liệu WooCommerce vượt giới hạn 8 MB.');
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    return { text: Buffer.concat(chunks).toString('utf8'), headers: response.headers, url };
  }
  throw new WooError('WooCommerce redirect quá nhiều lần.');
}

export async function fetchWoo(base: URL, resource: string, query: Record<string, string> = {}) {
  const pretty = new URL(`wp-json/wc/store/v1/${resource}`, base);
  const plain = new URL(base);
  plain.searchParams.set('rest_route', `/wc/store/v1/${resource}`);
  let lastError: unknown;
  for (const url of [pretty, plain]) {
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    try {
      const response = await readWooResource(url);
      const data: unknown = JSON.parse(response.text);
      if (!data || typeof data !== 'object' || ('code' in data && !Array.isArray(data))) throw new WooError('Store API không cung cấp dữ liệu công khai.');
      return { data, totalPages: Number(response.headers.get('x-wp-totalpages')) || 0, total: Number(response.headers.get('x-wp-total')) || 0 };
    } catch (error) {
      if (error instanceof WooError && [429, 403].includes(error.status)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

export async function resolveWooCategoryIds(base: URL, rawCategory: string): Promise<string> {
  const parts = rawCategory.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return '';
  if (parts.every((part) => /^\d+$/.test(part))) return parts.join(',');

  const slugToId = new Map<string, string>();
  let page = 1;
  while (page <= 20) {
    const result = await fetchWoo(base, 'products/categories', { per_page: '100', page: String(page) });
    if (!Array.isArray(result.data)) break;
    for (const item of result.data) {
      if (item && typeof item.id === 'number' && typeof item.slug === 'string') {
        slugToId.set(item.slug.toLowerCase(), String(item.id));
      }
    }
    const hasMore = result.totalPages ? page < result.totalPages : result.data.length === 100;
    if (!hasMore) break;
    page++;
  }

  const resolved = parts
    .map((part) => (/^\d+$/.test(part) ? part : slugToId.get(part.toLowerCase())))
    .filter((id): id is string => Boolean(id));
  if (!resolved.length) {
    throw new WooError('Không tìm thấy danh mục WooCommerce phù hợp.', 404);
  }
  return Array.from(new Set(resolved)).join(',');
}

export async function readWooProduct(base: URL, id?: string, slug?: string) {
  let parent: WooProduct;
  if (id) {
    parent = (await fetchWoo(base, `products/${id}`)).data as WooProduct;
  } else {
    const result = (await fetchWoo(base, 'products', { slug: slug || '', per_page: '1' })).data;
    if (!Array.isArray(result) || !result.length) throw new WooError('Không tìm thấy sản phẩm WooCommerce.', 404);
    parent = result[0];
  }
  if (!parent || !parent.id || !parent.prices) throw new WooError('Dữ liệu sản phẩm WooCommerce không hợp lệ.');
  const details: WooProduct[] = [];
  if (parent.type === 'variable' || parent.variations?.length) {
    let page = 1;
    while (true) {
      const result = await fetchWoo(base, 'products', { type: 'variation', parent: String(parent.id), per_page: '100', page: String(page), orderby: 'id', order: 'asc' });
      if (!Array.isArray(result.data)) throw new WooError('Dữ liệu biến thể WooCommerce không hợp lệ.');
      details.push(...result.data);
      if ((result.totalPages && page >= result.totalPages) || result.data.length < 100) break;
      if (++page > 100) throw new WooError('Sản phẩm có quá nhiều trang biến thể.');
    }
  }
  return normalizeWooProduct(parent, details);
}

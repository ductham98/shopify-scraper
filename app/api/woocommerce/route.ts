import { NextRequest, NextResponse } from 'next/server';
import { fetchWoo, readWooProduct, resolveWooCategoryIds, wooBaseUrl, sameWooStore, WooError } from '../../../lib/woocommerce-store';
import { discoverWooPage, probeWooHtml, readWooHtmlProduct } from '../../../lib/woocommerce-fallback';
import { decodeWooText } from '../../../lib/woocommerce-product';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams;
    const input = query.get('url');
    if (!input) throw new WooError('Thiếu URL store WooCommerce.');
    const base = wooBaseUrl(input);
    const action = query.get('action') || 'probe';
    const page = query.get('page') || '1';
    if (!/^\d+$/.test(page) || Number(page) < 1 || Number(page) > 10000) throw new WooError('Trang không hợp lệ.');
    if (action === 'discover') return NextResponse.json(await discoverWooPage(base, query.get('path') || undefined));
    if (action === 'product') {
      const id = query.get('id') || undefined;
      if (id && !/^\d+$/.test(id)) throw new WooError('ID sản phẩm không hợp lệ.');
      const target = new URL(query.get('productUrl') || input, base);
      if (!sameWooStore(target, base)) throw new WooError('URL sản phẩm phải cùng store.');
      const pathname = target.pathname;
      const slug = query.get('slug') || decodeURIComponent(pathname.replace(/\/+$/, '').split('/').pop() || '');
      if (!id && !slug) throw new WooError('Thiếu ID hoặc slug sản phẩm.');
      if (query.get('source') === 'html') return NextResponse.json({ product: await readWooHtmlProduct(target, base), source: 'html' });
      try {
        return NextResponse.json({ product: await readWooProduct(base, id, slug), source: 'store-api' });
      } catch (error) {
        if (error instanceof WooError && error.status === 429) throw error;
        if (target.pathname === base.pathname) throw error;
        return NextResponse.json({ product: await readWooHtmlProduct(target, base), source: 'html' });
      }
    }
    if (!['probe', 'catalog', 'categories'].includes(action)) throw new WooError('Thao tác không hợp lệ.');
    const params: Record<string, string> = { per_page: action === 'probe' ? '1' : '100', page };
    if (action !== 'categories') {
      params.orderby = 'id'; params.order = 'asc';
      const rawCategory = query.get('category');
      if (action === 'catalog' && rawCategory) {
        params.category = await resolveWooCategoryIds(base, rawCategory);
      }
    }
    if (action === 'probe') {
      try {
        const result = await fetchWoo(base, 'products', { per_page: '1' });
        if (!Array.isArray(result.data) || result.data.some((p) => !p.id || !p.prices)) throw new WooError('Store API không hợp lệ.');
        return NextResponse.json({ isWooCommerce: true, total: result.total, source: 'store-api' });
      } catch (error) {
        if (error instanceof WooError && error.status === 429) throw error;
        await probeWooHtml(base);
        return NextResponse.json({ isWooCommerce: true, source: 'html' });
      }
    }
    const result = await fetchWoo(base, action === 'categories' ? 'products/categories' : 'products', params);
    if (!Array.isArray(result.data) || result.data.some((item) => !item || typeof item.id !== 'number' || typeof item.name !== 'string' || (action !== 'categories' && !item.prices))) throw new WooError('Không tìm thấy WooCommerce Store API hợp lệ.');
    const hasMore = result.totalPages ? Number(page) < result.totalPages : result.data.length === 100;
    if (action === 'categories') return NextResponse.json({ collections: result.data.map((c) => ({ id: c.id, title: decodeWooText(c.name), handle: c.slug, body_html: c.description || '', products_count: c.count, image: c.image ? { src: c.image.src, alt: c.image.alt } : null })), hasMore });
    return NextResponse.json({ products: result.data.map((p) => ({ id: p.id, url: p.permalink, title: decodeWooText(p.name) })), total: result.total, hasMore });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: error instanceof WooError && error.status >= 400 && error.status <= 599 ? error.status : 400 });
  }
}

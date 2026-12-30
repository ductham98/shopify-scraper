import { NextRequest, NextResponse } from 'next/server';
import { isFondmartUrl, fondmartPageNumber, sameFondmartListing } from '../../../lib/fondmart-url';
import {
  CustomScrapeError,
  extractCustomProduct,
  fetchPublicHtml,
  parseCustomDiscovery,
  sameOriginHost,
} from '../../../lib/custom-html';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function discoverCustomStore(base: URL, path?: string) {
  if (path) {
    const target = new URL(path, base);
    if (!sameOriginHost(target, base)) {
      throw new CustomScrapeError('URL khám phá phải cùng tên miền với store.');
    }
    const page = await fetchPublicHtml(target, {
      accept: 'text/xml,application/xml,text/html,*/*',
      timeout: 18000,
    });
    if (isFondmartUrl(target.href) && fondmartPageNumber(target) > 1 &&
        (!sameFondmartListing(target, page.url) || fondmartPageNumber(page.url) !== fondmartPageNumber(target))) {
      throw new CustomScrapeError(`FondMart: Trang ${fondmartPageNumber(target)} chuyển hướng sang trang khác; không thể tiếp tục chính xác.`);
    }
    return parseCustomDiscovery(page.text, page.url.href);
  }

  const origin = new URL(base.origin);
  const candidates = ['sitemap_index.xml', 'sitemap.xml', 'wp-sitemap.xml'].map((p) => new URL(p, origin));

  try {
    const robots = await fetchPublicHtml(new URL('robots.txt', origin), {
      accept: 'text/plain',
      timeout: 5000,
    });
    for (const match of Array.from(robots.text.matchAll(/^Sitemap:\s*(\S+)/gim))) {
      const sitemapUrl = new URL(match[1], origin);
      if (sameOriginHost(sitemapUrl, origin) && !candidates.some((c) => c.href === sitemapUrl.href)) {
        candidates.unshift(sitemapUrl);
      }
    }
  } catch {
    // robots.txt is optional
  }

  try {
    return await Promise.any(
      candidates.slice(0, 5).map(async (url) => {
        const page = await fetchPublicHtml(url, { accept: 'text/xml,application/xml', timeout: 8000 });
        if (!/<(?:\w+:)?(?:sitemapindex|urlset)\b/i.test(page.text)) {
          throw new Error('Not XML sitemap');
        }
        return { sitemaps: [page.url.href], products: [], next: [] };
      })
    );
  } catch {
    // Fallback to scanning links on the provided base URL HTML
    const page = await fetchPublicHtml(base, { accept: 'text/html', timeout: 15000 });
    const discovered = parseCustomDiscovery(page.text, page.url.href);
    if (!discovered.products.length && !discovered.sitemaps.length) {
      throw new CustomScrapeError('Không tìm thấy sitemap.xml hoặc danh sách sản phẩm công khai trên website này.');
    }
    return discovered;
  }
}

export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams;
    const input = query.get('url');
    if (!input) throw new CustomScrapeError('Thiếu tham số url.');

    const normalized = /^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`;
    const base = new URL(normalized);
    const action = query.get('action') || 'discover';

    if (action === 'probe') {
      const discovered = await discoverCustomStore(base);
      const isCustom = Boolean(discovered.sitemaps.length || discovered.products.length);
      return NextResponse.json({
        isCustom,
        hasSitemap: discovered.sitemaps.length > 0,
        productLinks: discovered.products.length,
      });
    }

    if (action === 'discover') {
      const path = query.get('path') || undefined;
      return NextResponse.json(await discoverCustomStore(base, path));
    }

    if (action === 'product') {
      const target = new URL(query.get('productUrl') || input, base);
      if (!sameOriginHost(target, base)) {
        throw new CustomScrapeError('URL sản phẩm phải cùng tên miền với store.');
      }
      const page = await fetchPublicHtml(target, { accept: 'text/html', timeout: 18000 });
      return NextResponse.json({ product: extractCustomProduct(page.text, page.url.href) });
    }

    throw new CustomScrapeError('Thao tác không hợp lệ.');
  } catch (error) {
    const status = error instanceof CustomScrapeError && error.status >= 400 && error.status <= 599 ? error.status : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status }
    );
  }
}

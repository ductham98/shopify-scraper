import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
];

function parseLocUrls(xmlText: string): string[] {
  const matches = xmlText.match(/<loc>(.*?)<\/loc>/gi) || [];
  return matches
    .map((m) =>
      m
        .replace(/<\/?loc>/gi, '')
        .trim()
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&apos;/g, "'")
    )
    .filter(Boolean);
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const baseUrl = searchParams.get('url');
  const type = searchParams.get('type') || 'index';
  const page = parseInt(searchParams.get('page') || '1', 10);

  if (!baseUrl) {
    return NextResponse.json({ error: 'Thiếu tham số url.' }, { status: 400 });
  }

  try {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    let sitemapUrl: string;

    // If url is already a full sitemap link (e.g. from index), fetch directly
    if (baseUrl.includes('xmlsitemap.php?')) {
      sitemapUrl = baseUrl;
    } else if (type === 'index') {
      sitemapUrl = `${cleanBase}/xmlsitemap.php`;
    } else {
      sitemapUrl = `${cleanBase}/xmlsitemap.php?type=${encodeURIComponent(type)}&page=${page}`;
    }

    const ua = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    const res = await fetch(sitemapUrl, {
      method: 'GET',
      headers: {
        'User-Agent': ua,
        'Accept': 'text/xml,application/xml,*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      // If page > 1 and 404, this simply means there are no more pages
      if (page > 1 && res.status === 404) {
        return NextResponse.json({
          urls: [],
          hasMore: false,
          isBigCommerce: true,
        });
      }

      return NextResponse.json(
        { error: `Không thể tải sitemap (HTTP ${res.status}). Có thể không phải BigCommerce store.` },
        { status: res.status }
      );
    }

    const xmlText = await res.text();

    if (!xmlText.includes('<loc>') && !xmlText.includes('<sitemapindex')) {
      return NextResponse.json(
        { error: 'Không tìm thấy sitemap XML hợp lệ. Đây có thể không phải BigCommerce store.' },
        { status: 400 }
      );
    }

    const urls = parseLocUrls(xmlText);
    const hasMore = type !== 'index' && urls.length >= 200;

    let sitemapTypes: string[] = [];
    let productSitemaps: string[] = [];
    let categorySitemaps: string[] = [];

    if (type === 'index') {
      const typeMatches = xmlText.match(/type=([a-z]+)/g) || [];
      sitemapTypes = Array.from(new Set(typeMatches.map((m) => m.replace('type=', ''))));
      productSitemaps = urls.filter((u) => u.includes('type=products'));
      categorySitemaps = urls.filter((u) => u.includes('type=categories'));
    }

    return NextResponse.json({
      urls,
      hasMore,
      sitemapTypes,
      productSitemaps,
      categorySitemaps,
      isBigCommerce: xmlText.includes('bigcommerce.com') || xmlText.includes('xmlsitemap.php'),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `Lỗi: ${msg}` }, { status: 500 });
  }
}

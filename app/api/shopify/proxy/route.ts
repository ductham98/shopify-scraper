import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 30; // 30s timeout for Vercel functions

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
];

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url');

  if (!targetUrl) {
    return NextResponse.json(
      { error: 'Thiếu tham số url mục tiêu để cào dữ liệu.' },
      { status: 400 }
    );
  }

  // Security validation: only allow http/https
  let upstreamUrl: URL;
  try {
    upstreamUrl = new URL(targetUrl);
    if (upstreamUrl.protocol !== 'http:' && upstreamUrl.protocol !== 'https:') {
      return NextResponse.json(
        { error: 'Chỉ hỗ trợ giao thức HTTP hoặc HTTPS.' },
        { status: 400 }
      );
    }
    // Prefer US Shopify Market (USD) when caller has not explicitly set country/currency
    if (!upstreamUrl.searchParams.has('country')) {
      upstreamUrl.searchParams.set('country', 'US');
    }
    if (!upstreamUrl.searchParams.has('currency')) {
      upstreamUrl.searchParams.set('currency', 'USD');
    }
  } catch {
    return NextResponse.json(
      { error: 'URL mục tiêu không đúng định dạng.' },
      { status: 400 }
    );
  }

  const randomUserAgent = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000); // 20s abort

    const response = await fetch(upstreamUrl.href, {
      method: 'GET',
      headers: {
        'User-Agent': randomUserAgent,
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cookie': 'localization=US; cart_currency=USD',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (response.status === 429) {
      return NextResponse.json(
        {
          error: 'Cửa hàng đang giới hạn số lượt truy cập (Rate Limit - HTTP 429). Đang chờ thử lại...',
          rateLimited: true,
        },
        { status: 429 }
      );
    }

    if (response.status === 403) {
      return NextResponse.json(
        {
          error: 'Cửa hàng này chặn truy cập (Cloudflare / Bot Protection - HTTP 403). Store có thể đã ẩn endpoint /products.json.',
          blocked: true,
        },
        { status: 403 }
      );
    }

    if (response.status === 404) {
      return NextResponse.json(
        {
          error: 'Không tìm thấy trang hoặc collection này (HTTP 404).',
          notFound: true,
        },
        { status: 404 }
      );
    }

    if (!response.ok) {
      return NextResponse.json(
        { error: `Lỗi kết nối tới store (Mã phản hồi: ${response.status} ${response.statusText}).` },
        { status: response.status }
      );
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // Sometimes Shopify redirects to login or HTML password page
      const textPreview = await response.text();
      if (textPreview.includes('password') || textPreview.includes('challenge')) {
        return NextResponse.json(
          { error: 'Store này đang được bảo vệ bằng mật khẩu (Password Protected) hoặc yêu cầu xác minh Captcha.' },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: 'Cửa hàng không trả về dữ liệu JSON hợp lệ. Store có thể đã tắt API sản phẩm công khai.' },
        { status: 400 }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Lỗi không xác định khi tải dữ liệu';
    return NextResponse.json(
      { error: `Không thể kết nối đến URL: ${errorMsg}` },
      { status: 500 }
    );
  }
}

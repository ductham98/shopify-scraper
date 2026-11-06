import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 15;

const USER_AGENTS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
];

/**
 * GET /api/currency/wise?source=CAD&target=USD
 * Fetches real-time live exchange rate from Wise (wise.com/rates/live).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const source = (searchParams.get('source') || 'USD').toUpperCase();
  const target = (searchParams.get('target') || 'USD').toUpperCase();

  if (source === target || target === 'ORIGINAL') {
    return NextResponse.json({
      source,
      target,
      rate: 1.0,
      provider: 'Wise',
      time: Date.now(),
    });
  }

  const ua = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

  try {
    const wiseUrl = `https://wise.com/rates/live?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(wiseUrl, {
      method: 'GET',
      headers: {
        'User-Agent': ua,
        'Accept': 'application/json, text/plain, */*',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (typeof data.value === 'number') {
        return NextResponse.json({
          source,
          target,
          rate: data.value,
          time: data.time || Date.now(),
          provider: 'Wise',
        });
      }
    }

    // Fallback to secondary endpoint if Wise /rates/live returns unexpected data
    return NextResponse.json(
      { error: `Wise trả về mã HTTP ${res.status}` },
      { status: res.status }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `Lỗi kết nối Wise API: ${msg}` },
      { status: 500 }
    );
  }
}


import { NextRequest, NextResponse } from 'next/server';
import { chromium } from 'playwright-core';
import chromiumMin from '@sparticuz/chromium-min';
import { extractAliExpressPage, readAliExpressPageData } from '../../../../lib/aliexpress-page';
import { captureAliExpressDescription, readRenderedAliExpressProduct, selectAliExpressUsd } from '../../../../lib/aliexpress-rendered';
import { descriptionHtml, hasDescriptionContent } from '../../../../lib/aliexpress-product';
import { getAliExpressProductId, isAliExpressHost } from '../../../../lib/aliexpress-url';
import { fetchAliExpressProductViaApi, hasAliExpressApiCredentials } from '../../../../lib/aliexpress-api';

import { AliExpressPause, checkAccess } from '../../../../lib/aliexpress-access';

function paused(error: AliExpressPause) {
  return NextResponse.json({ error: error.message, pauseAliExpress: true }, { status: error.status });
}

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 80;

const maxBytes = 5 * 1024 * 1024;

function trustedAsset(url: URL): boolean {
  return url.protocol === 'https:' && !url.username && !url.password && !url.port
    && url.hostname !== 'recom-acs.aliexpress.com'
    && (isAliExpressHost(url.hostname)
      || /(?:^|\.)(?:alicdn\.com|aliexpress-media\.com|aliexpresscdn\.com|alibaba\.com|taobao\.com)$/i.test(url.hostname));
}

async function readPage(url: URL, timeout: number): Promise<string> {
  const response = await fetch(url, {
    headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.8' },
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(timeout),
  });
  checkAccess(response.status, response.headers.get('location') || '');
  if (!response.ok || !response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        text += decoder.decode();
        checkAccess(response.status, '', text);
        return text;
      }
      size += value.byteLength;
      if (size > maxBytes) return '';
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

const DEFAULT_CHROMIUM_PACK_URL =
  'https://github.com/Sparticuz/chromium/releases/download/v158.0.1/chromium-v158.0.1-pack.x64.tar';

async function launchAliExpressBrowser() {
  const wsEndpoint = process.env.BROWSER_WS_ENDPOINT?.trim();
  if (wsEndpoint) {
    return chromium.connectOverCDP(wsEndpoint, { timeout: 15000 });
  }

  const customExecutable = process.env.ALIEXPRESS_CHROMIUM_PATH?.trim();
  if (customExecutable) {
    return chromium.launch({
      headless: true,
      timeout: 10000,
      executablePath: customExecutable,
    });
  }

  const isServerless = Boolean(process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
  if (isServerless) {
    const packUrl = process.env.CHROMIUM_PACK_URL?.trim() || DEFAULT_CHROMIUM_PACK_URL;
    const executablePath = await chromiumMin.executablePath(packUrl);
    return chromium.launch({
      args: chromiumMin.args,
      executablePath,
      headless: true,
      timeout: 20000,
    });
  }

  try {
    return await chromium.launch({
      headless: true,
      timeout: 8000,
    });
  } catch {
    return chromium.launch({
      channel: 'chrome',
      headless: true,
      timeout: 8000,
    });
  }
}

async function renderProduct(url: URL, id: string) {
  const browser = await launchAliExpressBrowser();
  try {
    const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' });
    await context.route('**/*', (route) => {
      const target = new URL(route.request().url());
      return trustedAsset(target) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const readDescriptionDocument = captureAliExpressDescription(page, id);
    const navigation = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 9000 });
    const landed = new URL(page.url());
    checkAccess(navigation?.status() || 0, landed.pathname);
    if (await page.locator('#J_MIDDLEWARE_FRAME_WIDGET').count()) {
      throw new AliExpressPause(403);
    }
    if (getAliExpressProductId(landed) !== id) {
      throw new Error('AliExpress chuyển hướng khỏi trang sản phẩm công khai.');
    }
    await selectAliExpressUsd(page);
    return await readRenderedAliExpressProduct(page, id, readDescriptionDocument);
  } finally {
    await browser.close();
  }
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id') || '';
  if (!/^[1-9]\d{5,19}$/.test(id)) {
    return NextResponse.json({ error: 'Mã sản phẩm AliExpress không hợp lệ.' }, { status: 400 });
  }
  const requestedHost = request.nextUrl.searchParams.get('host') || '';
  const host = /^(?:(?:www|[a-z]{2})\.aliexpress\.com|(?:www\.)?aliexpress\.us)$/i.test(requestedHost)
    ? requestedHost : 'www.aliexpress.com';
  const url = new URL(`https://${host}/item/${id}.html`);

  // Priority 1: Official AliExpress Open Platform API (no anti-bot verify, no end-user account needed, returns USD regular price)
  if (hasAliExpressApiCredentials()) {
    try {
      const apiProduct = await fetchAliExpressProductViaApi(id);
      if (apiProduct._aliexpress) apiProduct._aliexpress.url = url.href;
      return NextResponse.json({ product: apiProduct });
    } catch (apiError) {
      if (apiError instanceof AliExpressPause) return paused(apiError);
      const msg = apiError instanceof Error ? apiError.message : 'Lỗi kết nối AliExpress Open Platform API.';
      return NextResponse.json({ error: msg }, { status: 422 });
    }
  }

  let raw = '';
  try {
    raw = await readPage(url, 4500);
  } catch (error) {
    if (error instanceof AliExpressPause) return paused(error);
  }
  let product;
  try {
    const embedded = extractAliExpressPage(readAliExpressPageData(raw), id);
    const { descriptionUrl } = embedded;
    let hasDescription = embedded.hasDescription && !descriptionUrl;
    if (descriptionUrl) {
      const detailUrl = new URL(descriptionUrl.replace(/&amp;/gi, '&'), url);
      if (trustedAsset(detailUrl)) {
        const detail = descriptionHtml(await readPage(detailUrl, 2500), detailUrl.href);
        if (hasDescriptionContent(detail)) {
          embedded.product.body_html = detail + (embedded.product.body_html || '');
          hasDescription = true;
        }
      }
    }
    if (missingFields(embedded.product, embedded.hasMatrix, hasDescription).length === 0) {
      product = embedded.product;
    }
  } catch (error) {
    if (error instanceof AliExpressPause) return paused(error);
    // Pages whose initial HTML has no complete data need to be rendered.
  }

  if (!product) {
    try {
      const startedAt = Date.now();
      const rendered = await renderProduct(url, id).catch((error: unknown) => {
        // Retry a short browser timeout, such as a slow initial render.
        if (error instanceof Error && error.name === 'TimeoutError' && Date.now() - startedAt < 12000) {
          return renderProduct(url, id);
        }
        throw error;
      });
      const missing = missingFields(rendered.product, rendered.hasMatrix, rendered.hasDescription);
      if (missing.length) throw new Error(`Trang công khai chưa cung cấp đủ ${missing.join(', ')}. Sản phẩm chưa được đưa vào CSV.`);
      product = rendered.product;
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      if (error instanceof AliExpressPause) return paused(error);
      if (reason.startsWith('AliExpress yêu cầu xác minh')) return paused(new AliExpressPause(403));
      const message = reason.includes("Executable doesn't exist")
        ? 'Chưa cài Chromium. Chạy npx playwright install chromium trên máy chủ.'
        : reason.startsWith('Trang') || reason.startsWith('Không') || reason.startsWith('AliExpress')
          ? reason
          : 'Không đọc được đầy đủ dữ liệu trang sản phẩm AliExpress công khai. Kiểm tra lại link hoặc thử lại sau.';
      return NextResponse.json({ error: message }, { status: 422 });
    }
  }
  if (product._aliexpress) product._aliexpress.url = url.href;
  return NextResponse.json({ product });
}

function missingFields(product: NonNullable<Awaited<ReturnType<typeof renderProduct>>['product']>, hasMatrix: boolean, hasDescription: boolean) {
  return [
    ...(!hasMatrix || !product.variants.length ? ['biến thể'] : []),
    ...(!product._sourceCurrency || !/^[A-Z]{3}$/.test(product._sourceCurrency) || product.variants.some((variant) => !variant.price) ? ['giá theo biến thể'] : []),
    ...(!product.images.length ? ['ảnh sản phẩm'] : []),
    ...(!hasDescription || !product.body_html ? ['mô tả'] : []),
  ];
}

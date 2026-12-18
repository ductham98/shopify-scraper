import { NextRequest, NextResponse } from 'next/server';
import { chromium } from 'playwright-core';
import chromiumMin from '@sparticuz/chromium-min';
import { extractAliExpressPage, readAliExpressPageData } from '../../../../lib/aliexpress-page';
import { captureAliExpressDescription, readRenderedAliExpressProduct, selectAliExpressUsd } from '../../../../lib/aliexpress-rendered';
import { descriptionHtml, hasDescriptionContent } from '../../../../lib/aliexpress-product';
import { getAliExpressProductId, isAliExpressHost } from '../../../../lib/aliexpress-url';
import { fetchAliExpressProductViaApi, hasAliExpressApiCredentials } from '../../../../lib/aliexpress-api';
import {
  fetchAliExpressViaRapidApi,
  fetchAliExpressViaScraperApi,
  hasRapidApiCredentials,
  hasScraperApiCredentials,
} from '../../../../lib/aliexpress-third-party';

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
  if (!response.ok || !response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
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

  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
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
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 9000 });
    const landed = new URL(page.url());
    if (landed.pathname.includes('/_____tmd_____/')) {
      throw new Error('AliExpress yêu cầu xác minh trước khi hiển thị sản phẩm.');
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

  const apiProviders: Array<{ enabled: boolean; name: string; run: () => Promise<Awaited<ReturnType<typeof fetchAliExpressProductViaApi>>> }> = [
    {
      enabled: hasAliExpressApiCredentials(),
      name: 'AliExpress Open Platform API',
      run: () => fetchAliExpressProductViaApi(id),
    },
    {
      enabled: hasRapidApiCredentials(),
      name: 'RapidAPI',
      run: () => fetchAliExpressViaRapidApi(id),
    },
    {
      enabled: hasScraperApiCredentials(),
      name: 'ScraperAPI',
      run: () => fetchAliExpressViaScraperApi(id, host),
    },
  ];

  const enabledProviders = apiProviders.filter((provider) => provider.enabled);
  if (enabledProviders.length > 0) {
    const errors: string[] = [];
    for (const provider of enabledProviders) {
      try {
        const apiProduct = await provider.run();
        if (apiProduct._aliexpress) apiProduct._aliexpress.url = url.href;
        return NextResponse.json({ product: apiProduct });
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Lỗi kết nối ${provider.name}.`;
        errors.push(msg);
      }
    }
    return NextResponse.json({ error: errors.join(' | ') }, { status: 422 });
  }

  const raw = await readPage(url, 4500).catch(() => '');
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
  } catch {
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

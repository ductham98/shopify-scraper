import type { Page, Response } from 'playwright-core';
import { descriptionHtml, hasDescriptionContent, normalizeAliExpressProduct } from './aliexpress-product';

const titleSelector = 'h1[data-pl="product-title"], h1[class*="title--"], [data-pl="product-title"] h1';
const axisSelector = '[class*="sku-item--property--"]';
const valueSelector = '[class*="sku-item--skus--"] > *';
const currentPrice = '[class*="price-default--current--"], [data-pl="product-price"]';
const descriptionSelector = '[class*="description--wrap--"], #product-description';
const localeSelector = '[aria-label*="country, region or language"], [class*="ship-to--menuItem"]';

export async function selectAliExpressUsd(page: Page): Promise<boolean> {
  const header = page.locator(localeSelector).first();
  const activeCurrency = await header.innerText({ timeout: 5000 }).catch(() => '');
  if (/\bUSD\b/i.test(activeCurrency)) return true;

  try {
    await header.click({ timeout: 2500 });
    const settings = page.locator('[class*="es--wrap--"]').filter({ has: page.locator('[class*="es--saveBtn--"]') }).first();
    const currency = settings.getByRole('combobox').last();
    await currency.click({ timeout: 2500 });
    await settings.getByRole('option', { name: /^USD\b/i }).first().click({ timeout: 2500 });
    await settings.locator('[class*="es--saveBtn--"]').first().click({ timeout: 2500 });
    await page.locator(localeSelector).filter({ hasText: /\bUSD\b/i }).first().waitFor({ timeout: 7000 });
    return true;
  } catch {
    // Best-effort: if AliExpress does not allow switching to USD, keep the displayed currency and convert to USD later.
    return false;
  }
}

export function captureAliExpressDescription(page: Page, id: string) {
  const documents: Promise<string>[] = [];
  const onResponse = (response: Response) => {
    const url = new URL(response.url());
    if (url.protocol !== 'https:' || url.hostname !== 'pdp.aliexpress-media.com'
      || !/^\/product\/description\/(?:pc|msite)\/(?:[^/]+\/)+desc\.html?$/i.test(url.pathname)
      || url.searchParams.get('productId') !== id || !response.ok()) return;
    const headers = response.headers();
    if (!headers['content-type']?.includes('text/html') || Number(headers['content-length']) > 5 * 1024 * 1024) return;
    documents.push(response.text().then((html) => html.length <= 5 * 1024 * 1024
      ? descriptionHtml(html, url.href) : '').catch(() => ''));
  };
  page.on('response', onResponse);
  return async () => {
    const sources = await Promise.race([
      Promise.all(documents),
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 650)),
    ]);
    return sources.find(hasDescriptionContent) || '';
  };
}

export function parseAliExpressDisplayedPrice(text: string, knownCurrency = '') {
  const currency = text.match(/\b(USD|VND|EUR|GBP|CAD|AUD|JPY|KRW|BRL|MXN|SGD|HKD|NZD|THB|IDR|MYR|PHP|CNY|RMB)\b/i)?.[1]
    ?.toUpperCase().replace('RMB', 'CNY')
    || (/VNĐ/i.test(text) ? 'VND' : '')
    || (/\bUS\s*\$/.test(text) ? 'USD' : '')
    || ([
      ['₫', 'VND'], ['€', 'EUR'], ['£', 'GBP'], ['CA$', 'CAD'], ['AU$', 'AUD'],
      ['NZ$', 'NZD'], ['HK$', 'HKD'], ['R$', 'BRL'], ['₩', 'KRW'],
      ['CN¥', 'CNY'], ['¥', 'JPY'], ['₱', 'PHP'], ['฿', 'THB'],
    ].find(([symbol]) => text.includes(symbol))?.[1])
    || (/\bS\s*\$/.test(text) ? 'SGD' : '')
    || (text.includes('$') ? (knownCurrency || 'USD') : knownCurrency);
  const amounts = text.match(/\d(?:[\d.,\s\u00a0\u202f]*\d)?/g) || [];
  if (!currency || amounts.length !== 1 || /[-–—]/.test(text)) return;
  let amount = amounts[0].replace(/\s/g, '');
  if (/[,\.]\d{1,2}$/.test(amount)) {
    const decimal = amount.slice(-3).search(/[,.]/);
    const boundary = amount.length - 3 + decimal;
    amount = amount.slice(0, boundary).replace(/\D/g, '') + '.' + amount.slice(boundary + 1);
  } else {
    amount = amount.replace(/[,.]/g, '');
  }
  if (/^\d+(?:\.\d+)?$/.test(amount)) return { amount, currency };
}

function originalGalleryUrl(src: string) {
  return src.replace(/(\.(?:jpe?g|png|webp))_\d+x\d+(?:q\d+)?\.[a-z]+(?:_\.[a-z]+)?(?=[?#]|$)/i, '$1');
}

export async function readRenderedAliExpressProduct(page: Page, id: string, readDescriptionDocument = async () => '') {
  const title = (await page.locator(titleSelector).first().textContent({ timeout: 6000 }))?.trim();
  if (!title) throw new Error('Không đọc được tên sản phẩm công khai.');
  const axes = page.locator(axisSelector);
  const axisCount = await axes.count();
  const rawRows: { sku_price: string; currency_code: string; sku_available_stock?: string; ae_sku_property_dtos: Record<string, unknown>[] }[] = [];
  const deadline = Date.now() + 47500;

  const pageFields = await page.evaluate(() => {
    const gallery = Array.from(document.querySelectorAll('[class*="slider--img--"], [class*="magnifier--image--"]')).flatMap((el) => {
      const inline = getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1];
      const img = el instanceof HTMLImageElement ? el : el.querySelector('img');
      return [inline, img?.currentSrc || img?.src].filter((value): value is string => Boolean(value));
    });
    const specs = Array.from(document.querySelectorAll('[class*="specification--prop--"]')).flatMap((el) => {
      const [name, value] = Array.from(el.children, (child) => child.textContent?.trim() || '');
      return name && value ? [{ attr_name: name, attr_value: value }] : [];
    });
    return { gallery, specs, currency: document.querySelector('meta[property="product:price:currency"], meta[itemprop="priceCurrency"]')?.getAttribute('content') || '',
      vendor: document.querySelector('[class*="shop-header--storeName--"], [class*="store-header--storeName--"]')?.textContent?.trim() || '' };
  });
  const headerCurrency = await page.locator(localeSelector).first().textContent({ timeout: 500 }).catch(() => '');
  const currentCurrency = /\bUSD\b/i.test(headerCurrency || '') ? 'USD' : pageFields.currency;

  async function visit(axis: number, properties: Record<string, unknown>[]) {
    if (Date.now() > deadline || rawRows.length >= 2048) throw new Error('Không thể kiểm tra hết biến thể trong thời gian cho phép.');
    if (axis === axisCount) {
      // The page updates its price after the last selection.
      const originalText = await page.locator('[class*="price-default--original--"], [data-pl="original-price"]')
        .first().innerText({ timeout: 2500 }).catch(() => '');
      const priceText = await page.locator(currentPrice).first().innerText({ timeout: 800 }).catch(() => '');
      const current = parseAliExpressDisplayedPrice(priceText, currentCurrency);
      const original = parseAliExpressDisplayedPrice(originalText, current?.currency || currentCurrency);
      let chosen = original;
      if (!chosen && current) {
        const hasFirstOrderDeal = await page.evaluate(() => {
          const area = document.querySelector('[data-pl="product-price"], [class*="price--wrap--"], [class*="product-price--"]');
          const text = (area?.textContent || '').toLowerCase();
          return /welcome deal|new shopper|first order|ưu đãi chào mừng|người dùng mới|mua lần đầu/.test(text);
        }).catch(() => false);
        if (hasFirstOrderDeal) {
          throw new Error('Trang chỉ hiển thị giá ưu đãi mua lần đầu (Welcome Deal) và ẩn giá thường.');
        }
        chosen = current;
      }
      if (!chosen) {
        throw new Error('Không đọc được giá hiển thị của biến thể AliExpress.');
      }
      const stockText = await page.locator('[class*="quantity--info--"]').first().textContent({ timeout: 350 }).catch(() => '');
      const stock = stockText?.match(/\b(\d+)\s+(?:pieces?\s+)?available\b/i)?.[1];
      rawRows.push({
        sku_price: chosen.amount, currency_code: chosen.currency,
        sku_available_stock: stock, ae_sku_property_dtos: properties,
      });
      return;
    }
    const group = axes.nth(axis);
    const options = group.locator(valueSelector);
    const count = await options.count();
    if (!count) throw new Error('Trang chưa hiển thị đầy đủ tùy chọn biến thể.');
    // Newer pages may collapse an option list. Open its own expansion control before counting.
    const expand = group.locator('[class*="sku-item--more--"], [class*="sku-item--expand--"]').first();
    if (await expand.isVisible()) {
      await expand.click({ timeout: 1500 });
    }

    for (let index = 0, visible = await options.count(); index < visible; index++) {
      const option = options.nth(index);
      const state = await option.evaluate((el) => ({
        selected: el.getAttribute('aria-checked') === 'true' || el.className.toString().includes('sku-item--selected--'),
        disabled: el.getAttribute('aria-disabled') === 'true' || /sku-item--(?:disabled|unavailable)--/.test(el.className.toString()),
        label: el.getAttribute('title') || el.getAttribute('aria-label') || el.querySelector('img')?.alt || el.textContent?.trim(),
        image: el.querySelector('img')?.currentSrc || el.querySelector('img')?.src || getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1],
      }));
      if (state.disabled) throw new Error('Trang vô hiệu hóa một tùy chọn. Không thể xác minh đầy đủ giá của mọi tổ hợp.');
      const groupTitle = group.locator('[class*="sku-item--title--"]').first();
      if (!state.selected) {
        try {
          await option.click({ timeout: 2000 });
        } catch (error) {
          if (error instanceof Error && /J_MIDDLEWARE_FRAME_WIDGET|recaptcha/.test(error.message)) {
            throw new Error('AliExpress yêu cầu xác minh trước khi đọc giá của tất cả biến thể.');
          }
          throw error;
        }
        await group.locator(valueSelector).nth(index)
          .and(group.locator('[class*="sku-item--selected--"], [aria-checked="true"]')).waitFor({ timeout: 2200 });
        await page.waitForTimeout(400);
      }
      const text = (await groupTitle.innerText({ timeout: 1800 })).trim();
      const separator = text.indexOf(':');
      const name = (separator >= 0 ? text.slice(0, separator) : text).trim();
      const value = (separator >= 0 ? text.slice(separator + 1).trim() : '') || state.label;
      if (!name || !value) throw new Error('Không xác minh được tên và giá trị của tùy chọn biến thể.');
      await visit(axis + 1, [...properties, {
        sku_property_id: String(axis + 1), sku_property_name: name, sku_property_value: value,
        sku_image: state.image && originalGalleryUrl(state.image),
      }]);
    }
  }

  await visit(0, []);
  const description = page.locator(descriptionSelector).first();
  await description.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const expand = description.locator('button[class*="extend--btn--"]').first();
  const expandable = await expand.isVisible();
  if (expandable) await expand.click({ timeout: 2000 }).catch(() => {});
  const expectDocument = expandable || await description.locator('iframe').count() > 0;
  const frame = description.frameLocator('iframe').first().locator('body');
  let productDescription = '';
  const descriptionDeadline = Date.now() + 5000;
  do {
    const [documentHtml, frameHtml, inlineHtml] = await Promise.all([
      readDescriptionDocument(),
      frame.innerHTML({ timeout: 450 }).catch(() => ''),
      page.locator('#product-description, [class*="description--content--"]').first()
        .innerHTML({ timeout: 450 }).catch(() => ''),
    ]);
    if (hasDescriptionContent(documentHtml)) {
      productDescription = documentHtml;
      break;
    }
    const fallback = [descriptionHtml(frameHtml, page.url()), descriptionHtml(inlineHtml, page.url())]
      .find(hasDescriptionContent);
    if (fallback && fallback.length > productDescription.length) productDescription = fallback;
    if (productDescription && !expectDocument) break;
    await page.waitForTimeout(200);
  } while (Date.now() < descriptionDeadline);
  const result = {
    ae_item_base_info_dto: { subject: title, currency_code: rawRows[0]?.currency_code },
    ae_item_sku_info_dtos: rawRows,
    ae_multimedia_info_dto: { image_urls: pageFields.gallery.map(originalGalleryUrl) },
    ae_item_properties: pageFields.specs,
    ae_store_info: { store_name: pageFields.vendor },
  };
  const product = normalizeAliExpressProduct({ result }, id, rawRows[0]?.currency_code || '');
  product.body_html = productDescription + (product.body_html || '') || null;
  if (product._aliexpress) product._aliexpress.data.description_html = productDescription;
  return { product, hasMatrix: rawRows.length > 0, hasDescription: Boolean(productDescription) };
}

import type { Page } from 'playwright';
import { normalizeAliExpressProduct } from './aliexpress-product';

const titleSelector = 'h1[data-pl="product-title"], h1[class*="title--"], [data-pl="product-title"] h1';
const axisSelector = '[class*="sku-item--property--"]';
const valueSelector = '[class*="sku-item--skus--"] > *';
const currentPrice = '[class*="price-default--current--"], [data-pl="product-price"]';
const descriptionSelector = '[class*="description--wrap--"], #product-description';

export function parseAliExpressDisplayedPrice(text: string, knownCurrency = '') {
  const currency = text.match(/\b(USD|VND|EUR|GBP|CAD|AUD|JPY|KRW|BRL|MXN|SGD|HKD|NZD|THB|IDR|MYR|PHP|CNY)\b/i)?.[1].toUpperCase()
    || ([['₫', 'VND'], ['EUR', 'EUR'], ['€', 'EUR'], ['£', 'GBP'], ['CA$', 'CAD'], ['AU$', 'AUD'], ['US$', 'USD'], ['R$', 'BRL'], ['₩', 'KRW']]
      .find(([symbol]) => text.includes(symbol))?.[1]) || knownCurrency;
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

export async function readRenderedAliExpressProduct(page: Page, id: string) {
  const title = (await page.locator(titleSelector).first().textContent({ timeout: 6000 }))?.trim();
  if (!title) throw new Error('Không đọc được tên sản phẩm công khai.');
  const axes = page.locator(axisSelector);
  const axisCount = await axes.count();
  const rawRows: { offer_sale_price: string; sku_price: string; currency_code: string; sku_available_stock?: string; ae_sku_property_dtos: Record<string, unknown>[] }[] = [];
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

  async function visit(axis: number, properties: Record<string, unknown>[]) {
    if (Date.now() > deadline || rawRows.length >= 2048) throw new Error('Không thể kiểm tra hết biến thể trong thời gian cho phép.');
    if (axis === axisCount) {
      // The page updates its price after the last selection.
      const text = await page.locator(currentPrice).first().innerText({ timeout: 2500 });
      const sale = parseAliExpressDisplayedPrice(text, pageFields.currency);
      if (!sale) throw new Error('Không xác định được giá và đơn vị tiền tệ của từng biến thể.');
      const originalText = await page.locator('[class*="price-default--original--"]').first().textContent({ timeout: 350 }).catch(() => '');
      const original = parseAliExpressDisplayedPrice(originalText || '', sale.currency);
      const stockText = await page.locator('[class*="quantity--info--"]').first().textContent({ timeout: 350 }).catch(() => '');
      const stock = stockText?.match(/\b(\d+)\s+(?:pieces?\s+)?available\b/i)?.[1];
      rawRows.push({
        offer_sale_price: sale.amount, sku_price: original?.amount || sale.amount, currency_code: sale.currency,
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
  const frame = description.frameLocator('iframe').first().locator('body');
  const frameHtml = await frame.innerHTML({ timeout: 4500 }).catch(() => '');
  const productDescription = frameHtml || await description.locator('#product-description, [class*="description--content--"]')
    .first().innerHTML({ timeout: 750 }).catch(() => '');
  const result = {
    ae_item_base_info_dto: { subject: title, detail: productDescription, currency_code: rawRows[0]?.currency_code },
    ae_item_sku_info_dtos: rawRows,
    ae_multimedia_info_dto: { image_urls: pageFields.gallery.map(originalGalleryUrl) },
    ae_item_properties: pageFields.specs,
    ae_store_info: { store_name: pageFields.vendor },
  };
  const product = normalizeAliExpressProduct({ result }, id, rawRows[0]?.currency_code || '');
  return { product, hasMatrix: rawRows.length > 0, hasDescription: Boolean(productDescription.trim()) };
}

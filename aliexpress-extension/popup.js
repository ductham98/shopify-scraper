function collectProduct() {
  const id = location.pathname.match(/\/item\/(\d+)\.html\/?$/)?.[1];
  if (!/(^|\.)aliexpress\.com$/i.test(location.hostname) || !id)
    throw new Error('Invalid page');

  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const content = selector => document.querySelector(selector)?.textContent.trim() || null;
  const products = [];
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if ([value['@type']].flat().includes('Product')) products.push(value);
    else Object.values(value).forEach(visit);
  }
  for (const script of all('script[type="application/ld+json"]')) {
    try { visit(JSON.parse(script.textContent)); } catch { /* Ignore malformed metadata. */ }
  }
  const title = content('h1') || products[0]?.name;
  if (!title || (!products.length && !document.querySelector('[data-pl="product-price"], [class*="price--"], [class*="sku-item--"], [class*="slider--img--"]')))
    throw new Error('Product not ready');
  const texts = selector => all(selector).map(el => el.innerText?.trim()).filter(Boolean);
  const description = document.querySelector('#product-description, [data-pl="product-description"], [class*="description--detail"]');
  const images = root => all('img', root).map(img => img.currentSrc || img.dataset.src || img.src).filter(Boolean);
  return {
    id, url: location.origin + location.pathname, capturedAt: new Date().toISOString(), title,
    displayedPrice: content('[data-pl="product-price"], [class*="price--current"]'),
    store: content('[class*="storeName--"]'),
    specifications: texts('[class*="specification--prop--"]'),
    options: all('[class*="sku-item--property"]').map(group => ({
      text: group.innerText.trim(),
      choices: all('[title], [aria-label], img[alt]', group).map(el => el.title || el.getAttribute('aria-label') || el.alt).filter(Boolean)
    })),
    gallery: [...new Set(all('[class*="slider--img--"], [class*="magnifier--image--"]').flatMap(el => el.matches('img') ? [el.currentSrc || el.src] : images(el)).filter(Boolean))],
    description: description?.innerText.trim() || null,
    descriptionImages: description ? images(description) : [],
    shipping: content('[data-pl="shipping"]'),
    rating: content('[class*="reviewer--rating"]'),
    structuredProducts: products
  };
}

document.querySelector('#save').onclick = async function () {
  const status = document.querySelector('#status');
  this.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectProduct });
    if (!result) throw new Error('No product');
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'aliexpress-' + result.id + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status.textContent = 'Đã gửi yêu cầu tải tệp.';
  } catch {
    status.textContent = 'Chưa đọc được sản phẩm. Hãy mở trang chi tiết trên AliExpress.com, đợi tải xong rồi thử lại.';
  } finally {
    this.disabled = false;
  }
};

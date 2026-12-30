/** FondMart is a custom storefront, despite its /product/ URL prefix. */
export function isFondmartUrl(input: string): boolean {
  try {
    const url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
    return url.hostname.toLowerCase().replace(/^www\./, '') === 'fondmart.com';
  } catch { return false; }
}

export function isFondmartProductPath(path: string): boolean {
  return /^\/product\/[^/]+-f\d+\.html\/?$/i.test(path);
}

/** FondMart’s public category pagination is /page/N/ (verified on live page 2). */
export function fondmartPageNumber(url: URL): number {
  const value = Number(url.pathname.match(/\/page\/(\d+)\/?$/i)?.[1] || url.searchParams.get('page') || 1);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}

export function fondmartPageScope(url: URL): string {
  return url.pathname.replace(/\/page\/\d+\/?$/i, '').replace(/\/+$/, '');
}

function filterKey(url: URL): string {
  const params = new URLSearchParams(url.search);
  params.delete('page');
  params.sort();
  return params.toString();
}

export function sameFondmartListing(a: URL, b: URL): boolean {
  return isFondmartUrl(a.href) && isFondmartUrl(b.href) &&
    ['http:', 'https:'].includes(a.protocol) && ['http:', 'https:'].includes(b.protocol) &&
    !a.username && !a.password && !b.username && !b.password &&
    fondmartPageScope(a) === fondmartPageScope(b) && filterKey(a) === filterKey(b);
}

export function nextFondmartPage(url: URL): string {
  const next = new URL(url.href);
  next.pathname = `${fondmartPageScope(url)}/page/${fondmartPageNumber(url) + 1}/`;
  next.searchParams.delete('page');
  next.hash = '';
  return next.href;
}

/** Stop on empty/repeated later pages instead of silently reporting a partial crawl as complete. */
export function assertFondmartPageProgress(productLinks: readonly string[], visited: ReadonlySet<string>, currentPage: number): void {
  if (currentPage > 1 && !productLinks.length) throw new Error(`FondMart: Trang ${currentPage} không trả về sản phẩm; đã giữ lại kết quả trước đó.`);
  if (currentPage > 1 && productLinks.length && productLinks.every(link => visited.has(link))) {
    throw new Error(`FondMart: Trang ${currentPage} trả về toàn bộ sản phẩm đã quét; dừng để tránh lặp và báo hoàn tất sai.`);
  }
}

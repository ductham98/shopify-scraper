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

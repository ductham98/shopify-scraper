export function isAliExpressHost(hostname: string): boolean {
  return /(?:^|\.)aliexpress\.(?:com|us)$/i.test(hostname);
}

export function getAliExpressProductId(url: URL): string | undefined {
  if (!isAliExpressHost(url.hostname) || url.username || url.password || url.port) return;
  return url.pathname.match(/^\/(?:item|i)\/(?:[^/]+\/)?([1-9]\d{5,19})\.html\/?$/i)?.[1];
}

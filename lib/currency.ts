import type { PriceAdjustment } from '../types/shopify';
import { calculateAdjustedPrice } from './price-adjustment';

/**
 * Currency and Target Market conversion utilities.
 * Supports auto-detection of source currency, market selection,
 * and conversion using the highest market exchange rates.
 */

export interface MarketOption {
  code: string;
  label: string;
  currency: string;
  symbol: string;
}

export const TARGET_MARKETS: MarketOption[] = [
  { code: 'US', label: 'Mỹ (US - USD $)', currency: 'USD', symbol: '$' },
  { code: 'UK', label: 'Vương quốc Anh (UK - GBP £)', currency: 'GBP', symbol: '£' },
  { code: 'EU', label: 'Châu Âu (EU - EUR €)', currency: 'EUR', symbol: '€' },
  { code: 'VN', label: 'Việt Nam (VN - VND ₫)', currency: 'VND', symbol: '₫' },
  { code: 'CA', label: 'Canada (CA - CAD $)', currency: 'CAD', symbol: 'CA$' },
  { code: 'AU', label: 'Úc (AU - AUD $)', currency: 'AUD', symbol: 'A$' },
  { code: 'ORIGINAL', label: 'Giữ nguyên gốc', currency: 'ORIGINAL', symbol: '' },
];

export interface SourceCurrencyOption {
  code: string;
  label: string;
  symbol: string;
}

export const SOURCE_CURRENCIES: SourceCurrencyOption[] = [
  { code: 'AUTO', label: 'Tự động nhận diện', symbol: '🔄' },
  { code: 'GBP', label: 'Bảng Anh (GBP £)', symbol: '£' },
  { code: 'USD', label: 'Đô la Mỹ (USD $)', symbol: '$' },
  { code: 'EUR', label: 'Euro (EUR €)', symbol: '€' },
  { code: 'CAD', label: 'Đô la Canada (CAD $)', symbol: 'CA$' },
  { code: 'AUD', label: 'Đô la Úc (AUD $)', symbol: 'A$' },
  { code: 'VND', label: 'Việt Nam Đồng (VND ₫)', symbol: '₫' },
];

/**
 * Benchmark Highest / Peak Exchange Rates.
 * Represents safe peak conversion rates to protect profit margins against currency fluctuations.
 */
const HIGHEST_RATES_MATRIX: Record<string, Record<string, number>> = {
  GBP: {
    USD: 1.35, // Market ~1.30-1.34 -> Peak: 1.35
    EUR: 1.20,
    CAD: 1.80,
    AUD: 2.05,
    VND: 34500,
    GBP: 1.0,
  },
  EUR: {
    USD: 1.12, // Market ~1.08-1.09 -> Peak: 1.12
    GBP: 0.88,
    CAD: 1.52,
    AUD: 1.72,
    VND: 28200,
    EUR: 1.0,
  },
  USD: {
    USD: 1.0,
    GBP: 0.82,
    EUR: 0.95,
    CAD: 1.42,
    AUD: 1.58,
    VND: 25800,
  },
  CAD: {
    USD: 0.76,
    GBP: 0.60,
    EUR: 0.70,
    VND: 19200,
    CAD: 1.0,
  },
  AUD: {
    USD: 0.69,
    GBP: 0.54,
    EUR: 0.63,
    VND: 17500,
    AUD: 1.0,
  },
  VND: {
    USD: 0.000041,
    GBP: 0.000031,
    EUR: 0.000037,
    VND: 1.0,
  },
};

/**
 * Returns the highest conversion rate between source and target currencies.
 */
export function getHighestExchangeRate(source: string, target: string): number {
  const src = (source || 'USD').toUpperCase();
  const tgt = (target || 'USD').toUpperCase();

  if (tgt === 'ORIGINAL' || src === tgt) {
    return 1.0;
  }

  if (HIGHEST_RATES_MATRIX[src] && HIGHEST_RATES_MATRIX[src][tgt]) {
    return HIGHEST_RATES_MATRIX[src][tgt];
  }

  // Fallback calculation via USD cross-rate
  if (HIGHEST_RATES_MATRIX[src]?.['USD'] && HIGHEST_RATES_MATRIX['USD']?.[tgt]) {
    const cross = HIGHEST_RATES_MATRIX[src]['USD'] * HIGHEST_RATES_MATRIX['USD'][tgt];
    return Math.round(cross * 100) / 100;
  }

  return 1.0;
}

/**
 * Fetches real-time live exchange rate from Wise (wise.com) via local API proxy or Wise endpoint.
 * Dynamically queries Wise for each crawl session and currency pair.
 * Falls back to peak rate matrix if network drops.
 */
export async function fetchLiveWiseRate(source: string, target: string, customBaseUrl?: string): Promise<number> {
  const src = (source || 'USD').toUpperCase();
  const tgt = (target || 'USD').toUpperCase();

  if (tgt === 'ORIGINAL' || src === tgt) return 1.0;

  try {
    const apiUrl = typeof window !== 'undefined'
      ? `/api/currency/wise?source=${encodeURIComponent(src)}&target=${encodeURIComponent(tgt)}`
      : (customBaseUrl
          ? `${customBaseUrl}/api/currency/wise?source=${encodeURIComponent(src)}&target=${encodeURIComponent(tgt)}`
          : `https://wise.com/rates/live?source=${encodeURIComponent(src)}&target=${encodeURIComponent(tgt)}`);

    const res = await fetch(apiUrl, {
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      },
    });
    if (res.ok) {
      const data = await res.json();
      const val = typeof data.rate === 'number' ? data.rate : (typeof data.value === 'number' ? data.value : null);
      if (typeof val === 'number' && val > 0) {
        return val;
      }
    }
  } catch (err) {
    console.warn(`[Wise API] Failed to fetch live rate for ${src}->${tgt}:`, err);
  }

  return getHighestExchangeRate(src, tgt);
}

/**
 * Fetches the latest market rate from free public API and adds a peak buffer (+2.5%),
 * falling back to the benchmark highest rate matrix if offline.
 */
export async function fetchHighestExchangeRate(source: string, target: string): Promise<number> {
  const fallback = getHighestExchangeRate(source, target);
  const src = (source || 'USD').toUpperCase();
  const tgt = (target || 'USD').toUpperCase();

  if (tgt === 'ORIGINAL' || src === tgt) return 1.0;

  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${src}`, {
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    if (data && data.rates && typeof data.rates[tgt] === 'number') {
      const liveRate = data.rates[tgt];
      // Apply a 2.5% buffer for the highest safe conversion
      const peakRate = liveRate * 1.025;
      if (tgt === 'VND') {
        return Math.round(peakRate / 50) * 50;
      }
      return Math.round(peakRate * 100) / 100;
    }
  } catch {
    // Return fallback on network error/timeout
  }

  return fallback;
}

/**
 * Cache for store domain currencies to avoid redundant network probes.
 */
const domainCurrencyCache = new Map<string, string>();

/**
 * Detects currency from URL domain, TLD, subdomains, path, query params.
 */
export function detectCurrencyFromUrl(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();
    const search = parsed.search.toLowerCase();

    // Check query params: ?currency=GBP or ?cur=EUR
    const curParam = parsed.searchParams.get('currency') || parsed.searchParams.get('cur');
    if (curParam) {
      const upper = curParam.toUpperCase();
      if (['GBP', 'EUR', 'USD', 'CAD', 'AUD', 'VND', 'JPY'].includes(upper)) {
        return upper;
      }
    }

    // Subdomains
    if (host.startsWith('uk.') || host.startsWith('gb.')) return 'GBP';
    if (host.startsWith('ca.')) return 'CAD';
    if (host.startsWith('au.')) return 'AUD';
    if (host.startsWith('eu.') || host.startsWith('fr.') || host.startsWith('de.') || host.startsWith('es.') || host.startsWith('it.')) return 'EUR';
    if (host.startsWith('vn.')) return 'VND';

    // TLDs
    if (host.endsWith('.co.uk') || host.endsWith('.uk')) return 'GBP';
    if (host.endsWith('.ca')) return 'CAD';
    if (host.endsWith('.com.au') || host.endsWith('.au')) return 'AUD';
    if (host.endsWith('.vn')) return 'VND';
    if (
      host.endsWith('.de') ||
      host.endsWith('.fr') ||
      host.endsWith('.it') ||
      host.endsWith('.es') ||
      host.endsWith('.nl') ||
      host.endsWith('.eu')
    ) {
      return 'EUR';
    }

    // Path indicators: e.g. /en-gb/products/..., /uk/products/...
    if (pathname.includes('/en-gb') || pathname.includes('/en-uk') || pathname.includes('/uk/') || pathname.includes('/gb/')) return 'GBP';
    if (pathname.includes('/en-ca') || pathname.includes('/ca/')) return 'CAD';
    if (pathname.includes('/en-au') || pathname.includes('/au/')) return 'AUD';
    if (
      pathname.includes('/en-eu') ||
      pathname.includes('/eu/') ||
      pathname.includes('/de/') ||
      pathname.includes('/fr/') ||
      pathname.includes('/es/') ||
      pathname.includes('/it/')
    ) {
      return 'EUR';
    }
    if (pathname.includes('/vi/') || pathname.includes('/vn/')) return 'VND';
  } catch {
    // Ignore URL parse error
  }

  return 'USD';
}

/**
 * Attempts to detect currency for a store by checking /cart.json via proxy.
 * Results are cached by hostname.
 */
export async function probeStoreCurrency(baseUrl: string): Promise<string> {
  try {
    const parsed = new URL(baseUrl.startsWith('http') ? baseUrl : `https://${baseUrl}`);
    const host = parsed.hostname.toLowerCase();

    if (domainCurrencyCache.has(host)) {
      return domainCurrencyCache.get(host)!;
    }

    // Check URL pattern first
    const urlGuess = detectCurrencyFromUrl(baseUrl);
    if (urlGuess !== 'USD') {
      domainCurrencyCache.set(host, urlGuess);
      return urlGuess;
    }

    // Probe /cart.json
    const cartUrl = `${parsed.protocol}//${parsed.host}/cart.json`;
    const res = await fetch(`/api/shopify/proxy?url=${encodeURIComponent(cartUrl)}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.currency === 'string' && data.currency.length >= 3) {
        const detected = data.currency.toUpperCase();
        domainCurrencyCache.set(host, detected);
        return detected;
      }
    }

    domainCurrencyCache.set(host, 'USD');
    return 'USD';
  } catch {
    return 'USD';
  }
}

/**
 * Maps standard currency code to symbol.
 */
export function getCurrencySymbol(currency: string): string {
  const code = (currency || 'USD').toUpperCase();
  const map: Record<string, string> = {
    USD: '$',
    GBP: '£',
    EUR: '€',
    CAD: 'CA$',
    AUD: 'A$',
    VND: '₫',
    JPY: '¥',
    NZD: 'NZ$',
    SGD: 'S$',
    HKD: 'HK$',
    CHF: 'CHF',
    SEK: 'kr',
    NOK: 'kr',
    DKK: 'kr',
    PLN: 'zł',
    INR: '₹',
    THB: '฿',
    PHP: '₱',
    MYR: 'RM',
    IDR: 'Rp',
  };
  return map[code] || '';
}

/**
 * Formats a numeric price into a currency string with appropriate symbol and currency unit.
 * When targetCurrency is 'ORIGINAL', automatically displays the product's original source currency.
 */
export function formatCurrencyPrice(
  rawPrice: string | number,
  targetCurrency: string,
  exchangeRate: number = 1.0,
  multiplier: number = 1.0,
  sourceCurrency?: string,
  adjustment?: PriceAdjustment
): string {
  const num = typeof rawPrice === 'number' ? rawPrice : parseFloat(rawPrice);
  if (isNaN(num)) return String(rawPrice || '-');

  const finalVal = calculateAdjustedPrice(num, multiplier, exchangeRate, adjustment);

  // Determine active currency code:
  // If targetCurrency is 'ORIGINAL' or empty, use the product's detected sourceCurrency.
  const isOriginal = !targetCurrency || targetCurrency.toUpperCase() === 'ORIGINAL';
  const activeCurrency = (isOriginal ? (sourceCurrency || 'USD') : targetCurrency).toUpperCase();

  if (activeCurrency === 'VND') {
    return `${Math.round(finalVal).toLocaleString('vi-VN')} ₫`;
  }
  if (activeCurrency === 'JPY') {
    return `¥${Math.round(finalVal).toLocaleString('ja-JP')} JPY`;
  }

  const symbol = getCurrencySymbol(activeCurrency);
  const formatted = finalVal.toFixed(2);

  if (symbol) {
    return `${symbol}${formatted} ${activeCurrency}`;
  }
  return `${formatted} ${activeCurrency}`;
}

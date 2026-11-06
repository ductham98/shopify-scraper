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
 * Detects currency from URL domain, TLD, or HTML indicators.
 */
export function detectCurrencyFromUrl(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase();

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
  } catch {
    // Ignore URL parse error
  }

  return 'USD';
}

/**
 * Formats a numeric price into a currency string with appropriate symbol.
 */
export function formatCurrencyPrice(
  rawPrice: string | number,
  targetCurrency: string,
  exchangeRate: number = 1.0,
  multiplier: number = 1.0
): string {
  const num = typeof rawPrice === 'number' ? rawPrice : parseFloat(rawPrice);
  if (isNaN(num)) return String(rawPrice || '-');

  const rate = exchangeRate > 0 ? exchangeRate : 1.0;
  const mult = multiplier > 0 ? multiplier : 1.0;
  const finalVal = num * rate * mult;

  const market = TARGET_MARKETS.find((m) => m.currency === targetCurrency);
  const symbol = market?.symbol || (targetCurrency === 'USD' ? '$' : targetCurrency === 'GBP' ? '£' : '');

  if (targetCurrency === 'VND') {
    return `${Math.round(finalVal).toLocaleString('vi-VN')} ₫`;
  }
  if (targetCurrency === 'JPY') {
    return `¥${Math.round(finalVal).toLocaleString('ja-JP')}`;
  }

  const formatted = finalVal.toFixed(2);
  return symbol ? `${symbol}${formatted}` : `${formatted} ${targetCurrency}`;
}

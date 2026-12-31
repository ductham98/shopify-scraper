import type { PriceAdjustment } from '../types/shopify';

/** Empty means no additional adjustment; invalid inputs are distinct from zero. */
export function parsePriceAdjustmentValue(input: string, direction: PriceAdjustment['direction'], unit: PriceAdjustment['unit']): number | null {
  const text = input.trim();
  if (!text) return 0;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER / 100) return null;
  if (direction === 'decrease' && unit === 'percent' && value > 100) return null;
  return value;
}

export function calculateAdjustedPrice(
  price: number,
  multiplier = 1,
  exchangeRate = 1,
  adjustment?: PriceAdjustment
): number {
  const rate = exchangeRate > 0 ? exchangeRate : 1;
  const mult = multiplier > 0 ? multiplier : 1;
  const base = price * rate * mult;
  let result = base;
  if (adjustment && Number.isFinite(adjustment.value) && adjustment.value > 0) {
    const sign = adjustment.direction === 'increase' ? 1 : -1;
    result = Math.max(0, adjustment.unit === 'percent'
      ? base * (1 + sign * adjustment.value / 100)
      : base + sign * adjustment.value);
  }
  return Math.round(result * 100) / 100;
}

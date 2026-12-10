export function normalizeArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

/**
 * Adds money amounts as exact decimals, so the sum does not depend on their
 * order. Each amount counts as the decimal its shortest form names
 * (String(0.02) is "0.02"); the sum is taken in whole numbers (BigInt) at the
 * finest scale any amount uses, then turned back into a number once. Pass a
 * negative amount to subtract it.
 *   - 0.02 + 54,302.46 + 0.02 is 54,302.50 in any order. In floating-point
 *     dollars that order gives 54,302.49999999999.
 *   - 2,508.93 - 1,725.00 is 783.93, not 783.9299999999998.
 *   - A calculated amount keeps every digit it carries: a Form 8912 credit of
 *     29.499999900000002 stays below 29.50. Rounding to a fixed scale first
 *     (cents, or millionths) would make it 29.50.
 */
export function decimalSum(amounts: readonly number[]): number {
  const parts = amounts.map((amount) => {
    const [mantissa, exponent = "0"] = String(Math.abs(amount)).split("e");
    const [whole, fraction = ""] = mantissa.split(".");
    return {
      negative: amount < 0,
      digits: BigInt(whole + fraction),
      scale: fraction.length - Number(exponent),
    };
  });
  const scale = Math.max(0, ...parts.map((part) => part.scale));
  const total = parts.reduce(
    (sum, part) =>
      sum +
      (part.negative ? -1n : 1n) * part.digits *
        10n ** BigInt(scale - part.scale),
    0n,
  );
  const text = (total < 0n ? -total : total).toString()
    .padStart(scale + 1, "0");
  const decimal = scale === 0
    ? text
    : `${text.slice(0, -scale)}.${text.slice(-scale)}`;
  return Number(total < 0n ? `-${decimal}` : decimal);
}

/** An ISO date of any year; the tax year is checked in compute(). */
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Throws unless every given ISO date falls in the return's tax year. */
export function assertDatesInTaxYear(
  taxYear: number,
  dates: ReadonlyArray<string | undefined>,
  message: string,
): void {
  const outside = dates.some((date) =>
    date !== undefined && !date.startsWith(`${taxYear}-`)
  );
  if (outside) {
    throw new Error(message);
  }
}

/** Throws unless every given source tax year is the return's tax year. */
export function assertSourceTaxYears(
  taxYear: number,
  years: ReadonlyArray<number | undefined>,
  message: string,
): void {
  if (years.some((year) => year !== undefined && year !== taxYear)) {
    throw new Error(message);
  }
}

export function taxYearStart(taxYear: number): string {
  return `${taxYear}-01-01`;
}

export function taxYearEnd(taxYear: number): string {
  return `${taxYear}-12-31`;
}

/** Latest start date that leaves more than half the year's days through December 31. */
export function majorityOwnershipLatestStart(taxYear: number): string {
  const days = (Date.UTC(taxYear + 1, 0, 1) - Date.UTC(taxYear, 0, 1)) /
    86_400_000;
  const latest = Date.UTC(taxYear, 11, 31) - Math.floor(days / 2) * 86_400_000;
  return new Date(latest).toISOString().slice(0, 10);
}

/**
 * Normalizes and validates Bangladeshi mobile numbers.
 * Accepts: 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX (operators 3-9).
 * Returns normalized 01XXXXXXXXX format or null if invalid.
 */
export function normalizeBDPhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-()]/g, "");
  const match = /^(?:\+?88)?(01[3-9]\d{8})$/.exec(cleaned);
  return match ? match[1] : null;
}

export function isValidBDPhone(input: string): boolean {
  return normalizeBDPhone(input) !== null;
}

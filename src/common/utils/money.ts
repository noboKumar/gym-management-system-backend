import BigNumber from "bignumber.js";

export function toDecimal(value: number | string | BigNumber): BigNumber {
  return new BigNumber(value).decimalPlaces(2, BigNumber.ROUND_HALF_UP);
}

export function toNumber(value: BigNumber | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return new BigNumber(value).toNumber();
}

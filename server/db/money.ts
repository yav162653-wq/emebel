export function toDatabaseMoney(value: number, field: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${field} must be a non-negative safe integer`);
  }
  return BigInt(value);
}

export function fromDatabaseMoney(value: bigint, field: string): number {
  const converted = Number(value);
  if (!Number.isSafeInteger(converted) || converted < 0) {
    throw new RangeError(`${field} is outside the safe integer range`);
  }
  return converted;
}

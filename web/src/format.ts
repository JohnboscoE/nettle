/** Token units are 6-decimal. Formats whole USD with thousands separators. */
export function formatUsd(units: bigint): string {
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const whole = (abs / 1_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}$${whole}`;
}

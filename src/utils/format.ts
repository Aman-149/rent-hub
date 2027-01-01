/** Formats an amount, or shows a dash when a stored value is missing or not a number. */
export function formatAmount(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';
}

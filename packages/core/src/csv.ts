export type CsvValue = string | number | boolean | null | undefined;

/**
 * Escapes one CSV cell (RFC 4180). Text that a spreadsheet would treat as a
 * formula is prefixed with an apostrophe to prevent CSV injection.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(
  header: string[],
  rows: CsvValue[][],
  options: { bom?: boolean } = {},
): string {
  const body = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  return options.bom ? `\uFEFF${body}` : body;
}

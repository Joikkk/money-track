import type { Category, Transaction } from './types';

function escapeCsvField(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates RFC 4180 CSV with UTF-8 BOM (\uFEFF), CRLF line endings,
 * and fixed column order per PRD v3.2 Section 7:
 * date,type,category,description,amount,payment_method
 */
export function generateTransactionsCsv(
  transactions: Transaction[],
  categories: Category[],
  startDate?: string,
  endDate?: string
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const filtered = transactions
    .filter((tx) => {
      if (startDate && tx.tx_date < startDate) return false;
      if (endDate && tx.tx_date > endDate) return false;
      return true;
    })
    .sort((a, b) => a.tx_date.localeCompare(b.tx_date) || a.created_at.localeCompare(b.created_at));

  const header = 'date,type,category,description,amount,payment_method';
  const rows = filtered.map((tx) => {
    const categoryName = tx.type === 'pindah_dana' ? '' : (tx.category_id ? catMap.get(tx.category_id) ?? '' : '');
    return [
      escapeCsvField(tx.tx_date),
      escapeCsvField(tx.type),
      escapeCsvField(categoryName),
      escapeCsvField(tx.description),
      String(Math.round(tx.amount)),
      escapeCsvField(tx.payment_method ?? ''),
    ].join(',');
  });

  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

export function buildCsvFilename(startDate: string, endDate: string): string {
  return `money-tracker_${startDate}_to_${endDate}.csv`;
}

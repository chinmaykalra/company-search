import type { Company } from '../types/company.ts';

/**
 * Splits a CSV string into rows while properly handling quoted fields,
 * escaped double quotes (""), and CRLF/LF line endings.
 */
function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (char === '\n' || char === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function normalizeHeader(value: string): string {
  return value.replace(/^\uFEFF/, '').trim().toLowerCase();
}

function cleanOptionalText(value: string | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseOptionalNumber(value: string | undefined): number | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parses company records from the supplied CSV using header-based column lookup
 * so the parser remains resilient to column ordering and optional empty fields.
 */
export function parseCompaniesCsv(csvText: string): Company[] {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return [];

  const headerRow = rows[0].map(normalizeHeader);
  const colIndex = (name: string): number => headerRow.indexOf(name);

  const idxNumber = colIndex('company_number');
  const idxName = colIndex('name');
  const idxOldName = colIndex('old_name');
  const idxState = colIndex('state');
  const idxIncorporated = colIndex('incorporated');
  const idxStatus = colIndex('status');
  const idxCapital = colIndex('paid_up_capital_inr');

  if (idxNumber === -1 || idxName === -1) {
    throw new Error(
      'Invalid CSV format: missing required columns "company_number" or "name".'
    );
  }

  const companies: Company[] = [];

  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const companyNumber = (cells[idxNumber] ?? '').trim();
    const name = (cells[idxName] ?? '').trim();

    // Skip rows missing core identifiers
    if (!companyNumber && !name) continue;

    companies.push({
      companyNumber: companyNumber || 'N/A',
      name: name || 'Unnamed Company',
      oldName: idxOldName !== -1 ? cleanOptionalText(cells[idxOldName]) : null,
      state: (idxState !== -1 ? (cells[idxState] ?? '').trim() : '') || 'Unknown',
      incorporated:
        idxIncorporated !== -1 ? cleanOptionalText(cells[idxIncorporated]) : null,
      status:
        (idxStatus !== -1 ? (cells[idxStatus] ?? '').trim() : '') || 'Unknown',
      paidUpCapitalInr:
        idxCapital !== -1 ? parseOptionalNumber(cells[idxCapital]) : null,
    });
  }

  return companies;
}

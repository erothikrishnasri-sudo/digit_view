import type { ExtractedDocumentNumber, PassbookMetadata, PassbookRow } from '../types/recognition';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportPassbookToCsv(
  rows: PassbookRow[],
  metadata?: PassbookMetadata
): void {
  const lines: string[] = [];

  if (metadata && (metadata.bankName || metadata.accountNumber || metadata.currency || metadata.pagePeriod)) {
    lines.push(
      [
        'Bank Name',
        metadata.bankName || '',
        'Account Reference',
        metadata.accountNumber || '',
        'Currency',
        metadata.currency || '',
        'Period',
        metadata.pagePeriod || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    lines.push('');
  }

  const headers = [
    'Row Number',
    'Date',
    'Description',
    'Debit',
    'Credit',
    'Balance',
    'Other Extracted Numbers',
    'Confidence (%)',
  ];
  lines.push(headers.map(escapeCsvCell).join(','));

  for (const row of rows) {
    lines.push(
      [
        row.rowNumber,
        row.date,
        row.description,
        row.debit,
        row.credit,
        row.balance,
        row.otherNumbers,
        row.confidence,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `passbook-extraction-${stamp}.csv`);
}

export async function exportPassbookToExcel(
  rows: PassbookRow[],
  metadata?: PassbookMetadata
): Promise<void> {
  // Dynamically load exceljs only on export so initial page startup stays fast and resilient
  const excelMod = await import('exceljs');
  const ExcelJS =
    (excelMod as unknown as { default?: typeof import('exceljs') }).default ?? excelMod;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Handwritten Digit Recognition System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Passbook Transactions');

  if (metadata && (metadata.bankName || metadata.accountNumber || metadata.currency || metadata.pagePeriod)) {
    const metaHeader = sheet.addRow([
      'Bank',
      metadata.bankName || '-',
      'Account Ref',
      metadata.accountNumber || '-',
      'Currency',
      metadata.currency || '-',
      'Period',
      metadata.pagePeriod || '-',
    ]);
    metaHeader.font = { bold: true, size: 10, color: { argb: 'FF334155' } };
    sheet.addRow([]);
  }

  const headerRow = sheet.addRow([
    'Row Number',
    'Date',
    'Description',
    'Debit',
    'Credit',
    'Balance',
    'Other Extracted Numbers',
    'Confidence (%)',
  ]);

  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF4338CA' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  headerRow.height = 24;

  for (const row of rows) {
    const dataRow = sheet.addRow([
      row.rowNumber,
      row.date,
      row.description,
      row.debit,
      row.credit,
      row.balance,
      row.otherNumbers,
      row.confidence,
    ]);
    dataRow.getCell(1).alignment = { horizontal: 'center' };
    dataRow.getCell(4).alignment = { horizontal: 'right' };
    dataRow.getCell(5).alignment = { horizontal: 'right' };
    dataRow.getCell(6).alignment = { horizontal: 'right' };
    dataRow.getCell(8).alignment = { horizontal: 'right' };
  }

  sheet.columns = [
    { width: 13 },
    { width: 16 },
    { width: 32 },
    { width: 15 },
    { width: 15 },
    { width: 16 },
    { width: 24 },
    { width: 16 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `passbook-extraction-${stamp}.xlsx`);
}

export function exportDocumentNumbersToCsv(items: ExtractedDocumentNumber[]): void {
  const headers = ['Order', 'Value', 'Detected Label', 'Source Type', 'Confidence (%)'];
  const lines = [headers.map(escapeCsvCell).join(',')];

  items.forEach((item, idx) => {
    lines.push(
      [idx + 1, item.value, item.label, item.sourceType, item.confidence]
        .map(escapeCsvCell)
        .join(',')
    );
  });

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `document-numbers-${stamp}.csv`);
}

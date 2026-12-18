import type {
  TimesheetHoursAccountRow,
  TimesheetHoursItemRow,
  TimesheetHoursPersonRow,
  TimesheetHoursReportRow,
} from '@qrew/types';

export type ExportCell = string | number | null;
export type ExportTable = { title: string; headers: string[]; rows: ExportCell[][] };

function metrics(row: TimesheetHoursReportRow): ExportCell[] {
  return [row.hours, row.billableHours, row.billAmount];
}

export function flattenAccounts(accounts: TimesheetHoursAccountRow[]): ExportTable {
  const rows: ExportCell[][] = [];
  for (const account of accounts) {
    for (const item of account.items) {
      for (const person of item.people) {
        rows.push([account.accountName, item.item, person.name, ...metrics(person)]);
      }
    }
  }
  return { title: 'Hours by account', headers: ['Account', 'Item', 'Person', 'Hours', 'Billable hours', 'Amount'], rows };
}

export function flattenItems(items: TimesheetHoursItemRow[]): ExportTable {
  const rows: ExportCell[][] = [];
  for (const item of items) {
    for (const account of item.accounts) {
      for (const person of account.people) {
        rows.push([item.item, account.accountName, person.name, ...metrics(person)]);
      }
    }
  }
  return { title: 'Hours by item', headers: ['Item', 'Account', 'Person', 'Hours', 'Billable hours', 'Amount'], rows };
}

export function flattenPeople(
  people: TimesheetHoursPersonRow[],
  title: string,
  mode: 'loaded' | 'missing' | 'allocated' | 'amounts',
): ExportTable {
  const rows: ExportCell[][] = [];
  for (const person of people) {
    if (mode === 'allocated') {
      for (const gap of person.allocatedGaps) {
        rows.push([person.name, gap.accountName, 'No hours', 0, 0, person.billAmount]);
      }
      continue;
    }
    if (person.accounts.length === 0) {
      rows.push([person.name, '', '', ...metrics(person)]);
      continue;
    }
    for (const account of person.accounts) {
      for (const item of account.items) {
        rows.push([person.name, account.accountName, item.item, ...metrics(item)]);
      }
    }
  }
  return {
    title,
    headers: mode === 'allocated' ? ['Person', 'Account', 'Status', 'Hours', 'Billable hours', 'Amount'] : ['Person', 'Account', 'Item', 'Hours', 'Billable hours', 'Amount'],
    rows,
  };
}

function downloadBlob(filename: string, mime: string, contents: string | Uint8Array) {
  const blob = new Blob([contents as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function csvEscape(value: ExportCell) {
  const text = value == null ? '' : String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function tableToCsv(table: ExportTable) {
  const lines = [
    csvEscape(table.title),
    table.headers.map(csvEscape).join(','),
    ...table.rows.map((row) => row.map(csvEscape).join(',')),
  ];
  return `\uFEFF${lines.join('\n')}`;
}

function xmlEscape(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cellXml(value: ExportCell) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  return `<Cell><Data ss:Type="String">${xmlEscape(value == null ? '' : String(value))}</Data></Cell>`;
}

export function tableToSpreadsheetMl(table: ExportTable) {
  const header = `<Row>${table.headers.map((header) => cellXml(header)).join('')}</Row>`;
  const body = table.rows.map((row) => `<Row>${row.map(cellXml).join('')}</Row>`).join('');
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${xmlEscape(table.title.slice(0, 31))}">
  <Table>
   ${header}
   ${body}
  </Table>
 </Worksheet>
</Workbook>`;
}

function pdfEscape(text: string) {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function tableToPdf(table: ExportTable) {
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 36;
  const fontSize = 9;
  const lineHeight = 12;
  const allLines = [
    table.title,
    table.headers.join(' | '),
    ...table.rows.map((row) => row.map((cell) => (cell == null ? '' : String(cell))).join(' | ')),
  ];
  const linesPerPage = Math.max(1, Math.floor((pageHeight - margin * 2) / lineHeight) - 1);
  const pages: string[][] = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }

  const objects: string[] = [];
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
  const pageIds = pages.map((_, index) => 3 + index * 2);
  const contentIds = pages.map((_, index) => 4 + index * 2);
  objects.push(
    `2 0 obj << /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >> endobj`,
  );

  pages.forEach((lines, pageIndex) => {
    const pageId = pageIds[pageIndex];
    const contentId = contentIds[pageIndex];
    objects.push(
      `${pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents ${contentId} 0 R >> endobj`,
    );
    const commands = ['BT', `/F1 ${fontSize} Tf`, `${margin} ${pageHeight - margin} Td`, `${lineHeight} TL`];
    lines.forEach((line, lineIndex) => {
      const clipped = line.length > 140 ? `${line.slice(0, 137)}...` : line;
      commands.push(lineIndex === 0 ? `(${pdfEscape(clipped)}) Tj` : `T* (${pdfEscape(clipped)}) Tj`);
    });
    commands.push('ET');
    const stream = commands.join('\n');
    objects.push(`${contentId} 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`);
  });

  let body = '%PDF-1.4\n';
  const xref: number[] = [0];
  for (const object of objects) {
    xref.push(body.length);
    body += `${object}\n`;
  }
  const xrefStart = body.length;
  const xrefTable = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...xref.slice(1).map((pos) => `${String(pos).padStart(10, '0')} 00000 n `),
  ].join('\n');
  return `${body}${xrefTable}\ntrailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
}

export function downloadExcel(filename: string, table: ExportTable) {
  downloadBlob(filename.endsWith('.xls') ? filename : `${filename}.xls`, 'application/vnd.ms-excel', tableToSpreadsheetMl(table));
}

export function downloadPdf(filename: string, table: ExportTable) {
  downloadBlob(filename.endsWith('.pdf') ? filename : `${filename}.pdf`, 'application/pdf', tableToPdf(table));
}

export function moneyLabel(value: number | null) {
  if (value == null) {
    return 'Restricted';
  }
  return value.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

/**
 * Plain-English workbook summary for the Review screen and the Calculator.
 *
 * Built from the same explanation report the Explanation tab uses, so the settings,
 * table sizes and result counts shown on every screen always agree.
 */
import type { Workbook } from '../workbook/types.js';
import type { Analysis, Graph } from '../graph/types.js';
import {
  buildExplanationContext,
  detectRowEntity,
  formatValue,
  generateExplanationReport,
  inferDateFormats,
  isDateFormat,
} from './index.js';

export type SettingKind = 'date' | 'number' | 'text' | 'boolean';

export interface SummarySetting {
  /** Input id used by the generated code and the compute endpoint (when known) */
  id?: string;
  cell: string;
  label: string;
  value: unknown;
  /** Value formatted with the cell's number format ("Dec 1, 2026", "$32.50") */
  display: string;
  kind: SettingKind;
}

export interface SummaryTable {
  sheet: string;
  entity: string;
  rows: number;
  /** Headers of the columns that feed the formulas */
  columns: string[];
  preview: { headers: string[]; rows: string[][] };
}

export interface SummaryPerRow {
  sheet: string;
  entity: string;
  rows: number;
  columns: string[];
}

export interface WorkbookSummary {
  settings: SummarySetting[];
  tables: SummaryTable[];
  /** formats: number format per result cell ("Summary!B8" → "0.0%"), for formatting recomputed values */
  results: {
    count: number;
    sheets: string[];
    perRow: SummaryPerRow[];
    formats: Record<string, string>;
  };
}

const PREVIEW_ROWS = 10;

function colOf(addr: string): string {
  return addr.match(/^[A-Z]+/)?.[0] ?? '';
}
function rowOf(addr: string): number {
  return parseInt(addr.match(/\d+$/)?.[0] ?? '0', 10);
}
function colIndex(col: string): number {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function summarizeWorkbook(
  workbook: Workbook,
  graph: Graph,
  analysis: Analysis,
  inputsInfo?: Array<{ id: string; ref: string; label?: string }>,
): WorkbookSummary {
  const ctx = buildExplanationContext(workbook);
  inferDateFormats(ctx, graph);
  const report = generateExplanationReport(
    workbook,
    graph,
    analysis,
    analysis.outputs.map((o) => o.address),
    inputsInfo,
  );

  // Settings
  const settings: SummarySetting[] = report.inputs.settings.map((s) => {
    const format = ctx.numberFormats.get(s.cell);
    let kind: SettingKind;
    if (typeof s.value === 'boolean') kind = 'boolean';
    else if (typeof s.value === 'number') {
      // Only the workbook's (or inferred) date format makes a number a date
      kind = isDateFormat(format) ? 'date' : 'number';
    } else kind = 'text';
    const item: SummarySetting = {
      cell: s.cell,
      label: s.label ?? `Cell ${s.cell.split('!')[1] ?? s.cell}`,
      value: s.value,
      display: kind === 'text' ? String(s.value ?? '') : formatValue(s.value, format),
      kind,
    };
    if (inputsInfo?.some((i) => i.ref === s.cell)) item.id = s.id;
    return item;
  });

  // Data tables: the non-setting inputs, grouped by sheet
  const settingCells = new Set(settings.map((s) => s.cell));
  const tableCells = new Map<string, string[]>();
  for (const input of analysis.inputs) {
    if (settingCells.has(input.address)) continue;
    const [sheet = '', addr = ''] = input.address.split('!');
    const list = tableCells.get(sheet) ?? [];
    list.push(addr);
    tableCells.set(sheet, list);
  }

  const tables: SummaryTable[] = [];
  for (const [sheet, addrs] of tableCells) {
    const ws = workbook.sheets.get(sheet);
    const cols = [...new Set(addrs.map(colOf))].sort((a, b) => colIndex(a) - colIndex(b));
    const rows = [...new Set(addrs.map(rowOf))].sort((a, b) => a - b);
    const headers = cols.map((c) => ctx.columnLabels.get(`${sheet}!${c}`) ?? c);
    const previewRows = rows.slice(0, PREVIEW_ROWS).map((r) =>
      cols.map((c) => {
        const addr = `${c}${r}`;
        const cell = ws?.cells.get(addr);
        if (!cell || cell.value === null || cell.value === undefined) return '';
        return formatValue(cell.value, ctx.numberFormats.get(`${sheet}!${addr}`));
      }),
    );
    tables.push({
      sheet,
      entity: detectRowEntity(sheet, ctx.columnLabels.get(`${sheet}!A`)),
      rows: rows.length,
      columns: headers,
      preview: { headers, rows: previewRows },
    });
  }

  // Results: top-level results, and per-row calculations grouped by sheet
  const resultSheets = [...new Set(report.results.map((r) => r.cell.split('!')[0] ?? ''))];
  const perRowBySheet = new Map<string, SummaryPerRow>();
  for (const step of report.steps) {
    if (!step.perRow) continue;
    const sheet = step.cell.split('!')[0] ?? '';
    const entry = perRowBySheet.get(sheet) ?? {
      sheet,
      entity: step.perRow.entity,
      rows: 0,
      columns: [],
    };
    entry.rows = Math.max(entry.rows, step.perRow.count);
    entry.columns.push(step.label ?? step.cell);
    perRowBySheet.set(sheet, entry);
  }

  const formats: Record<string, string> = {};
  for (const o of analysis.outputs) {
    const f = ctx.numberFormats.get(o.address);
    if (f) formats[o.address] = f;
  }

  return {
    settings,
    tables,
    results: {
      count: report.results.length,
      sheets: resultSheets,
      perRow: [...perRowBySheet.values()],
      formats,
    },
  };
}

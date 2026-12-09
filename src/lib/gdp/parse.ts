/** 内閣府「四半期別GDP速報」の統計表（CSV）を読む（純粋関数） */

export type Observation = { period: string; dimension: string; value: number };

/** 読む需要項目（英語の見出しで列を探す。"" は国内総生産） */
export const GDP_COMPONENTS = [
  { key: "", en: "GDP(Expenditure Approach)", label: "国内総生産（GDP）" },
  { key: "consumption", en: "PrivateConsumption", label: "民間最終消費支出（個人消費）" },
  { key: "housing", en: "PrivateResidentialInvestment", label: "民間住宅" },
  { key: "capex", en: "Private Non-Resi.Investment", label: "民間企業設備（設備投資）" },
  { key: "inventories", en: "Changein PrivateInventories", label: "民間在庫変動" },
  { key: "government", en: "GovernmentConsumption", label: "政府最終消費支出" },
  { key: "publicInvestment", en: "PublicInvestment", label: "公的固定資本形成（公共投資）" },
  { key: "publicInventories", en: "Changein PublicInventories", label: "公的在庫変動" },
  { key: "netExports", en: "Net Exports", label: "純輸出（外需）" },
  { key: "exports", en: "Exports", label: "輸出" },
  { key: "imports", en: "Imports", label: "輸入" },
  { key: "domesticDemand", en: "DomesticDemand", label: "国内需要（内需）" },
] as const;

/** 1行の CSV を、引用符の中のカンマを考えて分ける */
export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      cells.push(current);
      current = "";
    } else current += ch;
  }
  cells.push(current);
  return cells;
}

const toNumber = (cell: string | undefined): number | null => {
  const text = (cell ?? "").replace(/[,\s]/g, "");
  if (!text || text.includes("*")) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};

/** "1994/ 1- 3." "4- 6." "10-12." → 年と四半期 */
export function parseQuarterLabel(label: string, carryYear: number | null): { year: number; quarter: number } | null {
  const text = label.replace(/\s+/g, "");
  const match = /^(?:(\d{4})\/)?(\d{1,2})-(\d{1,2})\.?$/.exec(text);
  if (!match) return null;
  const year = match[1] ? Number(match[1]) : carryYear;
  const quarters: Record<string, number> = { "1-3": 1, "4-6": 2, "7-9": 3, "10-12": 4 };
  const quarter = quarters[`${match[2]}-${match[3]}`];
  if (year == null || !quarter) return null;
  return { year, quarter };
}

/**
 * 統計表 CSV（四半期）を読む。見出しの英語名で需要項目の列を決める。
 * 国内総生産の列が見つからなければ null（形式の変化）。
 */
export function parseQuarterlyCsv(text: string): Observation[] | null {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map(splitCsvLine);
  const firstData = lines.findIndex((cells) => parseQuarterLabel(cells[0] ?? "", null)?.year != null);
  if (firstData < 0) return null;
  const header = lines.slice(0, firstData);
  const columns: { key: string; col: number }[] = [];
  for (const component of GDP_COMPONENTS) {
    for (const row of header) {
      const col = row.findIndex((cell, i) => i > 0 && cell.trim() === component.en);
      if (col > 0) {
        columns.push({ key: component.key, col });
        break;
      }
    }
  }
  if (!columns.some((c) => c.key === "" && c.col === 1)) return null;
  const result: Observation[] = [];
  let year: number | null = null;
  for (const cells of lines.slice(firstData)) {
    const quarter = parseQuarterLabel(cells[0] ?? "", year);
    if (!quarter) continue;
    year = quarter.year;
    for (const { key, col } of columns) {
      const value = toNumber(cells[col]);
      if (value != null) result.push({ period: `${quarter.year}Q${quarter.quarter}`, dimension: key, value });
    }
  }
  return result.length ? result : null;
}

/** 統計表一覧のページから、表の CSV の URL を探す（例：gaku-mk → tables/gaku-mk2632.csv） */
export function findQeCsv(menuHtml: string, menuUrl: string, name: string): string | null {
  const match = new RegExp(`href="(tables/${name}\\d+\\.csv)"`).exec(menuHtml);
  return match ? new URL(match[1], menuUrl).toString() : null;
}

/** 四半期別GDP速報のトップから「統計表一覧（最新の結果）」の URL を探す */
export function findQeMenu(topHtml: string, topUrl: string): string | null {
  const match = /href="([^"]*gdemenuja\.html)"/.exec(topHtml);
  return match ? new URL(match[1], topUrl).toString() : null;
}

/** "2026Q3" → 202609（四半期の最後の月。グラフの並びに使う） */
export function quarterToYm(period: string): number | null {
  const match = /^(\d{4})Q([1-4])$/.exec(period);
  return match ? Number(match[1]) * 100 + Number(match[2]) * 3 : null;
}

/** 202609 → "2026年7-9月期" */
export function formatQuarter(ym: number): string {
  const year = Math.floor(ym / 100);
  const end = ym % 100;
  return `${year}年${end - 2}-${end}月期`;
}

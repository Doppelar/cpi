/**
 * 総務省統計局「家計調査（家計収支編）」の Excel を読む（純粋関数）。
 * 第1表：主要家計指標（二人以上の世帯、直近25か月）
 * 第2表：その月の収入と支出の内訳（二人以上の世帯・勤労者世帯・無職世帯）
 */

export type Cell = string | number;

/** 第1表から読む系列（列の位置と、見出しに含まれるはずの言葉） */
export const TABLE1_COLUMNS = [
  { code: "consumption", col: 8, header: "消費支出", name: "消費支出" },
  { code: "consumptionEx", col: 9, header: "除く", name: "消費支出（除く住居等）" },
  { code: "food", col: 10, header: "食料", name: "食料" },
  { code: "housing", col: 11, header: "住居", name: "住居" },
  { code: "utilities", col: 12, header: "光熱", name: "光熱・水道" },
  { code: "furniture", col: 13, header: "家具", name: "家具・家事用品" },
  { code: "clothing", col: 14, header: "被服", name: "被服及び履物" },
  { code: "medical", col: 15, header: "保健医療", name: "保健医療" },
  { code: "transport", col: 16, header: "交通", name: "交通・通信" },
  { code: "education", col: 17, header: "教育", name: "教育" },
  { code: "recreation", col: 18, header: "教養娯楽", name: "教養娯楽" },
  { code: "other", col: 19, header: "その他", name: "その他の消費支出" },
  { code: "income", col: 28, header: "実収入", name: "実収入（勤労者世帯）" },
  { code: "disposable", col: 29, header: "可処分", name: "可処分所得（勤労者世帯）" },
  { code: "workerConsumption", col: 30, header: "消費支出", name: "消費支出（勤労者世帯）" },
  { code: "propensity", col: 31, header: "性向", name: "平均消費性向（勤労者世帯）" },
  { code: "cpi", col: 36, header: "物価", name: "消費者物価指数（持家の帰属家賃を除く総合）" },
] as const;

export type Table1Code = (typeof TABLE1_COLUMNS)[number]["code"];

/** 10大費目（第1表の並び順） */
export const CATEGORY_CODES = [
  "food",
  "housing",
  "utilities",
  "furniture",
  "clothing",
  "medical",
  "transport",
  "education",
  "recreation",
  "other",
] as const satisfies readonly Table1Code[];

export type CategoryCode = (typeof CATEGORY_CODES)[number];

export function table1Name(code: Table1Code): string {
  return TABLE1_COLUMNS.find((column) => column.code === code)?.name ?? code;
}

export type KakeiMonthlyRow = {
  ym: number;
  code: Table1Code;
  /** 金額（円）。平均消費性向は%、消費者物価指数は指数 */
  amount: number | null;
  /** 前年同月比（名目、%）。平均消費性向は前年同月とのポイント差 */
  nominalYoy: number | null;
  /** 前年同月比（実質、%） */
  realYoy: number | null;
  /** 消費支出の実質増減率への寄与度（%、最新月だけ） */
  contrib: number | null;
};

/** 全角数字・空白をそろえる */
export function normalize(text: unknown): string {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, "");
}

function toNumber(value: Cell | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = normalize(value).replace(/,/g, "");
  if (text === "" || text === "-" || text === "…") return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

type Section = "amount" | "nominal" | "real" | "contrib";

function sectionOf(text: string): Section | null {
  if (text.includes("寄与度")) return "contrib";
  if (text.includes("名目増減率")) return "nominal";
  if (text.includes("実質増減率")) return "real";
  if (text.includes("実数")) return "amount";
  return null;
}

/** 第1表を読む。列の並びが変わっていたら、まちがった数字を入れないよう止める */
export function parseTable1(rows: readonly (readonly Cell[])[]): KakeiMonthlyRow[] {
  const firstData = rows.findIndex((row) => /^\d{4}年$/.test(normalize(row[3])));
  if (firstData < 0) throw new Error("家計調査 第1表：データの行が見つかりません");
  const headers = TABLE1_COLUMNS.map(({ col }) =>
    rows
      .slice(0, firstData)
      .map((row) => normalize(row[col]))
      .join("")
  );
  TABLE1_COLUMNS.forEach((column, i) => {
    if (!headers[i].includes(column.header)) {
      throw new Error(
        `家計調査 第1表：${column.col + 1}列目の見出しが「${column.header}」ではありません（${headers[i] || "空"}）`
      );
    }
  });

  const merged = new Map<string, KakeiMonthlyRow>();
  let section: Section | null = null;
  let year = 0;
  for (const row of rows) {
    const joined = row.map(normalize).join("");
    const month = Number(normalize(row[4]));
    const yearMatch = normalize(row[3]).match(/^(\d{4})年$/);
    if (!(month >= 1 && month <= 12) || toNumber(row[8]) == null) {
      section = sectionOf(joined) ?? section;
      continue;
    }
    if (yearMatch) year = Number(yearMatch[1]);
    if (!year || !section) continue;
    const ym = year * 100 + month;
    for (const { code, col } of TABLE1_COLUMNS) {
      const key = `${ym}:${code}`;
      const entry =
        merged.get(key) ??
        ({ ym, code, amount: null, nominalYoy: null, realYoy: null, contrib: null } as KakeiMonthlyRow);
      const value = toNumber(row[col]);
      if (section === "amount") entry.amount = value;
      if (section === "nominal") entry.nominalYoy = value;
      if (section === "real") entry.realYoy = value;
      if (section === "contrib") entry.contrib = value;
      merged.set(key, entry);
    }
  }
  const result = [...merged.values()].filter(
    (row) =>
      row.amount != null || row.nominalYoy != null || row.realYoy != null || row.contrib != null
  );
  if (!result.some((row) => row.code === "consumption" && row.amount != null)) {
    throw new Error("家計調査 第1表：消費支出の金額がありません");
  }
  return result.sort((a, b) => a.ym - b.ym);
}

/* ───────── 第2表 ───────── */

export type Household = "all" | "workers" | "noOccupation";

/** 第2表の列（実数・増減率・寄与度） */
const TABLE2_HOUSEHOLD_COLUMNS: Record<Household, readonly [number, number, number]> = {
  all: [12, 13, 14],
  workers: [16, 17, 18],
  noOccupation: [20, 21, 22],
};

/**
 * 増減率の種類。
 * real：実質、nominal：名目（表の「*」）、previous：前年同月の実数（表の「**」）
 */
export type RateKind = "real" | "nominal" | "previous";

export type ItemValues = {
  amount: number | null;
  rate: number | null;
  contrib: number | null;
};

export type KakeiItemRow = {
  /** 表の上からの順番 */
  seq: number;
  name: string;
  /** 字下げの深さ（大きいほど細かい項目）。消費支出は3、10大費目は4、中分類は5 */
  level: number;
  /** 円以外の単位（人・%・歳） */
  unit: string | null;
  rateKind: RateKind;
  values: Record<Household, ItemValues>;
};

/** "*  -4.8" や "** 7,232" を、値と印に分ける */
export function parseMarked(text: Cell | undefined): {
  value: number | null;
  mark: "" | "*" | "**";
} {
  const raw = String(text ?? "").normalize("NFKC").trim();
  const mark = raw.startsWith("**") ? "**" : raw.startsWith("*") ? "*" : "";
  return { value: toNumber(raw.replace(/^\*+/, "")), mark };
}

/** 項目名から注の記号などを除く */
export function cleanItemName(text: string): string {
  return normalize(text)
    .replace(/^\(特掲\)/, "")
    .replace(/※/g, "");
}

/** 第2表の「2026 年 10 月 分」から年月を読む */
export function parseTable2Month(rows: readonly (readonly Cell[])[]): number | null {
  for (const row of rows.slice(0, 15)) {
    for (const cell of row) {
      const match = normalize(cell).match(/^(\d{4})年(\d{1,2})月分$/);
      if (match) return Number(match[1]) * 100 + Number(match[2]);
    }
  }
  return null;
}

/**
 * 第2表を読む（表示用の文字で読んだ行を渡す。「*」「**」の印を見分けるため）。
 * 「エンゲル係数」の行のあとの「特掲」の表は読まない。
 */
export function parseTable2(rows: readonly (readonly Cell[])[]): {
  ym: number;
  items: KakeiItemRow[];
} {
  const ym = parseTable2Month(rows);
  if (!ym) throw new Error("家計調査 第2表：年月が見つかりません");
  const items: KakeiItemRow[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    let level = -1;
    let name = "";
    for (let col = 1; col <= 7; col++) {
      const text = normalize(row[col]);
      if (text === "" || text === "(特掲)" || text === "(再掲)") continue;
      level = col;
      name = cleanItemName(text);
      break;
    }
    if (level < 0 || /^(注|Notes|\(|[a-f]\))/.test(name) || name === "円") continue;

    const values = {} as Record<Household, ItemValues>;
    let rateKind: RateKind = "real";
    let hasValue = false;
    for (const [household, [amountCol, rateCol, contribCol]] of Object.entries(
      TABLE2_HOUSEHOLD_COLUMNS
    ) as [Household, readonly [number, number, number]][]) {
      const amount = parseMarked(row[amountCol]);
      const rate = parseMarked(row[rateCol]);
      const contrib = parseMarked(row[contribCol]);
      if (rate.mark === "**") rateKind = "previous";
      else if (rate.mark === "*" && rateKind === "real") rateKind = "nominal";
      values[household] = { amount: amount.value, rate: rate.value, contrib: contrib.value };
      if (amount.value != null || rate.value != null) hasValue = true;
    }
    if (!hasValue || seen.has(name)) continue;
    const unitText = normalize(`${row[8] ?? ""}${row[9] ?? ""}`).match(/\((人|%|％|歳)\)/);
    seen.add(name);
    items.push({
      seq: items.length + 1,
      name,
      level,
      unit: unitText ? unitText[1].replace("％", "%") : null,
      rateKind,
      values,
    });
    if (name.startsWith("エンゲル係数")) break;
  }
  if (!items.some((item) => item.name === "消費支出")) {
    throw new Error("家計調査 第2表：消費支出の行が見つかりません");
  }
  return { ym, items };
}

/**
 * 第2表の消費支出の内訳を、10大費目とその下の中分類の木にする。
 * 「消費支出」の行から「非消費支出」の手前までを使う。
 */
export function consumptionTree(items: readonly KakeiItemRow[]) {
  const start = items.findIndex((item) => item.name === "消費支出");
  if (start < 0) return [];
  const categories: { item: KakeiItemRow; children: KakeiItemRow[] }[] = [];
  for (const item of items.slice(start + 1)) {
    if (item.level <= 3 && item.name !== "消費支出(除く住居等)") break;
    if (item.level === 4) categories.push({ item, children: [] });
    else if (item.level === 5 && categories.length > 0) {
      categories[categories.length - 1].children.push(item);
    }
  }
  return categories;
}

/* ───────── 家計調査報告（PDF）の1ページ目 ───────── */

export type KakeiSummaryRow = {
  ym: number;
  /** 消費支出の対前年同月実質増減率の3か月後方移動平均（%） */
  realMa3: number | null;
  /** 消費支出（季節調整済実質指数、2025年＝100） */
  saIndex: number | null;
  /** 季節調整済実質指数の前月比（%） */
  saMom: number | null;
};

function shiftYm(ym: number, months: number): number {
  const index = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + months;
  return Math.floor(index / 12) * 100 + (index % 12) + 1;
}

/**
 * PDF の1ページ目の文字から、図1・図2の下の表を読む。
 * 13か月分の数字が並ぶ行が4つ（実質増減率・3か月後方移動平均・季節調整済実質指数・前月比）ある。
 */
export function parseSummaryPdf(text: string): KakeiSummaryRow[] {
  const normalized = text.normalize("NFKC");
  const title = normalized.match(/(\d{4})年\(令和\d+年\)(\d{1,2})月分/);
  if (!title) throw new Error("家計調査報告（PDF）：年月が見つかりません");
  const latest = Number(title[1]) * 100 + Number(title[2]);
  const lines = normalized
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter((cells) => cells.length >= 6 && cells.every((cell) => /^-?\d+(\.\d+)?$/.test(cell)))
    .map((cells) => cells.map(Number));
  if (lines.length !== 4 || lines.some((line) => line.length !== lines[0].length)) {
    throw new Error(`家計調査報告（PDF）：表の形が想定と違います（${lines.length}行）`);
  }
  const [, ma3, index, mom] = lines;
  if (index.some((value) => value < 50 || value > 150)) {
    throw new Error("家計調査報告（PDF）：季節調整済実質指数の値が想定の範囲外です");
  }
  return index.map((value, i) => ({
    ym: shiftYm(latest, i - (index.length - 1)),
    realMa3: ma3[i],
    saIndex: value,
    saMom: mom[i],
  }));
}

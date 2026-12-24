/**
 * e-Stat API 3.0 の応答と、統計局の銘柄の Excel を読む（外部に依存しない関数だけを置く）。
 */

export class EStatApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null
  ) {
    super(message);
    this.name = "EStatApiError";
  }
}

type Json = Record<string, unknown>;

const asArray = <T>(value: T | T[] | undefined | null): T[] =>
  value == null ? [] : Array.isArray(value) ? value : [value];

const text = (value: unknown): string => {
  if (value == null) return "";
  if (typeof value === "object" && "$" in (value as Json)) return String((value as Json).$ ?? "");
  return String(value);
};

/** 全角の数字・記号を半角にする（「１月」「２，０００」など） */
export function toHalfWidth(value: string): string {
  return value
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ",")
    .replace(/．/g, ".")
    .replace(/　/g, " ");
}

/** "2026年11月" → 202611（年月の名前から読む。コードの形は決め打ちしない） */
export function ymFromName(name: string): number | null {
  const match = toHalfWidth(name).match(/^\s*(\d{4})年\s*(\d{1,2})月\s*$/);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return Number(match[1]) * 100 + month;
}

/**
 * e-Stat の RESULT.STATUS を確かめる。
 * 0: 正常 / 1: 該当データなし / 2: 一部の条件を無視して正常終了 / 100 以上: エラー
 */
export function checkResult(result: unknown): "ok" | "empty" {
  const status = Number((result as Json | undefined)?.STATUS);
  const message = text((result as Json | undefined)?.ERROR_MSG);
  if (status === 0 || status === 2) return "ok";
  if (status === 1) return "empty";
  throw new EStatApiError(
    `e-Stat API がエラーを返しました（STATUS ${Number.isFinite(status) ? status : "不明"}: ${message || "理由不明"}）`,
    Number.isFinite(status) ? status : null
  );
}

export type RetailItem = {
  /** e-Stat の銘柄コード（例: "01303"） */
  code: string;
  /** 統計局の銘柄符号（例: "1303"） */
  number: string;
  /** 番号を除いた名前（例: "牛乳(紙パック入り)"） */
  name: string;
  /** 【YYYY年MM月調査終了】の年月 */
  endedYm: number | null;
  /** 【表章単位：…】の中身 */
  unitNote: string | null;
  /** 「※YYYY年MM月までは…」とある年月（その翌月から表し方が変わる） */
  unitChangedAfterYm: number | null;
};

export type RetailArea = { code: string; name: string };
export type RetailTime = { code: string; ym: number };

export type RetailMeta = {
  statsDataId: string;
  statCode: string;
  statName: string;
  statisticsName: string;
  title: string;
  openDate: string;
  updatedDate: string;
  tabCode: string;
  cat01Code: string;
  /** データの種別「価格」の単位（例: "円"） */
  priceUnit: string | null;
  items: RetailItem[];
  areas: RetailArea[];
  times: RetailTime[];
};

/** 銘柄の名前を読む（"1003 うるち米(複数原料米)【2011年12月調査終了】" など） */
export function parseItemName(code: string, rawName: string): RetailItem {
  const raw = rawName.trim();
  const numberMatch = raw.match(/^(\d{3,5})\s+(.*)$/);
  const number = numberMatch ? numberMatch[1] : code.replace(/^0+(?=\d{4})/, "");
  let name = numberMatch ? numberMatch[2] : raw;
  const ended = toHalfWidth(name).match(/【\s*(\d{4})年\s*(\d{1,2})月調査終了\s*】/);
  const unitNote = name.match(/【表章単位：([^】]+)】/);
  const unitChange = toHalfWidth(unitNote?.[1] ?? "").match(/※\s*(\d{4})年\s*(\d{1,2})月までは/);
  name = name.replace(/【[^】]*】/g, "").trim();
  return {
    code,
    number,
    name,
    endedYm: ended ? Number(ended[1]) * 100 + Number(ended[2]) : null,
    unitNote: unitNote ? unitNote[1].trim() : null,
    unitChangedAfterYm: unitChange ? Number(unitChange[1]) * 100 + Number(unitChange[2]) : null,
  };
}

type ClassObj = { "@id": string; "@name": string; CLASS: Json | Json[] };

/** getMetaInfo の応答から、表の説明と分類（品目・地域・年月）を読む */
export function parseMetaInfo(json: unknown): RetailMeta {
  const root = (json as Json)?.GET_META_INFO as Json | undefined;
  if (!root) throw new EStatApiError("e-Stat API の応答の形が想定と違います（GET_META_INFO がない）", null);
  if (checkResult(root.RESULT) === "empty") {
    throw new EStatApiError("e-Stat API に統計表のメタ情報がありませんでした", 1);
  }
  const metadata = root.METADATA_INF as Json;
  const table = metadata?.TABLE_INF as Json;
  const classes = asArray((metadata?.CLASS_INF as Json)?.CLASS_OBJ as ClassObj | ClassObj[]);
  const byId = new Map(classes.map((obj) => [obj["@id"], asArray(obj.CLASS)]));
  const need = (id: string) => {
    const list = byId.get(id);
    if (!list || list.length === 0) {
      throw new EStatApiError(`統計表の分類「${id}」が見つかりません（表の形が変わった可能性があります）`, null);
    }
    return list;
  };
  const tabs = need("tab");
  const kinds = need("cat01");
  const price = kinds.find((kind) => String(kind["@name"]).trim() === "価格") ?? (kinds.length === 1 ? kinds[0] : null);
  if (!price) throw new EStatApiError("データの種別に「価格」が見つかりません", null);
  const tab = tabs.find((item) => String(item["@name"]).trim() === "価格") ?? (tabs.length === 1 ? tabs[0] : null);
  if (!tab) throw new EStatApiError("表章項目に「価格」が見つかりません", null);

  const items = need("cat02").map((item) => parseItemName(String(item["@code"]), String(item["@name"])));
  const areas = need("area").map((area) => ({ code: String(area["@code"]), name: String(area["@name"]).trim() }));
  const times = need("time")
    .map((time) => ({ code: String(time["@code"]), ym: ymFromName(String(time["@name"])) }))
    .filter((time): time is RetailTime => time.ym != null)
    .sort((a, b) => a.ym - b.ym);
  if (times.length === 0) throw new EStatApiError("時間軸（月）を読めませんでした", null);

  const statName = table?.STAT_NAME as Json | undefined;
  return {
    statsDataId: String(table?.["@id"] ?? ""),
    statCode: String(statName?.["@code"] ?? ""),
    statName: text(statName),
    statisticsName: text(table?.STATISTICS_NAME),
    title: text(table?.TITLE),
    openDate: text(table?.OPEN_DATE),
    updatedDate: text(table?.UPDATED_DATE),
    tabCode: String(tab["@code"]),
    cat01Code: String(price["@code"]),
    priceUnit: price["@unit"] ? String(price["@unit"]) : null,
    items,
    areas,
    times,
  };
}

export type RetailPoint = {
  ym: number;
  /** 価格（数字が得られない月は null） */
  value: number | null;
  /** 数字でないときの記号（"-", "...", "***" など） */
  mark: string | null;
  /** 記号の意味や注記 */
  note: string | null;
  unit: string | null;
};

/** 統計データの1つの値（どの地域の値か付き） */
export type StatsPoint = RetailPoint & { area: string | null; item: string | null };

export type StatsDataPage = {
  status: "ok" | "empty";
  total: number;
  nextKey: number | null;
  points: StatsPoint[];
};

/** 価格の文字を数にする（"1,234" も読む）。読めなければ null */
export function parsePrice(raw: string): number | null {
  const cleaned = toHalfWidth(raw).replace(/,/g, "").trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * getStatsData の1ページ分を読む。
 * timeCodes は時間コード → 年月（メタ情報から作る）。知らないコードの値は捨てる。
 */
export function parseStatsData(json: unknown, timeCodes: ReadonlyMap<string, number>): StatsDataPage {
  const root = (json as Json)?.GET_STATS_DATA as Json | undefined;
  if (!root) throw new EStatApiError("e-Stat API の応答の形が想定と違います（GET_STATS_DATA がない）", null);
  if (checkResult(root.RESULT) === "empty") {
    return { status: "empty", total: 0, nextKey: null, points: [] };
  }
  const data = root.STATISTICAL_DATA as Json;
  const info = data?.RESULT_INF as Json | undefined;
  const dataInf = data?.DATA_INF as Json | undefined;
  const legend = new Map(
    asArray(dataInf?.NOTE as Json | Json[]).map((note) => [String(note["@char"]), text(note)])
  );
  const annotations = new Map(
    asArray((dataInf?.ANNOTATION_INF as Json | undefined)?.ANNOTATION as Json | Json[]).map((note) => [
      String(note["@annotation"]),
      text(note),
    ])
  );
  const points: StatsPoint[] = [];
  for (const value of asArray(dataInf?.VALUE as Json | Json[])) {
    const ym = timeCodes.get(String(value["@time"]));
    if (ym == null) continue;
    const raw = text(value).trim();
    const price = parsePrice(raw);
    const annotation = value["@annotation"] ? annotations.get(String(value["@annotation"])) : undefined;
    const notes = [price == null ? (legend.get(raw) ?? (raw ? `「${raw}」` : "値なし")) : null, annotation ?? null]
      .filter(Boolean)
      .join("／");
    points.push({
      ym,
      value: price,
      mark: price == null ? raw || null : null,
      note: notes || null,
      unit: value["@unit"] ? String(value["@unit"]) : null,
      area: value["@area"] ? String(value["@area"]) : null,
      item: value["@cat02"] ? String(value["@cat02"]) : null,
    });
  }
  points.sort((a, b) => a.ym - b.ym);
  const next = info?.NEXT_KEY;
  return {
    status: "ok",
    total: Number(info?.TOTAL_NUMBER ?? points.length),
    nextKey: next == null || next === "" ? null : Number(next),
    points,
  };
}

/* ───────── 統計局の銘柄の Excel ───────── */

export type Cell = string | number | boolean | null | undefined;

export type BrandChange = {
  /** e-Stat の銘柄コードの形（5けた。例: "01303"） */
  code: string;
  /** 改正した年月（この月から新しい銘柄の価格） */
  ym: number;
  itemName: string;
  newBrand: string;
  oldBrand: string;
  unit: string;
  /** 銘柄の中身も単位も同じで、品目名だけが変わったもの */
  nameOnly: boolean;
};

/** 単位の欄が「100g ↓ 1kg」のように変更を表しているか */
export function isUnitChange(unit: string): boolean {
  return /↓|→/.test(unit);
}

const cellText = (cell: Cell) => (cell == null ? "" : String(cell)).trim();
const squash = (value: string) => toHalfWidth(value).replace(/\s+/g, "");

/** 統計局の銘柄符号（1303）を e-Stat のコード（01303）の形にする */
export function brandCodeToEStat(value: Cell): string | null {
  const digits = squash(cellText(value));
  if (!/^\d{3,5}$/.test(digits)) return null;
  return digits.padStart(5, "0");
}

function findHeader(rows: Cell[][], predicate: (cells: string[]) => boolean) {
  for (let index = 0; index < Math.min(rows.length, 15); index++) {
    const cells = rows[index].map((cell) => squash(cellText(cell)));
    if (predicate(cells)) return { index, cells };
  }
  return null;
}

/**
 * 「これまでの調査品目及び基本銘柄の新旧対照表」を読む（シートは年ごと、シート名「2026年」など）。
 * 改正月は各月の最初の行にだけ書かれているので、下の行へ引き継ぐ。
 */
export function parseBrandChanges(sheets: readonly { name: string; rows: Cell[][] }[]): {
  changes: BrandChange[];
  skippedSheets: string[];
} {
  const changes: BrandChange[] = [];
  const skippedSheets: string[] = [];
  for (const sheet of sheets) {
    const year = Number(toHalfWidth(sheet.name).match(/(\d{4})年/)?.[1]);
    const header = findHeader(sheet.rows, (cells) => cells.some((cell) => cell.includes("改正月")));
    if (!year || !header) {
      skippedSheets.push(sheet.name.trim());
      continue;
    }
    const col = (word: string) => header.cells.findIndex((cell) => cell.includes(word));
    const codeCol = col("符号");
    const itemCol = col("品目");
    const newCol = col("新基本銘柄");
    const oldCol = col("旧基本銘柄");
    const unitCol = col("単位");
    const monthCol = col("改正月");
    if ([codeCol, newCol, oldCol, monthCol].some((index) => index < 0)) {
      skippedSheets.push(sheet.name.trim());
      continue;
    }
    let month: number | null = null;
    let itemName = "";
    for (const row of sheet.rows.slice(header.index + 1)) {
      const monthText = squash(cellText(row[monthCol]));
      const monthMatch = monthText.match(/^(\d{1,2})月/);
      if (monthMatch) month = Number(monthMatch[1]);
      const code = brandCodeToEStat(row[codeCol]);
      if (!code || month == null) continue;
      const name = itemCol >= 0 ? cellText(row[itemCol]) : "";
      if (name) itemName = name;
      const newBrand = cellText(row[newCol]);
      const oldBrand = cellText(row[oldCol]);
      changes.push({
        code,
        ym: year * 100 + month,
        itemName: (name || itemName).replace(/\s*\n\s*/g, " "),
        newBrand,
        oldBrand,
        unit: unitCol >= 0 ? cellText(row[unitCol]) : "",
        nameOnly: squash(newBrand) === squash(oldBrand) && !isUnitChange(cellText(row[unitCol] ?? "")),
      });
    }
  }
  changes.sort((a, b) => a.code.localeCompare(b.code) || a.ym - b.ym);
  return { changes, skippedSheets };
}

export type ItemSpec = {
  code: string;
  name: string;
  brand: string;
  detail: string;
  surveyMonths: string;
  unit: string;
};

/** 「毎月の調査品目及び基本銘柄」（最新の月のファイル）を読む */
export function parseItemList(rows: Cell[][]): { asOfYm: number | null; specs: ItemSpec[] } {
  let asOfYm: number | null = null;
  for (const row of rows.slice(0, 5)) {
    for (const cell of row) {
      const match = toHalfWidth(cellText(cell)).match(/(\d{4})年\s*(\d{1,2})月調査/);
      if (match) asOfYm = Number(match[1]) * 100 + Number(match[2]);
    }
  }
  const header = findHeader(rows, (cells) => cells.some((cell) => cell === "符号") && cells.some((cell) => cell === "単位"));
  if (!header) return { asOfYm, specs: [] };
  const codeCol = header.cells.indexOf("符号");
  const nameCol = header.cells.findIndex((cell) => cell.startsWith("品"));
  const brandCol = header.cells.findIndex((cell) => cell.startsWith("銘"));
  const unitCol = header.cells.indexOf("単位");
  const sub = rows[header.index + 1]?.map((cell) => squash(cellText(cell))) ?? [];
  const detailCol = sub.findIndex((cell) => cell.includes("細部指定"));
  const monthCol = sub.findIndex((cell) => cell.includes("調査月"));
  const specs: ItemSpec[] = [];
  for (const row of rows.slice(header.index + 1)) {
    const code = brandCodeToEStat(row[codeCol]);
    if (!code) continue;
    specs.push({
      code,
      name: cellText(row[nameCol]),
      brand: cellText(row[brandCol]),
      detail: detailCol >= 0 ? cellText(row[detailCol]) : "",
      surveyMonths: monthCol >= 0 ? cellText(row[monthCol]) : "",
      unit: cellText(row[unitCol]),
    });
  }
  return { asOfYm, specs };
}

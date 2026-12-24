import "server-only";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { fetchRetailMeta } from "./estat";
import { type Cell, parseBrandChanges, parseItemList, type RetailMeta } from "./parse";
import {
  RETAIL_BRAND_CHANGES_URL,
  RETAIL_RESULT_PAGE_URL,
  RETAIL_STAT_CODE,
  RETAIL_STATS_DATA_ID,
  RETAIL_TITLE_KEYWORD,
  latestItemListUrl,
} from "./source";
import { type BrandChangesDoc, type ItemListDoc, readDocument, readMeta, writeDocument, writeMeta } from "./store";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { cache: "no-store", headers: HEADERS, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
  return response.arrayBuffer();
}

const sha256 = (buffer: ArrayBuffer) => createHash("sha256").update(new Uint8Array(buffer)).digest("hex");

function sheets(buffer: ArrayBuffer) {
  const book = XLSX.read(new Uint8Array(buffer));
  return book.SheetNames.map((name) => ({
    name,
    rows: XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: "", raw: true }) as Cell[][],
  }));
}

/** 取り込んだ表が、確かめた統計表と同じものか（違えば止める） */
export function assertExpectedTable(meta: RetailMeta): void {
  if (
    meta.statsDataId !== RETAIL_STATS_DATA_ID ||
    meta.statCode !== RETAIL_STAT_CODE ||
    !meta.title.includes(RETAIL_TITLE_KEYWORD)
  ) {
    throw new Error(
      `統計表 ${RETAIL_STATS_DATA_ID} の中身が想定と違います（${meta.statCode} ${meta.title}）。取り込みを止めました。`
    );
  }
}

export type RetailImportResult = {
  status: "imported" | "unchanged";
  updatedDate: string;
  latestYm: number | null;
  items: number;
  areas: number;
  brandChanges: number | null;
  itemListAsOf: number | null;
  warnings: string[];
};

/**
 * 小売物価統計（主要品目の都市別小売価格）のメタ情報と、統計局の銘柄の資料を取り込む。
 * 価格そのものは、品目・都市を選んだときに必要な分だけ取って保存する（queries.ts）。
 */
export async function importRetail({ force = false } = {}): Promise<RetailImportResult> {
  const warnings: string[] = [];
  const meta = await fetchRetailMeta(RETAIL_STATS_DATA_ID);
  assertExpectedTable(meta);
  const previous = await readMeta(RETAIL_STATS_DATA_ID);
  let changed = false;
  if (force || !previous || previous.meta.updatedDate !== meta.updatedDate) {
    await writeMeta(meta);
    changed = true;
  }

  let brandChanges: number | null = null;
  try {
    const buffer = await download(RETAIL_BRAND_CHANGES_URL);
    const hash = sha256(buffer);
    const stored = await readDocument<BrandChangesDoc>("brand-changes");
    if (force || stored?.sourceHash !== hash) {
      const doc = parseBrandChanges(sheets(buffer));
      if (doc.changes.length === 0) throw new Error("新旧対照表から改正を1件も読めませんでした");
      await writeDocument("brand-changes", RETAIL_BRAND_CHANGES_URL, hash, doc);
      if (doc.skippedSheets.length) warnings.push(`新旧対照表で読めなかったシート: ${doc.skippedSheets.join(", ")}`);
      brandChanges = doc.changes.length;
      changed = true;
    } else {
      brandChanges = stored.data.changes.length;
    }
  } catch (error) {
    warnings.push(`基本銘柄の新旧対照表を取り込めませんでした: ${error instanceof Error ? error.message : error}`);
  }

  let itemListAsOf: number | null = null;
  try {
    const page = new TextDecoder("latin1").decode(await download(RETAIL_RESULT_PAGE_URL));
    const url = latestItemListUrl(page);
    if (!url) throw new Error("結果ページに銘柄一覧のファイルが見つかりません");
    const buffer = await download(url);
    const hash = sha256(buffer);
    const stored = await readDocument<ItemListDoc>("item-list");
    if (force || stored?.sourceHash !== hash) {
      const doc = parseItemList(sheets(buffer)[0]?.rows ?? []);
      if (doc.specs.length === 0) throw new Error("銘柄一覧を読めませんでした");
      await writeDocument("item-list", url, hash, doc);
      itemListAsOf = doc.asOfYm;
      changed = true;
    } else {
      itemListAsOf = stored.data.asOfYm;
    }
  } catch (error) {
    warnings.push(`調査品目及び基本銘柄の一覧を取り込めませんでした: ${error instanceof Error ? error.message : error}`);
  }

  return {
    status: changed ? "imported" : "unchanged",
    updatedDate: meta.updatedDate,
    latestYm: meta.times.at(-1)?.ym ?? null,
    items: meta.items.length,
    areas: meta.areas.length,
    brandChanges,
    itemListAsOf,
    warnings,
  };
}

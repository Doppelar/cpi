import "server-only";
import { createHash } from "node:crypto";
import { createPool } from "@/lib/db";
import type { StatValue } from "../chingin/values";
import { logImport, STATS_SCHEMA_SQL, upsertValues } from "../stats/store";
import { findQeCsv, findQeMenu, parseQuarterlyCsv } from "./parse";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };
export const QE_TOP_URL = "https://www.esri.cao.go.jp/jp/sna/sokuhou/sokuhou_top.html";
export const GDP_IMPORT_KEY = "gdp";

/** 統計表の名前 → 指標ID */
export const QE_TABLES = {
  "gaku-mk": "gdp.nominal",
  "gaku-jk": "gdp.real",
  "ritu-jk": "gdp.real_qoq",
  "nritu-jk": "gdp.real_annualized",
  "kiyo-jk": "gdp.contrib",
  "ritu-jg": "gdp.real_yoy",
  "ritu-mg": "gdp.nominal_yoy",
  "rdef-qg": "gdp.deflator_yoy",
} as const;

async function fetchOk(url: string) {
  const response = await fetch(url, { cache: "no-store", headers: HEADERS });
  if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
  return response;
}

/** 内閣府のページと CSV は Shift_JIS */
const sjis = (buffer: ArrayBuffer) => new TextDecoder("shift_jis").decode(buffer);

export type GdpImportResult = { status: "imported" | "unchanged"; latest: string | null; values: number };

/** 四半期別GDP速報の最新の統計表を取り込む（同じファイルなら何もしない） */
export async function importGdp({ force = false } = {}): Promise<GdpImportResult> {
  const topHtml = sjis(await (await fetchOk(QE_TOP_URL)).arrayBuffer());
  const menuUrl = findQeMenu(topHtml, QE_TOP_URL);
  if (!menuUrl) throw new Error("四半期別GDP速報の統計表一覧が見つかりませんでした");
  const menuHtml = sjis(await (await fetchOk(menuUrl)).arrayBuffer());
  const files = await Promise.all(
    Object.entries(QE_TABLES).map(async ([name, indicator]) => {
      const url = findQeCsv(menuHtml, menuUrl, name);
      if (!url) throw new Error(`統計表一覧に ${name} の CSV が見つかりませんでした`);
      const buffer = await (await fetchOk(url)).arrayBuffer();
      return { name, indicator, url, buffer };
    })
  );
  const hash = createHash("sha256");
  for (const file of files) hash.update(new Uint8Array(file.buffer));
  const sourceHash = hash.digest("hex");

  const values: StatValue[] = files.flatMap((file) => {
    const observations = parseQuarterlyCsv(sjis(file.buffer));
    if (!observations) throw new Error(`${file.name} の形式が想定と違います`);
    return observations.map((o) => ({
      indicator: file.indicator,
      period: o.period,
      dimension: o.dimension,
      value: o.value,
      status: "preliminary" as const,
      sourceUrl: file.url,
    }));
  });
  const latest = values.filter((v) => v.indicator === "gdp.real" && v.dimension === "").map((v) => v.period).sort().at(-1) ?? null;

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query(STATS_SCHEMA_SQL);
    const previous = await client.query("SELECT source_hash FROM cpi_imports WHERE area = $1", [GDP_IMPORT_KEY]);
    if (!force && previous.rows[0]?.source_hash === sourceHash) return { status: "unchanged", latest, values: 0 };
    await client.query("BEGIN");
    const count = await upsertValues(client, values);
    await client.query(
      `INSERT INTO cpi_imports (area, source_hash, latest_ym, row_count, imported_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (area) DO UPDATE SET source_hash = EXCLUDED.source_hash,
         latest_ym = EXCLUDED.latest_ym, row_count = EXCLUDED.row_count, imported_at = NOW()`,
      [GDP_IMPORT_KEY, sourceHash, Number((latest ?? "0Q0").replace("Q", "")), count]
    );
    await logImport(client, GDP_IMPORT_KEY, "imported", `${latest} ${menuUrl}`, count);
    await client.query("COMMIT");
    return { status: "imported", latest, values: count };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    await logImport(client, GDP_IMPORT_KEY, "failed", String(error), null).catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

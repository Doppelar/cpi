import "server-only";
import { createHash } from "node:crypto";
import { createPool } from "@/lib/db";
import type { StatValue } from "../chingin/values";
import { logImport, STATS_SCHEMA_SQL, upsertValues } from "../stats/store";
import { bojPeriod, bojQuarterPeriod, type DatedValue, monthlyAverage, parseBojResponse, parseJgbCsv } from "./parse";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };
const BOJ_API = "https://www.stat-search.boj.or.jp/api/v1/getDataCode";
export const JGB_CSV_URL = "https://www.mof.go.jp/jgbs/reference/interest_rate/data/jgbcm_all.csv";
/** 今月分（前月末までは jgbcm_all.csv に入る） */
export const JGB_CURRENT_CSV_URL = "https://www.mof.go.jp/jgbs/reference/interest_rate/jgbcm.csv";
export const KINYU_IMPORT_KEY = "kinyu";

/** 取り込む日本銀行の系列（db → コード → 指標ID） */
const BOJ_SERIES = [
  { db: "FM01", code: "STRDCLUCON", daily: true },
  { db: "IR01", code: "MADR1M", indicator: "fin.base_rate" },
  { db: "FM08", code: "FXERM07", indicator: "fin.usdjpy" },
  { db: "FM08", code: "FXERD04", daily: true },
  { db: "FM09", code: "FX180110002", indicator: "fin.reer" },
  { db: "MD01", code: "MABS1AN11", indicator: "fin.monetary_base" },
  { db: "MD01", code: "MABS1AN11@", indicator: "fin.monetary_base_yoy" },
  { db: "MD02", code: "MAM1YAM2M2MO", indicator: "fin.m2_yoy" },
  { db: "MD02", code: "MAM1YAM3M3MO", indicator: "fin.m3_yoy" },
  { db: "MD02", code: "MAM1NAM2M2MO", indicator: "fin.m2" },
  { db: "MD02", code: "MAM1NAM3M3MO", indicator: "fin.m3" },
  { db: "MD02", code: "MAM1NABLBLMO", indicator: "fin.broad_liquidity" },
  { db: "MD02", code: "MAM1NAM3CCMO", indicator: "fin.cash" },
  { db: "MD02", code: "MAM1NAM3DMMO", indicator: "fin.deposit_money" },
  { db: "MD02", code: "MAM1XAM2M2MO", indicator: "fin.m2_sa" },
  { db: "MD02", code: "MAM1XAM3M3MO", indicator: "fin.m3_sa" },
  { db: "MD13", code: "FAAPOBAL1", indicator: "fin.bank_loans" },
  { db: "MD13", code: "FAAPOBAL1@", indicator: "fin.bank_loans_yoy" },
  { db: "FF", code: "FOF_FFAS700L331", indicator: "fin.listed_equity", quarterly: true },
] as const;

/** startDate は年月（YYYYMM）。年月日で指定すると圧縮ファイルが返ってくるため */
async function fetchBoj(db: string, codes: string[], startDate: string): Promise<Record<string, DatedValue[]>> {
  const merged: Record<string, DatedValue[]> = {};
  let position: number | null = null;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({ format: "json", lang: "jp", db, code: codes.join(","), startDate });
    if (position != null) params.set("startPosition", String(position));
    const response = await fetch(`${BOJ_API}?${params}`, { cache: "no-store", headers: HEADERS });
    if (!response.ok) throw new Error(`日本銀行 API（${db}）の取得に失敗しました (${response.status})`);
    const json = (await response.json()) as { STATUS?: number; MESSAGE?: string; NEXTPOSITION?: number | null };
    if (json.STATUS !== 200) throw new Error(`日本銀行 API（${db}）：${json.MESSAGE ?? json.STATUS}`);
    for (const [code, points] of Object.entries(parseBojResponse(json))) merged[code] = [...(merged[code] ?? []), ...points];
    if (json.NEXTPOSITION == null) break;
    position = json.NEXTPOSITION;
  }
  return merged;
}

/** 直近2年分の日次だけ残す */
const recentDaily = (points: DatedValue[], today: number) => points.filter((p) => p.date >= today - 20000);

export type KinyuImportResult = { status: "imported" | "unchanged"; values: number; latestDaily: string | null };

/** 日本銀行 API と財務省 CSV から値を集める（データベースには書かない） */
export async function collectKinyuValues(): Promise<StatValue[]> {
  // 1回の問い合わせには、同じデータベース・同じ頻度（日次か月次か）の系列だけをまとめる
  const groups = new Map<string, { db: string; frequency: "daily" | "monthly" | "quarterly"; codes: string[] }>();
  for (const s of BOJ_SERIES) {
    const frequency = "daily" in s ? "daily" : "quarterly" in s ? "quarterly" : "monthly";
    const key = `${s.db}|${frequency}`;
    const group = groups.get(key) ?? { db: s.db, frequency, codes: [] };
    group.codes.push(s.code);
    groups.set(key, group);
  }
  const results = await Promise.all(
    [...groups.values()].map((g) => fetchBoj(g.db, g.codes, g.frequency === "daily" ? "199801" : g.frequency === "quarterly" ? "199001" : "197001"))
  );
  const boj: Record<string, DatedValue[]> = Object.assign({}, ...results);
  // 前月末までの全期間（jgbcm_all.csv）と、今月分（jgbcm.csv）を合わせる
  const terms = ["2年", "10年", "30年"];
  const [jgbAll, jgbCurrent] = await Promise.all(
    [JGB_CSV_URL, JGB_CURRENT_CSV_URL].map(async (url) => {
      const response = await fetch(url, { cache: "no-store", headers: HEADERS });
      if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
      const parsed = parseJgbCsv(new TextDecoder("shift_jis").decode(await response.arrayBuffer()), terms);
      if (!parsed) throw new Error(`${url}（国債金利情報）の形式が想定と違います`);
      return parsed;
    })
  );
  const jgb: Record<string, DatedValue[]> = {};
  for (const term of terms) {
    const byDate = new Map([...jgbAll[term], ...jgbCurrent[term]].map((p) => [p.date, p]));
    jgb[term] = [...byDate.values()].sort((a, b) => a.date - b.date);
  }

  const now = new Date();
  const today = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  const values: StatValue[] = [];
  const bojUrl = "https://www.stat-search.boj.or.jp/";
  const push = (indicator: string, period: string | null, value: number, dimension = "", sourceUrl = bojUrl, status: "final" | "preliminary" = "final") => {
    if (period) values.push({ indicator, period, dimension, value, status, sourceUrl });
  };
  for (const s of BOJ_SERIES) {
    const points = boj[s.code];
    if (!points?.length) throw new Error(`日本銀行 API に ${s.code} の値がありませんでした`);
    if ("indicator" in s) for (const p of points) push(s.indicator, "quarterly" in s ? bojQuarterPeriod(p.date) : bojPeriod(p.date), p.value);
  }
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  // コールレート：日次（直近2年）と月平均（今月分は途中なので速報扱い）
  for (const p of recentDaily(boj.STRDCLUCON, today)) push("fin.call_rate_daily", bojPeriod(p.date), p.value);
  for (const m of monthlyAverage(boj.STRDCLUCON)) push("fin.call_rate", m.period, m.value, "", bojUrl, m.period === currentMonth ? "preliminary" : "final");
  for (const p of recentDaily(boj.FXERD04, today)) push("fin.usdjpy_daily", bojPeriod(p.date), p.value);
  const termKey: Record<string, string> = { "2年": "2y", "10年": "10y", "30年": "30y" };
  for (const [term, points] of Object.entries(jgb)) {
    for (const m of monthlyAverage(points)) push("fin.jgb", m.period, m.value, termKey[term], JGB_CSV_URL, m.period === currentMonth ? "preliminary" : "final");
    for (const p of recentDaily(points, today)) push("fin.jgb_daily", bojPeriod(p.date), p.value, termKey[term], JGB_CSV_URL);
  }
  return values;
}

/** 金利・為替・マネーの系列を取り込む（同じ内容なら何もしない） */
export async function importKinyu({ force = false } = {}): Promise<KinyuImportResult> {
  const values = await collectKinyuValues();
  const now = new Date();
  const today = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  const latestDaily = values.filter((v) => v.indicator === "fin.usdjpy_daily").map((v) => v.period).sort().at(-1) ?? null;
  const sourceHash = createHash("sha256").update(JSON.stringify(values)).digest("hex");

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query(STATS_SCHEMA_SQL);
    const previous = await client.query("SELECT source_hash FROM cpi_imports WHERE area = $1", [KINYU_IMPORT_KEY]);
    if (!force && previous.rows[0]?.source_hash === sourceHash) return { status: "unchanged", values: 0, latestDaily };
    await client.query("BEGIN");
    // 2年より前の日次は消す（日次は直近2年分だけ持つ）
    await client.query(
      "DELETE FROM stat_values WHERE indicator IN ('fin.call_rate_daily', 'fin.usdjpy_daily', 'fin.jgb_daily') AND period < $1",
      [bojPeriod(today - 20000)]
    );
    const count = await upsertValues(client, values);
    await client.query(
      `INSERT INTO cpi_imports (area, source_hash, latest_ym, row_count, imported_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (area) DO UPDATE SET source_hash = EXCLUDED.source_hash,
         latest_ym = EXCLUDED.latest_ym, row_count = EXCLUDED.row_count, imported_at = NOW()`,
      [KINYU_IMPORT_KEY, sourceHash, Number((latestDaily ?? "0").replace(/-/g, "").slice(0, 6)), count]
    );
    await logImport(client, KINYU_IMPORT_KEY, "imported", latestDaily, count);
    await client.query("COMMIT");
    return { status: "imported", values: count, latestDaily };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    await logImport(client, KINYU_IMPORT_KEY, "failed", String(error), null).catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

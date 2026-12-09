import "server-only";
import { unstable_cache } from "next/cache";
import { sql } from "@/lib/db";
import type {
  KakeiItemRow,
  KakeiMonthlyRow,
  KakeiSummaryRow,
  RateKind,
  Table1Code,
} from "./parse";

export const KAKEI_CACHE_TAG = "kakei";
const cacheOptions = { revalidate: 3600, tags: [KAKEI_CACHE_TAG] };

const num = (value: unknown): number | null => (value == null ? null : Number(value));

/** まだ一度も取り込んでいない（表がない）ときは空にする */
function emptyIfMissing<T>(error: unknown): T[] {
  if (/does not exist/i.test(String(error))) return [];
  throw error;
}

/** 主要家計指標（古い順） */
export const getKakeiMonthly = unstable_cache(
  async (): Promise<KakeiMonthlyRow[]> => {
    const rows = await sql()`
      SELECT ym, code, amount, nominal_yoy, real_yoy, contrib FROM kakei_monthly ORDER BY ym, code`.catch(
      emptyIfMissing<Record<string, unknown>>
    );
    return rows.map((row) => ({
      ym: Number(row.ym),
      code: String(row.code) as Table1Code,
      amount: num(row.amount),
      nominalYoy: num(row.nominal_yoy),
      realYoy: num(row.real_yoy),
      contrib: num(row.contrib),
    }));
  },
  ["kakei-monthly"],
  cacheOptions
);

/** 内訳（第2表）がある月（古い順） */
export const getKakeiItemMonths = unstable_cache(
  async (): Promise<number[]> => {
    const rows = await sql()`SELECT DISTINCT ym FROM kakei_items ORDER BY ym`.catch(
      emptyIfMissing<Record<string, unknown>>
    );
    return rows.map((row) => Number(row.ym));
  },
  ["kakei-item-months"],
  cacheOptions
);

/** その月の収入と支出の内訳 */
export const getKakeiItems = unstable_cache(
  async (ym: number): Promise<KakeiItemRow[]> => {
    const rows = await sql()`
      SELECT * FROM kakei_items WHERE ym = ${ym} ORDER BY seq`.catch(
      emptyIfMissing<Record<string, unknown>>
    );
    return rows.map((row) => ({
      seq: Number(row.seq),
      name: String(row.name),
      level: Number(row.level),
      unit: row.unit == null ? null : String(row.unit),
      rateKind: String(row.rate_kind) as RateKind,
      values: {
        all: { amount: num(row.all_amount), rate: num(row.all_rate), contrib: num(row.all_contrib) },
        workers: {
          amount: num(row.workers_amount),
          rate: num(row.workers_rate),
          contrib: num(row.workers_contrib),
        },
        noOccupation: {
          amount: num(row.noocc_amount),
          rate: num(row.noocc_rate),
          contrib: num(row.noocc_contrib),
        },
      },
    }));
  },
  ["kakei-items"],
  cacheOptions
);

/** 家計調査報告（PDF）から読んだ、季節調整済実質指数と3か月後方移動平均（古い順） */
export const getKakeiSummary = unstable_cache(
  async (): Promise<KakeiSummaryRow[]> => {
    const rows = await sql()`
      SELECT ym, real_ma3, sa_index, sa_mom FROM kakei_summary ORDER BY ym`.catch(
      emptyIfMissing<Record<string, unknown>>
    );
    return rows.map((row) => ({
      ym: Number(row.ym),
      realMa3: num(row.real_ma3),
      saIndex: num(row.sa_index),
      saMom: num(row.sa_mom),
    }));
  },
  ["kakei-summary"],
  cacheOptions
);

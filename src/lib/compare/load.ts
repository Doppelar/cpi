import "server-only";
import { HEADLINE_CODES } from "@/lib/cpi/types";
import { getHeadlineSeries, getMajorSeries } from "@/lib/cpi/queries";
import { getKakeiMonthly } from "@/lib/kakei/queries";
import { periodToYm } from "@/lib/stats/period";
import { getStatValues } from "@/lib/stats/queries";
import type { Point } from "./series";

/** 1つの統計が読めなくても、ほかの系列は出す */
async function safe<T>(load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (error) {
    console.warn("比較用の系列を読めませんでした", error);
    return fallback;
  }
}

const clean = (points: { ym: number; value: number | null }[]): Point[] =>
  points.filter((p): p is Point => p.value != null && Number.isFinite(p.value)).sort((a, b) => a.ym - b.ym);

/** 比較ページで使う系列をすべて読む（id → 年月ごとの値） */
export async function loadCompareData(): Promise<Record<string, Point[]>> {
  const [headline, major, stats, kakei] = await Promise.all([
    safe(() => getHeadlineSeries("national"), []),
    safe(() => getMajorSeries("national"), []),
    safe(async () => [...(await getStatValues("wage.")), ...(await getStatValues("hours."))], []),
    safe(() => getKakeiMonthly(), []),
  ]);
  const cpi = (code: string, field: "yoy" | "index") =>
    clean(headline.filter((p) => p.code === code).map((p) => ({ ym: p.ym, value: p[field] })));
  const stat = (indicator: string) =>
    clean(
      stats
        .filter((v) => v.indicator === indicator && v.dimension === "")
        .map((v) => ({ ym: periodToYm(v.period) ?? 0, value: v.value }))
        .filter((p) => p.ym > 0)
    );
  const household = (code: string, field: "realYoy" | "nominalYoy") =>
    clean(kakei.filter((row) => row.code === code).map((row) => ({ ym: row.ym, value: row[field] })));

  return {
    "cpi.total": cpi(HEADLINE_CODES.total, "yoy"),
    "cpi.core": cpi(HEADLINE_CODES.core, "yoy"),
    "cpi.coreCore": cpi(HEADLINE_CODES.coreCore, "yoy"),
    "cpi.energy": cpi(HEADLINE_CODES.energy, "yoy"),
    "cpi.food": clean(major.filter((p) => p.name === "食料").map((p) => ({ ym: p.ym, value: p.yoy }))),
    "wage.nominal": stat("wage.total.all.yoy"),
    "wage.real": stat("wage.total.all.real_yoy"),
    "wage.scheduled": stat("wage.scheduled.all.yoy"),
    "hours.total": stat("hours.total.all.yoy"),
    "kakei.consumptionReal": household("consumption", "realYoy"),
    "kakei.consumptionNominal": household("consumption", "nominalYoy"),
    "kakei.disposableReal": household("disposable", "realYoy"),
    "kakei.incomeReal": household("income", "realYoy"),
    "idx.cpi.total": cpi(HEADLINE_CODES.total, "index"),
    "idx.cpi.coreCore": cpi(HEADLINE_CODES.coreCore, "index"),
    "idx.wage.regular": stat("wage.regular.all.index"),
    "idx.wage.scheduled": stat("wage.scheduled.all.index"),
  };
}

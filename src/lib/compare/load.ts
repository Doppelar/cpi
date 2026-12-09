import "server-only";
import { HEADLINE_CODES } from "@/lib/cpi/types";
import { getHeadlineSeries, getMajorSeries } from "@/lib/cpi/queries";
import { quarterToYm } from "@/lib/gdp/parse";
import { getKakeiMonthly } from "@/lib/kakei/queries";
import { getKeikiMonthly } from "@/lib/keiki/queries";
import { periodToYm } from "@/lib/stats/period";
import { getIndicatorValues, getStatValues, type StoredValue } from "@/lib/stats/queries";
import { type Point, yoyFromLevels } from "./series";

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

/** "2026-10" も "2026Q3"（→ 202609）も年月にする */
const toYm = (period: string) => periodToYm(period) ?? quarterToYm(period) ?? 0;

/** 比較ページで使う系列をすべて読む（id → 年月ごとの値） */
export async function loadCompareData(): Promise<Record<string, Point[]>> {
  const [headline, major, wages, kakei, others, jgb, keiki] = await Promise.all([
    safe(() => getHeadlineSeries("national"), []),
    safe(() => getMajorSeries("national"), []),
    safe(async () => [...(await getStatValues("wage.")), ...(await getStatValues("hours."))], []),
    safe(() => getKakeiMonthly(), []),
    safe(
      () =>
        getIndicatorValues(
          [
            "labor.employed", "labor.employees", "labor.unemploymentRate",
            "gdp.real", "gdp.nominal", "gdp.real_yoy", "gdp.nominal_yoy", "gdp.deflator_yoy",
            "fin.monetary_base", "fin.monetary_base_yoy", "fin.m2", "fin.m2_yoy", "fin.m3", "fin.m3_yoy",
            "fin.bank_loans", "fin.bank_loans_yoy", "fin.listed_equity", "fin.usdjpy", "fin.reer",
            "fin.call_rate", "fin.base_rate",
          ],
          [""]
        ),
      [] as StoredValue[]
    ),
    safe(() => getIndicatorValues(["fin.jgb"], ["2y", "10y", "30y"]), [] as StoredValue[]),
    safe(() => getKeikiMonthly(), []),
  ]);
  const cpi = (code: string, field: "yoy" | "index") =>
    clean(headline.filter((p) => p.code === code).map((p) => ({ ym: p.ym, value: p[field] })));
  const series = (values: readonly StoredValue[], indicator: string, dimension = "") =>
    clean(
      values
        .filter((v) => v.indicator === indicator && v.dimension === dimension)
        .map((v) => ({ ym: toYm(v.period), value: v.value }))
        .filter((p) => p.ym > 0)
    );
  const stat = (indicator: string) => series(wages, indicator);
  const other = (indicator: string) => series(others, indicator);
  const household = (code: string, field: "realYoy" | "nominalYoy") =>
    clean(kakei.filter((row) => row.code === code).map((row) => ({ ym: row.ym, value: row[field] })));

  return {
    "cpi.total": cpi(HEADLINE_CODES.total, "yoy"),
    "cpi.core": cpi(HEADLINE_CODES.core, "yoy"),
    "cpi.coreCore": cpi(HEADLINE_CODES.coreCore, "yoy"),
    "cpi.energy": cpi(HEADLINE_CODES.energy, "yoy"),
    "cpi.food": clean(major.filter((p) => p.name === "食料").map((p) => ({ ym: p.ym, value: p.yoy }))),
    "gdp.deflator": other("gdp.deflator_yoy"),
    "wage.nominal": stat("wage.total.all.yoy"),
    "wage.real": stat("wage.total.all.real_yoy"),
    "wage.scheduled": stat("wage.scheduled.all.yoy"),
    "hours.total": stat("hours.total.all.yoy"),
    "labor.employed": yoyFromLevels(other("labor.employed")),
    "labor.employees": yoyFromLevels(other("labor.employees")),
    "kakei.consumptionReal": household("consumption", "realYoy"),
    "kakei.consumptionNominal": household("consumption", "nominalYoy"),
    "kakei.disposableReal": household("disposable", "realYoy"),
    "kakei.incomeReal": household("income", "realYoy"),
    "gdp.realYoy": other("gdp.real_yoy"),
    "gdp.nominalYoy": other("gdp.nominal_yoy"),
    "fin.mbYoy": other("fin.monetary_base_yoy"),
    "fin.m2Yoy": other("fin.m2_yoy"),
    "fin.m3Yoy": other("fin.m3_yoy"),
    "fin.loansYoy": other("fin.bank_loans_yoy"),
    "fin.usdjpyYoy": yoyFromLevels(other("fin.usdjpy")),
    "fin.equityYoy": yoyFromLevels(other("fin.listed_equity")),
    "idx.cpi.total": cpi(HEADLINE_CODES.total, "index"),
    "idx.cpi.coreCore": cpi(HEADLINE_CODES.coreCore, "index"),
    "idx.wage.regular": stat("wage.regular.all.index"),
    "idx.wage.scheduled": stat("wage.scheduled.all.index"),
    "idx.labor.employed": other("labor.employed"),
    "idx.labor.employees": other("labor.employees"),
    "idx.gdp.real": other("gdp.real"),
    "idx.gdp.nominal": other("gdp.nominal"),
    "idx.ci.coincident": clean(keiki.map((row) => ({ ym: row.ym, value: row.ciCoincident }))),
    "idx.ci.leading": clean(keiki.map((row) => ({ ym: row.ym, value: row.ciLeading }))),
    "idx.fin.mb": other("fin.monetary_base"),
    "idx.fin.m2": other("fin.m2"),
    "idx.fin.m3": other("fin.m3"),
    "idx.fin.loans": other("fin.bank_loans"),
    "idx.fin.equity": other("fin.listed_equity"),
    "idx.fin.usdjpy": other("fin.usdjpy"),
    "idx.fin.reer": other("fin.reer"),
    "rate.cpi.total": cpi(HEADLINE_CODES.total, "yoy"),
    "rate.cpi.core": cpi(HEADLINE_CODES.core, "yoy"),
    "rate.unemployment": other("labor.unemploymentRate"),
    "rate.call": other("fin.call_rate"),
    "rate.jgb2": series(jgb, "fin.jgb", "2y"),
    "rate.jgb10": series(jgb, "fin.jgb", "10y"),
    "rate.jgb30": series(jgb, "fin.jgb", "30y"),
    "rate.base": other("fin.base_rate").filter((p) => p.ym >= 197001),
  };
}

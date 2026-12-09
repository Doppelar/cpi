/** GDP ページに渡す形への変換（純粋関数） */
import { quarterToYm } from "./parse";

type Value = { indicator: string; period: string; dimension: string; value: number };

export function quarterlySeries(values: readonly Value[], indicator: string, dimension = "") {
  return values
    .filter((v) => v.indicator === indicator && v.dimension === dimension)
    .map((v) => ({ ym: quarterToYm(v.period) ?? 0, value: v.value }))
    .filter((p) => p.ym > 0)
    .sort((a, b) => a.ym - b.ym);
}

/** 寄与度を、グラフで見せる6つのまとまりにする（在庫は民間＋公的、政府は消費＋公共投資） */
export function contributionRows(values: readonly Value[]) {
  const pick = (dimension: string) => new Map(quarterlySeries(values, "gdp.contrib", dimension).map((p) => [p.ym, p.value]));
  const gdp = pick("");
  const parts = {
    consumption: pick("consumption"),
    housing: pick("housing"),
    capex: pick("capex"),
    inventories: pick("inventories"),
    publicInventories: pick("publicInventories"),
    government: pick("government"),
    publicInvestment: pick("publicInvestment"),
    netExports: pick("netExports"),
  };
  const sum = (...maps: Map<number, number>[]) => (ym: number) => {
    const vals = maps.map((m) => m.get(ym));
    if (vals.every((v) => v == null)) return null;
    return Math.round(vals.reduce<number>((s, v) => s + (v ?? 0), 0) * 10) / 10;
  };
  return [...gdp.keys()].sort((a, b) => a - b).map((ym) => ({
    ym,
    gdp: gdp.get(ym) ?? null,
    consumption: parts.consumption.get(ym) ?? null,
    housing: parts.housing.get(ym) ?? null,
    capex: parts.capex.get(ym) ?? null,
    inventories: sum(parts.inventories, parts.publicInventories)(ym),
    public: sum(parts.government, parts.publicInvestment)(ym),
    netExports: parts.netExports.get(ym) ?? null,
  }));
}

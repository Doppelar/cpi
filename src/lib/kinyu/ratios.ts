/** 株式の時価と、経済の規模・お金の量との比率（このサイトでの計算、純粋関数） */
type Point = { ym: number; value: number };

const percent = (value: number) => Math.round(value * 1000) / 10;

/**
 * 上場株式の時価（四半期末、億円）÷ 名目GDP（季節調整値・年率換算、10億円）。
 * いわゆる「バフェット指標」に当たる比率で、単位は %。
 */
export function equityToGdp(equity: readonly Point[], gdp: readonly Point[]): Point[] {
  const byQuarter = new Map(gdp.map((p) => [p.ym, p.value]));
  const result: Point[] = [];
  for (const e of equity) {
    const g = byQuarter.get(e.ym);
    if (g == null || g <= 0) continue;
    result.push({ ym: e.ym, value: percent(e.value / (g * 10)) });
  }
  return result;
}

/** 上場株式の時価（四半期末、億円）÷ その四半期の最後の月のマネーストック（平均残高、億円）。単位は % */
export function equityToMoney(equity: readonly Point[], money: readonly Point[]): Point[] {
  const byMonth = new Map(money.map((p) => [p.ym, p.value]));
  const result: Point[] = [];
  for (const e of equity) {
    const m = byMonth.get(e.ym);
    if (m == null || m <= 0) continue;
    result.push({ ym: e.ym, value: percent(e.value / m) });
  }
  return result;
}

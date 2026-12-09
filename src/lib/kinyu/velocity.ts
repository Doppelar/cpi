/** 貨幣流通速度（このサイトでの計算。純粋関数） */

type Point = { ym: number; value: number };

/**
 * 名目GDP（四半期、季節調整値・年率換算、10億円。ym は四半期の最後の月）を、
 * マネーストック（月次、平均残高・季節調整値、億円）のその四半期3か月の平均で割る。
 * 3か月そろわない四半期は出さない。単位は「回／年」。
 */
export function moneyVelocity(gdp: readonly Point[], money: readonly Point[]): Point[] {
  const byMonth = new Map(money.map((p) => [p.ym, p.value]));
  const result: Point[] = [];
  for (const q of gdp) {
    const months = [q.ym - 2, q.ym - 1, q.ym].map((ym) => byMonth.get(ym));
    if (months.some((v) => v == null || v <= 0)) continue;
    const average = (months as number[]).reduce((s, v) => s + v, 0) / 3;
    result.push({ ym: q.ym, value: Math.round(((q.value * 10) / average) * 1000) / 1000 });
  }
  return result;
}

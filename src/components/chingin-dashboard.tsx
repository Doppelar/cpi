import { formatMonth } from "@/lib/cpi/areas";
import { formatSigned } from "@/lib/cpi/chart-data";
import { industryRows, joinSeries, latestPair, monthlyMap, signStreak } from "@/lib/chingin/chart-data";
import { MAIKIN_LIST_URL } from "@/lib/chingin/source";
import { HOURS_SECTIONS, indicator, MAIKIN_WORKERS, WAGE_SECTIONS } from "@/lib/stats/catalog";
import { getLastImport, getStatValues } from "@/lib/stats/queries";
import { ymToPeriod } from "@/lib/stats/period";
import { type ChinginChartData, ChinginCharts } from "./chingin-charts";
import { CsvButton } from "./csv-button";
import Link from "next/link";
import { FeedbackLink } from "./feedback-link";

const yen = (value: number | null | undefined) => (value == null ? "—" : `${Math.round(value).toLocaleString("ja-JP")}円`);
const hours = (value: number | null | undefined) => (value == null ? "—" : `${value.toFixed(1)}時間`);

export async function ChinginDashboard() {
  const [wageValues, hoursValues, lastImport] = await Promise.all([
    getStatValues("wage."),
    getStatValues("hours."),
    getLastImport("maikin"),
  ]);
  const map = monthlyMap([...wageValues, ...hoursValues]);
  const realPair = latestPair(map.get("wage.total.all.real_yoy"));
  const amountPair = latestPair(map.get("wage.total.all.amount"));
  if (!realPair || !amountPair) {
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        データを準備中です。しばらくしてからもう一度ご覧ください。
      </p>
    );
  }
  const ym = realPair.ym;
  const period = ymToPeriod(ym);
  const pick = (id: string) => map.get(id)?.get(ym)?.value ?? null;
  const preliminary = realPair.latest.status === "preliminary";
  const nominal = pick("wage.total.all.yoy");
  const real = pick("wage.total.all.real_yoy");
  const realSeries = joinSeries(map, { real: "wage.total.all.real_yoy" }).map((row) => row.real as number | null);
  const run = signStreak(realSeries);

  const data: ChinginChartData = { wages: {}, hours: {} };
  for (const section of WAGE_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const base = `wage.${section.key}.${worker.key}`;
      data.wages[`${section.key}.${worker.key}`] = joinSeries(map, {
        nominal: `${base}.yoy`,
        real: `${base}.real_yoy`,
        index: `${base}.index`,
      });
    }
  }
  for (const worker of MAIKIN_WORKERS) {
    data.hours[worker.key] = joinSeries(
      map,
      Object.fromEntries(HOURS_SECTIONS.map((s) => [s.key, `hours.${s.key}.${worker.key}.yoy`]))
    );
  }

  const amountPeriod = ymToPeriod(amountPair.ym);
  const industries = industryRows(wageValues, "wage.total.all.amount", null, amountPeriod);
  const scheduledByIndustry = new Map(
    industryRows(wageValues, "wage.scheduled.all.amount", null, amountPeriod).map((row) => [row.industry, row.value])
  );
  const source = indicator("wage.total.all.real_yoy");

  const cards = [
    { label: "きまって支給する給与", value: yen(pick("wage.regular.all.amount")), sub: `名目 ${formatSigned(pick("wage.regular.all.yoy"))}／実質 ${formatSigned(pick("wage.regular.all.real_yoy"))}`, note: "毎月決まって支払われる給与（残業代を含む）" },
    { label: "所定内給与", value: yen(pick("wage.scheduled.all.amount")), sub: `名目 ${formatSigned(pick("wage.scheduled.all.yoy"))}`, note: "基本給に近い部分。実質の値は公表されていません" },
    { label: "総実労働時間", value: hours(pick("hours.total.all.amount")), sub: `前年同月比 ${formatSigned(pick("hours.total.all.yoy"))}`, note: "所定内と残業などを合わせた1か月の労働時間" },
    { label: "所定外労働時間", value: hours(pick("hours.overtime.all.amount")), sub: `前年同月比 ${formatSigned(pick("hours.overtime.all.yoy"))}`, note: "残業・休日出勤などの時間" },
  ];

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">賃金・労働時間（毎月勤労統計）</h1>
          <p className="text-sm text-ink-3">
            最新：{formatMonth(ym)}分{preliminary && "（速報）"}
          </p>
        </div>
        <p className="text-sm text-ink-2">
          働く人1人あたりの1か月の給与と労働時間です。「実質」は、物価の上がり分を除いた「その給料で買える量」の変化です。
        </p>
        <p className="text-sm">
          <Link href="/chingin/bukka" className="font-semibold underline">
            1990年からの賃金の推移と、物価（消費者物価指数）との比較を見る →
          </Link>
        </p>

        <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div className="rounded-2xl border border-line bg-card p-6">
            <p className="text-sm text-ink-2">現金給与総額（1人1か月平均・就業形態計）</p>
            <p className="tabular mt-1 text-4xl font-bold">{yen(amountPair.latest.value)}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
              <div>
                <dt className="text-ink-3">実質賃金・前年同月比</dt>
                <dd className="tabular text-2xl font-bold">{formatSigned(real)}</dd>
                <dd className="text-xs text-ink-3">
                  前月 {formatSigned(realPair.previous?.value ?? null)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">名目賃金・前年同月比</dt>
                <dd className="tabular text-2xl font-bold">{formatSigned(nominal)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-ink-2">
              {nominal != null && real != null && (
                <>
                  受け取った給与は1年前より{formatSigned(nominal)}、物価の上がり分を除くと{formatSigned(real)}です。
                </>
              )}
              {run && run.months >= 2 && (
                <>
                  実質賃金は{run.months}か月連続の{run.sign < 0 ? "マイナス" : "プラス"}です（この表にある期間で数えています）。
                </>
              )}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {cards.map((card) => (
              <div key={card.label} className="rounded-2xl border border-line bg-card p-4">
                <p className="text-sm font-semibold">{card.label}</p>
                <p className="tabular mt-1 text-2xl font-bold">{card.value}</p>
                <p className="tabular text-sm text-ink-2">{card.sub}</p>
                <p className="mt-1 text-xs text-ink-3">{card.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <ChinginCharts data={data} />

      {industries.length > 0 && (
        <section className="rounded-2xl border border-line bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">産業別の現金給与総額（{formatMonth(amountPair.ym)}分）</h2>
              <p className="mt-1 text-sm text-ink-2">
                就業形態計（パートタイム労働者を含む）の1人あたり平均です。パートの多い産業は平均が低く出ます。
              </p>
            </div>
            <CsvButton
              filename={`wage-industry-${amountPeriod}.csv`}
              headers={["産業", "現金給与総額(円)", "所定内給与(円)"]}
              rows={industries.map((row) => [row.industry, row.value, scheduledByIndustry.get(row.industry) ?? null])}
            />
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead>
                <tr className="border-b border-line text-ink-3">
                  <th className="py-1.5 text-left font-semibold">産業</th>
                  <th className="py-1.5 text-right font-semibold">現金給与総額</th>
                  <th className="py-1.5 text-right font-semibold">所定内給与</th>
                </tr>
              </thead>
              <tbody>
                {industries.map((row) => (
                  <tr key={row.industry} className="border-b border-line/60">
                    <td className="py-1.5">{row.industry}</td>
                    <td className="py-1.5 text-right">{yen(row.value)}</td>
                    <td className="py-1.5 text-right">{yen(scheduledByIndustry.get(row.industry))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section id="about" className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">この数字の見方</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>平均値です。一部の高い給与に引っぱられるため、「真ん中の人」の給与（中央値）とは違います。</li>
          <li>
            実質賃金は、名目賃金指数を消費者物価指数（持家の帰属家賃を除く総合）で割って計算されています。このサイトの「全国」ページの総合指数とは、使っている物価が少し違います。
          </li>
          <li>パートタイム労働者の割合が増えると、1人ひとりの給与が変わらなくても平均は下がります。一般労働者・パートタイム労働者を分けて見ると、この影響を除けます。</li>
          <li>毎月上旬に前々月分の速報が出て、下旬の確報で数字が直ることがあります。速報値には「（速報）」と付けています。</li>
          <li>6月・7月・12月は賞与（ボーナス）で現金給与総額が大きくふくらむため、前年同月比で見ています。</li>
        </ul>
      </section>

      <FeedbackLink from="/chingin" subject="賃金・労働時間" />

      <p className="text-xs text-ink-3">
        出典：
        <a href={MAIKIN_LIST_URL} className="underline" target="_blank" rel="noreferrer">
          {source.source}
        </a>
        。時系列表第1表（賃金指数）・第2表（労働時間指数）、第1表（月間現金給与額）・第2表（月間実労働時間）。指数は2020年平均＝100。
        {lastImport && `最終取得：${new Date(lastImport).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}。`}
      </p>
    </div>
  );
}

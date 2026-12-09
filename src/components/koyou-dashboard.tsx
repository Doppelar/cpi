import { formatMonth } from "@/lib/cpi/areas";
import { indicator } from "@/lib/stats/catalog";
import { ymToPeriod } from "@/lib/stats/period";
import { PREFECTURES, prefectureCode } from "@/lib/stats/prefectures";
import { getDimensionValues, getIndicatorValues, getLastImport } from "@/lib/stats/queries";
import { latestWithChanges, monthlySeries, shareSeries } from "@/lib/stats/series";
import { FeedbackLink } from "./feedback-link";
import { IndicatorChart } from "./indicator-chart";
import { PrefectureRanking } from "./prefecture-ranking";

const signed = (value: number | null, digits: number, unit: string) =>
  value == null ? "—" : `${value > 0 ? "+" : value < 0 ? "−" : "±"}${Math.abs(value).toFixed(digits)}${unit}`;

export async function KoyouDashboard() {
  const [rates, ratios, people, lastImport] = await Promise.all([
    getIndicatorValues(["labor.unemploymentRate"], ["", "male", "female"]),
    getIndicatorValues(["labor.jobsRatio", "labor.newJobsRatio"], [""]),
    getIndicatorValues(["labor.employed", "labor.employees", "labor.labourForce", "labor.unemployed", "labor.regular", "labor.nonRegular"], [""]),
    getLastImport("koyou"),
  ]);
  const unemployment = monthlySeries(rates, "labor.unemploymentRate");
  const jobs = monthlySeries(ratios, "labor.jobsRatio");
  if (unemployment.length === 0 || jobs.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        データを準備中です。しばらくしてからもう一度ご覧ください。
      </p>
    );
  }
  const u = latestWithChanges(unemployment);
  const j = latestWithChanges(jobs);
  const employed = latestWithChanges(monthlySeries(people, "labor.employed"));
  const regular = monthlySeries(people, "labor.regular");
  const nonRegular = monthlySeries(people, "labor.nonRegular");
  const share = shareSeries(nonRegular, regular);
  const shareNow = latestWithChanges(share);

  const prefPeriod = j ? ymToPeriod(j.ym) : null;
  const prefYearAgo = j ? ymToPeriod(j.ym - 100) : null;
  const prefValues = prefPeriod && prefYearAgo ? await getDimensionValues("labor.jobsRatio", [prefPeriod, prefYearAgo]) : [];
  const prefRows = PREFECTURES.map((name, i) => {
    const code = prefectureCode(i);
    const now = prefValues.find((v) => v.dimension === code && v.period === prefPeriod);
    const before = prefValues.find((v) => v.dimension === code && v.period === prefYearAgo);
    return now ? { code, name, value: now.value, previous: before?.value ?? null } : null;
  }).filter((r): r is NonNullable<typeof r> => r != null);

  const cards = [
    {
      label: "完全失業率",
      value: u ? `${u.value.toFixed(1)}%` : "—",
      sub: u ? `前月から ${signed(u.previous == null ? null : u.value - u.previous, 1, "ポイント")}／1年前から ${signed(u.yearAgo == null ? null : u.value - u.yearAgo, 1, "ポイント")}` : "",
      note: indicator("labor.unemploymentRate").definition,
      ym: u?.ym,
    },
    {
      label: "有効求人倍率",
      value: j ? `${j.value.toFixed(2)}倍` : "—",
      sub: j ? `前月 ${j.previous?.toFixed(2) ?? "—"}倍／1年前 ${j.yearAgo?.toFixed(2) ?? "—"}倍` : "",
      note: "1を上回ると、仕事を探す人1人に対して求人が1件より多い状態（ハローワーク経由の数）",
      ym: j?.ym,
    },
    {
      label: "就業者",
      value: employed ? `${employed.value.toLocaleString("ja-JP")}万人` : "—",
      sub: employed ? `1年前から ${signed(employed.yearAgo == null ? null : employed.value - employed.yearAgo, 0, "万人")}` : "",
      note: indicator("labor.employed").definition,
      ym: employed?.ym,
    },
    {
      label: "非正規の割合",
      value: shareNow ? `${shareNow.value.toFixed(1)}%` : "—",
      sub: shareNow ? `1年前 ${shareNow.yearAgo?.toFixed(1) ?? "—"}%` : "",
      note: "役員を除く雇用者のうち非正規の職員・従業員の割合（季節調整値からこのサイトで計算）",
      ym: shareNow?.ym,
    },
  ];

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">雇用（失業率・求人倍率）</h1>
          <p className="text-sm text-ink-3">最新：{formatMonth(u?.ym ?? 0)}分</p>
        </div>
        <p className="text-sm text-ink-2">
          働いている人・仕事を探している人の数と、求人の多さです。すべて季節調整値（毎年同じ時期に起きる動きを除いた値）です。
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <div key={card.label} className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">{card.label}</p>
              <p className="tabular mt-1 text-3xl font-bold">{card.value}</p>
              <p className="tabular text-sm text-ink-2">{card.sub}</p>
              <p className="mt-1 text-xs text-ink-3">{card.note}</p>
              {card.ym && <p className="mt-1 text-xs text-ink-3">{formatMonth(card.ym)}分</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <IndicatorChart
          title="完全失業率"
          description="労働力人口（働いている人と仕事を探している人）のうち、仕事がなく探している人の割合です。"
          series={[
            { key: "all", label: "男女計", color: "var(--s1)", points: unemployment },
            { key: "male", label: "男", color: "var(--s3)", points: monthlySeries(rates, "labor.unemploymentRate", "male") },
            { key: "female", label: "女", color: "var(--s2)", points: monthlySeries(rates, "labor.unemploymentRate", "female") },
          ]}
          unit="%"
          zero
          csvName="unemployment-rate"
        />
        <IndicatorChart
          title="有効求人倍率・新規求人倍率"
          description="点線の1を上回ると、求人の数が仕事を探す人の数より多い状態です。ハローワークを通した求人・求職だけの数字です。"
          series={[
            { key: "jobs", label: "有効求人倍率", color: "var(--s1)", points: jobs },
            { key: "newJobs", label: "新規求人倍率", color: "var(--s2)", dashed: true, points: monthlySeries(ratios, "labor.newJobsRatio") },
          ]}
          unit="倍"
          digits={2}
          zero
          reference={1}
          csvName="job-openings-ratio"
        />
        <IndicatorChart
          title="就業者・雇用者"
          description="就業者は自営業などを含む働いている人全体、雇用者はそのうち会社などに雇われている人です。"
          series={[
            { key: "employed", label: "就業者", color: "var(--s1)", points: monthlySeries(people, "labor.employed") },
            { key: "employees", label: "雇用者", color: "var(--s3)", points: monthlySeries(people, "labor.employees") },
          ]}
          unit="万人"
          digits={0}
          zero
          csvName="employed"
        />
        <IndicatorChart
          title="正規・非正規の職員・従業員"
          description="役員を除く雇用者を、勤め先での呼び方で分けた人数です（2013年から）。"
          series={[
            { key: "regular", label: "正規", color: "var(--s1)", points: regular },
            { key: "nonRegular", label: "非正規", color: "var(--s2)", points: nonRegular },
          ]}
          unit="万人"
          digits={0}
          zero
          defaultRange="all"
          csvName="regular-nonregular"
        />
        {prefRows.length > 0 && j && (
          <PrefectureRanking
            title={`都道府県別の有効求人倍率（${formatMonth(j.ym)}分）`}
            description="求人を受け付けたハローワークの所在地（受理地）別の季節調整値です。点線は全国。本社でまとめて出された求人は本社の所在地に数えられるため、大都市が高く出やすい点に注意してください。"
            rows={prefRows}
            unit="倍"
            digits={2}
            national={j.value}
            previousLabel="1年前"
            csvName={`job-openings-ratio-prefecture-${prefPeriod}`}
          />
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">この数字の見方</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>完全失業率は約4万世帯への聞き取り（労働力調査）、求人倍率はハローワークの業務の記録（職業安定業務統計）からで、調べ方が違います。</li>
          <li>求人倍率は、求人サイトや人材紹介会社など、ハローワークを通さない求人・求職を含みません。</li>
          <li>季節調整値は毎年1月分の公表のときに、過去にさかのぼって直されます。このサイトも新しい値で上書きします。</li>
          <li>労働力調査は1973年12月まで、求人倍率は1972年まで、沖縄県を含みません（それぞれの統計表の注による）。</li>
          <li>2011年3〜8月の労働力調査は、東日本大震災の影響で全国の集計がないため、統計局の補完推計値です。</li>
          <li>労働力調査は5年ごとに推計の基礎となる人口を切り替えていて、その前後で数字が少し段差になることがあります。</li>
        </ul>
      </section>

      <FeedbackLink from="/koyou" subject="雇用" />

      <p className="text-xs text-ink-3">
        出典：
        <a href="https://www.stat.go.jp/data/roudou/longtime/03roudou.html" className="underline" target="_blank" rel="noreferrer">
          総務省統計局「労働力調査（基本集計）」長期時系列データ
        </a>
        （表1 a-1、a-4）、
        <a href="https://www.mhlw.go.jp/toukei/list/114-1.html" className="underline" target="_blank" rel="noreferrer">
          厚生労働省「一般職業紹介状況（職業安定業務統計）」
        </a>
        （第2表・第3表・第11表、パートタイムを含む一般）。e-Stat から取得。
        {lastImport && `最終取得：${new Date(lastImport).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}。`}
      </p>
    </div>
  );
}

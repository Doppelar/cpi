import { buildMinWageView, fiscalYearLabel } from "@/lib/minwage/view";
import { MINWAGE_PAGE_URL } from "@/lib/minwage/source";
import { getLastImport, getStatValues } from "@/lib/stats/queries";
import { FeedbackLink } from "./feedback-link";
import { MinWageCharts } from "./minwage-charts";

const yen = (value: number | null | undefined, digits = 0) =>
  value == null ? "—" : `${value.toLocaleString("ja-JP", { maximumFractionDigits: digits, minimumFractionDigits: digits })}円`;

export async function MinWageDashboard() {
  const [values, lastImport] = await Promise.all([getStatValues("minwage."), getLastImport("minwage")]);
  const view = buildMinWageView(values);
  if (!view || !view.stats) {
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        データを準備中です。しばらくしてからもう一度ご覧ください。
      </p>
    );
  }
  const national = view.national.find((n) => n.year === view.latestYear)?.value ?? null;
  const previousNational = view.national.find((n) => n.year === view.latestYear - 1)?.value ?? null;
  const highest = view.prefectures.filter((p) => p.amount === view.stats?.max).map((p) => p.name);
  const lowest = view.prefectures.filter((p) => p.amount === view.stats?.min).map((p) => p.name);
  const effectiveDates = view.prefectures.map((p) => p.effective).filter((d): d is string => d != null).sort();
  const fullHours = (hourly: number) => Math.round(hourly * 8 * 21);

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">最低賃金（都道府県別）</h1>
          <p className="text-sm text-ink-3">最新：{fiscalYearLabel(view.latestYear)}</p>
        </div>
        <p className="text-sm text-ink-2">
          最低賃金は、都道府県ごとに決まる「これより低い時給で働かせてはいけない」金額です。毎年見直され、多くは10月ごろから新しい金額になります。
        </p>
        <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div className="rounded-2xl border border-line bg-card p-6">
            <p className="text-sm text-ink-2">全国加重平均額（厚生労働省の公表値）</p>
            <p className="tabular mt-1 text-4xl font-bold">{yen(national)}</p>
            <p className="tabular mt-2 text-sm text-ink-2">
              前年度 {yen(previousNational)}
              {national != null && previousNational != null && `から ${Math.round(national - previousNational)}円の引き上げ`}
            </p>
            <p className="mt-3 text-sm text-ink-2">
              全国加重平均は、都道府県ごとの最低賃金を、そこで働く人の数で重みづけした平均です。働く人が多い大都市の金額が強く反映されます。
            </p>
            {national != null && (
              <p className="mt-2 text-xs text-ink-3">
                目安：この時給で1日8時間・月21日働くと、月 約{fullHours(national).toLocaleString("ja-JP")}円（税・社会保険料を引く前）。
              </p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">最も高い</p>
              <p className="tabular mt-1 text-2xl font-bold">{yen(view.stats.max)}</p>
              <p className="text-sm text-ink-2">{highest.join("・")}</p>
            </div>
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">最も低い</p>
              <p className="tabular mt-1 text-2xl font-bold">{yen(view.stats.min)}</p>
              <p className="text-sm text-ink-2">{lowest.join("・")}</p>
            </div>
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">最高と最低の差</p>
              <p className="tabular mt-1 text-2xl font-bold">{yen(view.stats.gap)}</p>
              <p className="text-xs text-ink-3">最低は最高の {Math.round((view.stats.min / view.stats.max) * 1000) / 10}%</p>
            </div>
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">47都道府県の中央値</p>
              <p className="tabular mt-1 text-2xl font-bold">{yen(view.stats.median)}</p>
              <p className="text-xs text-ink-3">
                単純平均 {yen(view.stats.mean, 1)}（どちらもこのサイトの計算で、公表値ではありません）
              </p>
            </div>
          </div>
        </div>
      </section>

      <MinWageCharts view={view} />

      <section className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">この数字の見方</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>
            全国加重平均額は厚生労働省の公表値です。中央値・単純平均は、47都道府県の金額をそのまま並べてこのサイトで計算したもので、働く人の数は反映していません。
          </li>
          <li>
            {view.latestYear}年度の発効日は、都道府県によって{effectiveDates[0]}〜{effectiveDates[effectiveDates.length - 1]}とばらつきます。発効日より前は、前年度の金額が適用されます。
          </li>
          <li>ここに載せているのは地域別最低賃金です。特定の産業に別に決められた「特定最低賃金」は含みません。</li>
          <li>金額は名目です。物価の上がり分は差し引いていません。</li>
        </ul>
      </section>

      <FeedbackLink from="/saiteichingin" subject="最低賃金" />

      <p className="text-xs text-ink-3">
        出典：
        <a href={MINWAGE_PAGE_URL} className="underline" target="_blank" rel="noreferrer">
          厚生労働省「地域別最低賃金の全国一覧」
        </a>
        （平成14年度から令和8年度までの地域別最低賃金改定状況）。
        {lastImport && `最終取得：${new Date(lastImport).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}。`}
      </p>
    </div>
  );
}

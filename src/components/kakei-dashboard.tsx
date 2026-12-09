import { formatMonth } from "@/lib/cpi/areas";
import { formatSigned } from "@/lib/cpi/chart-data";
import { getSurveyResult, RESULT_DAYS } from "@/lib/impressions/store";
import {
  buildChartRows,
  findItem,
  formatYen,
  groupByMonth,
  priceGap,
  streak,
} from "@/lib/kakei/chart-data";
import { CATEGORY_CODES, table1Name } from "@/lib/kakei/parse";
import {
  getKakeiItemMonths,
  getKakeiItems,
  getKakeiMonthly,
  getKakeiSummary,
} from "@/lib/kakei/queries";
import { KAKEI_PAGE_URL, KAKEI_PDF_URL } from "@/lib/kakei/source";
import { KakeiIntroNote } from "./easy-notes";
import { FeedbackLink } from "./feedback-link";
import { ImpressionSurvey } from "./impression-survey";
import { InterviewLink } from "./interview-link";
import { KakeiCharts } from "./kakei-charts";
import { type CategoryRow, KakeiMonthExplorer } from "./kakei-month-explorer";

const tone = (value: number | null) =>
  value == null || value === 0 ? "" : value > 0 ? "text-up" : "text-down";

export async function KakeiDashboard({ requestedYm }: { requestedYm?: string }) {
  const [monthly, itemMonths, summary, surveyResult] = await Promise.all([
    getKakeiMonthly(),
    getKakeiItemMonths(),
    getKakeiSummary(),
    getSurveyResult("kakei"),
  ]);
  const months = groupByMonth(monthly);
  const rows = buildChartRows(months, summary);
  const latest = rows[rows.length - 1];
  if (!latest) {
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        データを準備中です。しばらくしてからもう一度ご覧ください。
      </p>
    );
  }
  const latestMonth = months[months.length - 1];
  const ymList = months.map((month) => month.ym);
  const selected =
    requestedYm && ymList.includes(Number(requestedYm)) ? Number(requestedYm) : latest.ym;
  const selectedMonth = months[ymList.indexOf(selected)];
  const itemsYm = itemMonths.includes(selected) ? selected : (itemMonths[itemMonths.length - 1] ?? null);
  const [items, latestItems] = await Promise.all([
    itemsYm ? getKakeiItems(itemsYm) : Promise.resolve([]),
    itemMonths.length ? getKakeiItems(itemMonths[itemMonths.length - 1]) : Promise.resolve([]),
  ]);

  const toRow = (code: (typeof CATEGORY_CODES)[number] | "consumption"): CategoryRow => {
    const value = selectedMonth.get(code);
    return {
      code,
      name: table1Name(code),
      amount: value?.amount ?? null,
      realYoy: value?.realYoy ?? null,
      nominalYoy: value?.nominalYoy ?? null,
      contrib: code === "consumption" ? null : (value?.contrib ?? null),
    };
  };

  const gap = priceGap(latest.nominalYoy, latest.realYoy);
  const run = streak(rows);
  const income = latestMonth.get("income");
  const disposable = latestMonth.get("disposable");
  const propensity = latestMonth.get("propensity");
  const engel = findItem(latestItems, "エンゲル係数");
  const engelIsLatest = itemMonths[itemMonths.length - 1] === latest.ym;

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">生活費（家計調査）</h1>
          <p className="text-sm text-ink-3">最新：{formatMonth(latest.ym)}分</p>
        </div>

        <KakeiIntroNote
          monthLabel={formatMonth(latest.ym)}
          amount={formatYen(latest.consumption)}
          nominal={formatSigned(latest.nominalYoy)}
          real={formatSigned(latest.realYoy)}
        />

        <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div className="rounded-2xl border border-line bg-card p-6">
            <p className="text-sm text-ink-2">1世帯あたりの消費支出（二人以上の世帯・1か月）</p>
            <p className="tabular mt-1 text-4xl font-bold">{formatYen(latest.consumption)}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
              <div>
                <dt className="text-ink-3">前年同月比（実質）</dt>
                <dd className={`tabular text-2xl font-bold ${tone(latest.realYoy)}`}>
                  {formatSigned(latest.realYoy)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">前年同月比（名目）</dt>
                <dd className="tabular text-2xl font-bold">{formatSigned(latest.nominalYoy)}</dd>
              </div>
            </dl>
            {latest.saMom != null && (
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-ink-3">前月比（季節調整値・実質）</dt>
                  <dd className={`tabular text-lg font-bold ${tone(latest.saMom)}`}>
                    {formatSigned(latest.saMom)}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-3">実質の3か月後方移動平均</dt>
                  <dd className="tabular text-lg font-bold">{formatSigned(latest.realMa3)}</dd>
                </div>
              </dl>
            )}
            <p className="mt-3 text-sm text-ink-2">
              {gap != null && gap > 0 && (
                <>
                  使った金額は1年前より{formatSigned(latest.nominalYoy)}ですが、物価の上がり分（約{gap.toFixed(1)}ポイント）を除くと
                  {latest.realYoy != null && latest.realYoy < 0 ? "買った量は減っています" : "買った量はあまり増えていません"}。
                </>
              )}
              {run && run.months >= 2 && (
                <>
                  実質は{run.months}か月連続の{run.sign < 0 ? "減少" : "増加"}です。
                </>
              )}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">実収入（勤労者世帯）</p>
              <p className="tabular mt-1 text-2xl font-bold">{formatYen(income?.amount ?? null)}</p>
              <p className="tabular text-sm text-ink-2">
                実質 <span className={tone(income?.realYoy ?? null)}>{formatSigned(income?.realYoy ?? null)}</span>
                ／名目 {formatSigned(income?.nominalYoy ?? null)}
              </p>
              <p className="mt-1 text-xs text-ink-3">給料・ボーナス・年金などを合わせた家庭の収入</p>
            </div>
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">可処分所得（手取り）</p>
              <p className="tabular mt-1 text-2xl font-bold">{formatYen(disposable?.amount ?? null)}</p>
              <p className="tabular text-sm text-ink-2">
                実質 <span className={tone(disposable?.realYoy ?? null)}>{formatSigned(disposable?.realYoy ?? null)}</span>
                ／名目 {formatSigned(disposable?.nominalYoy ?? null)}
              </p>
              <p className="mt-1 text-xs text-ink-3">実収入から税金・社会保険料を引いた残り</p>
            </div>
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">平均消費性向（勤労者世帯）</p>
              <p className="tabular mt-1 text-2xl font-bold">
                {propensity?.amount == null ? "—" : `${propensity.amount.toFixed(1)}%`}
              </p>
              <p className="tabular text-sm text-ink-2">
                前年同月差 {formatSigned(propensity?.nominalYoy ?? null, 1, "ポイント")}
              </p>
              <p className="mt-1 text-xs text-ink-3">手取りのうち、生活に使った割合</p>
            </div>
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">エンゲル係数</p>
              <p className="tabular mt-1 text-2xl font-bold">
                {engel?.values.all.amount == null ? "—" : `${engel.values.all.amount.toFixed(1)}%`}
              </p>
              <p className="tabular text-sm text-ink-2">
                前年同月 {engel?.values.all.rate == null ? "—" : `${engel.values.all.rate.toFixed(1)}%`}
                {!engelIsLatest && itemMonths.length > 0 && `（${formatMonth(itemMonths[itemMonths.length - 1])}分）`}
              </p>
              <p className="mt-1 text-xs text-ink-3">消費支出のうち、食べ物に使った割合</p>
            </div>
          </div>
        </div>
        <p className="text-sm text-ink-2">
          家計調査は、全国の約9千世帯がつけた家計簿から、収入と支出を毎月まとめた統計です。
          <a href="#about" className="text-accent underline">
            くわしい見方はこちら
          </a>
        </p>
      </section>

      <KakeiCharts rows={rows} />

      {latest.realYoy != null && (
        <ImpressionSurvey
          survey="kakei"
          ym={latest.ym}
          value={`${formatSigned(latest.realYoy)}（名目 ${formatSigned(latest.nominalYoy)}）`}
          initialResult={surveyResult}
          days={RESULT_DAYS}
        />
      )}
      <InterviewLink topic="kakei" subject="生活費" />

      <KakeiMonthExplorer
        months={ymList}
        selected={selected}
        categories={CATEGORY_CODES.map(toRow)}
        total={toRow("consumption")}
        itemsYm={itemsYm}
        items={items}
      />

      <KakeiAbout />

      <FeedbackLink from="/kakei" subject="家計調査（生活費）" />

      <p className="text-xs text-ink-3">
        出典：総務省統計局「家計調査（家計収支編）」（
        <a className="underline" href={KAKEI_PAGE_URL} target="_blank" rel="noreferrer">
          {KAKEI_PAGE_URL}
        </a>
        ）の第1表・第2表（Excel）と
        <a className="underline" href={KAKEI_PDF_URL} target="_blank" rel="noreferrer">
          家計調査報告（PDF）
        </a>
        をもとに作成。季節調整済実質指数・前月比・3か月後方移動平均は PDF の値で、季節調整値は毎年1月分の公表時に過去にさかのぼって改定されます。実質化には消費者物価指数（持家の帰属家賃を除く総合）が使われています。
      </p>
    </div>
  );
}

function KakeiAbout() {
  return (
    <section id="about" className="scroll-mt-4 space-y-6 rounded-2xl border border-line bg-card p-5 sm:p-8">
      <h2 className="text-xl font-bold">家計調査とは</h2>
      <div className="space-y-3 leading-relaxed text-ink-2">
        <p>
          総務省統計局が毎月行っている調査で、全国から選ばれた世帯に家計簿をつけてもらい、収入と支出を集計しています。
          二人以上の世帯の結果は、調査した月の翌々月の上旬に公表されます（例：10月分は12月上旬）。
        </p>
        <h3 className="pt-2 font-bold text-ink">名目と実質</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">名目</strong>：家計簿に書かれた金額そのものの増え方です。
          </li>
          <li>
            <strong className="text-ink">実質</strong>：名目から物価の上がり分を除いた増え方で、買った量（サービスの回数）の変化の目安です。
            物価には、消費者物価指数のうち「持家の帰属家賃を除く総合」が使われます。
          </li>
        </ul>
        <h3 className="pt-2 font-bold text-ink">世帯の分け方</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">二人以上の世帯</strong>：2人以上で暮らす世帯全体。このページの消費支出の中心の数字です。
          </li>
          <li>
            <strong className="text-ink">勤労者世帯</strong>：世帯主が会社や役所などに勤めている世帯。収入（実収入・可処分所得）はこの世帯について集計されます。
          </li>
          <li>
            <strong className="text-ink">無職世帯</strong>：世帯主が仕事をしていない世帯。多くは年金で暮らす高齢の世帯です。
          </li>
        </ul>
        <h3 className="pt-2 font-bold text-ink">見るときの注意</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            調査する世帯の数が限られるため、月ごとのぶれが大きい統計です。車の購入や授業料など、たまにしかない大きな支出で数字が動くこともあります。
            1か月だけでなく、数か月の流れで見るのがおすすめです。
          </li>
          <li>
            「消費支出（除く住居等）」は、ぶれの大きい住居・自動車等購入・贈与金・仕送り金を除いた数字です。
          </li>
          <li>
            お店の売上の統計（商業動態統計）は主に「もの」の売上の合計、賃金の統計（毎月勤労統計）は働く人1人あたりの給料です。
            家計調査は1世帯あたりの平均で、サービスへの支出や年金なども含むため、数字の動きがそろわないことがあります。
          </li>
          <li>
            このページでは、統計局が毎月公表する直近25か月分の表を取り込み、それより前の月も消さずに積み上げています。
          </li>
        </ul>
      </div>
    </section>
  );
}

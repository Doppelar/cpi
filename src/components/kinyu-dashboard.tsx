import { formatMonth } from "@/lib/cpi/areas";
import { formatQuarter } from "@/lib/gdp/parse";
import { indicator } from "@/lib/stats/catalog";
import { getIndicatorValues, getLastImport } from "@/lib/stats/queries";
import { latestWithChanges, monthlySeries } from "@/lib/stats/series";
import { quarterlySeries } from "@/lib/gdp/view";
import { moneyVelocity } from "@/lib/kinyu/velocity";
import { equityToGdp, equityToMoney } from "@/lib/kinyu/ratios";
import { FeedbackLink } from "./feedback-link";
import { IndicatorChart } from "./indicator-chart";

type Value = { indicator: string; period: string; dimension: string; value: number };

/** 日次（"2026-12-07"）の最新の値と、その日付 */
function latestDaily(values: readonly Value[], id: string, dimension = "") {
  const list = values.filter((v) => v.indicator === id && v.dimension === dimension).sort((a, b) => a.period.localeCompare(b.period));
  const last = list[list.length - 1];
  if (!last) return null;
  const yearAgo = [...list].reverse().find((v) => v.period <= `${Number(last.period.slice(0, 4)) - 1}${last.period.slice(4)}`);
  return { date: last.period, value: last.value, yearAgo: yearAgo?.value ?? null, yearAgoDate: yearAgo?.period ?? null };
}

const dateLabel = (period: string) => {
  const [y, m, d] = period.split("-").map(Number);
  return `${y}年${m}月${d}日`;
};

export async function KinyuDashboard() {
  const [monthly, jgb, daily, money, gdp, lastImport] = await Promise.all([
    getIndicatorValues(["fin.usdjpy", "fin.reer", "fin.call_rate", "fin.base_rate", "fin.monetary_base_yoy", "fin.m2_yoy", "fin.m3_yoy", "fin.bank_loans_yoy"], [""]),
    getIndicatorValues(["fin.jgb"], ["2y", "10y", "30y"]),
    getIndicatorValues(["fin.usdjpy_daily", "fin.call_rate_daily", "fin.jgb_daily"], ["", "10y"]),
    getIndicatorValues(["fin.monetary_base", "fin.m2", "fin.m3", "fin.broad_liquidity", "fin.cash", "fin.deposit_money", "fin.m2_sa", "fin.m3_sa", "fin.bank_loans", "fin.listed_equity"], [""]),
    getIndicatorValues(["gdp.nominal"], [""]),
    getLastImport("kinyu"),
  ]);
  const usdjpy = monthlySeries(monthly, "fin.usdjpy");
  if (usdjpy.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        データを準備中です。しばらくしてからもう一度ご覧ください。
      </p>
    );
  }
  const fx = latestDaily(daily, "fin.usdjpy_daily");
  const jgb10 = latestDaily(daily, "fin.jgb_daily", "10y");
  const call = latestDaily(daily, "fin.call_rate_daily");
  const reer = latestWithChanges(monthlySeries(monthly, "fin.reer"));
  const m2 = latestWithChanges(monthlySeries(monthly, "fin.m2_yoy"));
  const since1970 = (points: { ym: number; value: number }[]) => points.filter((p) => p.ym >= 197001);
  /** 億円 → 兆円 */
  const cho = (points: { ym: number; value: number }[]) => points.map((p) => ({ ym: p.ym, value: Math.round(p.value / 100) / 100 }));
  const nominalGdp = quarterlySeries(gdp, "gdp.nominal");
  const velocityM2 = moneyVelocity(nominalGdp, monthlySeries(money, "fin.m2_sa"));
  const velocityM3 = moneyVelocity(nominalGdp, monthlySeries(money, "fin.m3_sa"));
  const m3Level = latestWithChanges(monthlySeries(money, "fin.m3"));
  const v2 = velocityM2[velocityM2.length - 1];
  const v2YearAgo = velocityM2.find((p) => v2 && p.ym === v2.ym - 100);
  const loans = latestWithChanges(monthlySeries(money, "fin.bank_loans"));
  const loansYoy = latestWithChanges(monthlySeries(monthly, "fin.bank_loans_yoy"));
  const equity = quarterlySeries(money, "fin.listed_equity");
  const equityGdp = equityToGdp(equity, nominalGdp);
  const equityM2 = equityToMoney(equity, monthlySeries(money, "fin.m2"));
  const eg = equityGdp[equityGdp.length - 1];
  const egYearAgo = equityGdp.find((p) => eg && p.ym === eg.ym - 100);
  const lastEquity = equity[equity.length - 1];
  /** 億円 → 兆円（整数） */
  const choText = (value: number) => `${Math.round(value / 10000).toLocaleString("ja-JP")}兆円`;

  const cards = [
    {
      label: "ドル円",
      value: fx ? `${fx.value.toFixed(2)}円` : "—",
      sub: fx?.yearAgo != null ? `1年前 ${fx.yearAgo.toFixed(2)}円` : "",
      note: "1ドルが何円か（東京市場17時）。数字が大きいほど円安",
      when: fx ? dateLabel(fx.date) : "",
    },
    {
      label: "長期金利（10年国債利回り）",
      value: jgb10 ? `${jgb10.value.toFixed(3)}%` : "—",
      sub: jgb10?.yearAgo != null ? `1年前 ${jgb10.yearAgo.toFixed(3)}%` : "",
      note: "住宅ローンの固定金利などの目安になる金利",
      when: jgb10 ? dateLabel(jgb10.date) : "",
    },
    {
      label: "短期金利（無担保コール翌日物）",
      value: call ? `${call.value.toFixed(3)}%` : "—",
      sub: call?.yearAgo != null ? `1年前 ${call.yearAgo.toFixed(3)}%` : "",
      note: "日本銀行の金融政策の誘導目標になっている金利（実際の取引の平均）",
      when: call ? dateLabel(call.date) : "",
    },
    {
      label: "実質実効為替レート",
      value: reer ? reer.value.toFixed(1) : "—",
      sub: reer?.yearAgo != null ? `1年前 ${reer.yearAgo.toFixed(1)}（2020年=100）` : "",
      note: "物価の違いも考えた円の総合的な実力。小さいほど円の購買力が弱い",
      when: reer ? `${formatMonth(reer.ym)}分` : "",
    },
    {
      label: "お金の総量（M3）",
      value: m3Level ? `${Math.round(m3Level.value / 10000).toLocaleString("ja-JP")}兆円` : "—",
      sub: m3Level?.yearAgo != null ? `1年前 ${Math.round(m3Level.yearAgo / 10000).toLocaleString("ja-JP")}兆円` : "",
      note: "現金と、すべての預金取扱機関の預金の合計（平均残高）",
      when: m3Level ? `${formatMonth(m3Level.ym)}分` : "",
    },
    {
      label: "貨幣流通速度（M2）",
      value: v2 ? `${v2.value.toFixed(3)}回` : "—",
      sub: v2YearAgo ? `1年前 ${v2YearAgo.value.toFixed(3)}回` : "",
      note: "名目GDP÷M2。お金が1年に何回使われたかの目安（このサイトの計算）",
      when: v2 ? formatQuarter(v2.ym) : "",
    },
    {
      label: "銀行貸出（総貸出平残）",
      value: loans ? choText(loans.value) : "—",
      sub: loansYoy ? `前年比 ${loansYoy.value > 0 ? "+" : ""}${loansYoy.value.toFixed(1)}%` : "",
      note: "国内の銀行が企業・個人などに貸しているお金（月中平均）",
      when: loans ? `${formatMonth(loans.ym)}分` : "",
    },
    {
      label: "上場株式の時価",
      value: lastEquity ? choText(lastEquity.value) : "—",
      sub: eg ? `名目GDPの ${eg.value.toFixed(0)}%${egYearAgo ? `（1年前 ${egYearAgo.value.toFixed(0)}%）` : ""}` : "",
      note: "国内で発行された上場株式の四半期末の時価の合計（資金循環統計）",
      when: lastEquity ? `${formatQuarter(lastEquity.ym)}末` : "",
    },
  ];

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">金利・為替・マネー</h1>
        </div>
        <p className="text-sm text-ink-2">
          円の値打ち（為替）、お金を借りるときの値段（金利）、世の中に出回るお金の量です。円安・金利の上昇は、良い面と悪い面の両方があるため、色で良し悪しは付けていません。
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <div key={card.label} className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">{card.label}</p>
              <p className="tabular mt-1 text-3xl font-bold">{card.value}</p>
              <p className="tabular text-sm text-ink-2">{card.sub}</p>
              <p className="mt-1 text-xs text-ink-3">{card.note}</p>
              <p className="mt-1 text-xs text-ink-3">{card.when}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <IndicatorChart
          title="ドル円（月中平均）"
          description="東京市場の17時時点の相場の月平均です。線が上がるほど円安（1ドルを買うのに多くの円が要る）です。"
          series={[{ key: "usdjpy", label: "ドル円", color: "var(--s1)", points: usdjpy }]}
          unit="円"
          digits={2}
          csvName="usdjpy"
        />
        <IndicatorChart
          title="実質実効為替レート指数"
          description="点線の100が2020年平均です。長い期間で見ると、名目のドル円より「円の買う力」の変化がよく分かります。"
          series={[{ key: "reer", label: "実質実効為替レート", color: "var(--s3)", points: monthlySeries(monthly, "fin.reer") }]}
          unit=""
          reference={100}
          zero
          defaultRange="all"
          csvName="real-effective-exchange-rate"
        />
        <IndicatorChart
          title="金利（月平均）"
          description="国債利回りは財務省の日次の値、コール翌日物は日本銀行の日次の値を、このサイトで月平均したものです。基準貸付利率は日本銀行の公表値です。"
          series={[
            { key: "call", label: "無担保コール翌日物", color: "var(--s2)", points: monthlySeries(monthly, "fin.call_rate") },
            { key: "jgb2", label: "国債2年", color: "var(--s4)", points: monthlySeries(jgb, "fin.jgb", "2y") },
            { key: "jgb10", label: "国債10年", color: "var(--s1)", points: monthlySeries(jgb, "fin.jgb", "10y") },
            { key: "jgb30", label: "国債30年", color: "var(--s7)", points: monthlySeries(jgb, "fin.jgb", "30y") },
            { key: "base", label: "基準貸付利率", color: "var(--text-primary)", dashed: true, points: since1970(monthlySeries(monthly, "fin.base_rate")) },
          ]}
          unit="%"
          digits={3}
          reference={0}
          csvName="interest-rates"
        />
        <IndicatorChart
          title="お金の総量（平均残高）"
          description="縦軸は0からです。マネタリーベースは日本銀行が供給したお金、M2・M3は企業や個人が持っているお金、広義流動性はそれに投資信託や国債などを加えたものです。M2・M3・広義流動性は2003年4月からです。"
          series={[
            { key: "bl", label: "広義流動性", color: "var(--s7)", points: cho(monthlySeries(money, "fin.broad_liquidity")) },
            { key: "m3", label: "M3", color: "var(--s3)", points: cho(monthlySeries(money, "fin.m3")) },
            { key: "m2", label: "M2", color: "var(--s1)", points: cho(monthlySeries(money, "fin.m2")) },
            { key: "mb", label: "マネタリーベース", color: "var(--s2)", points: cho(since1970(monthlySeries(money, "fin.monetary_base"))) },
          ]}
          unit="兆円"
          digits={0}
          zero
          defaultRange="20y"
          csvName="money-stock-level"
        />
        <IndicatorChart
          title="現金と預金（M3の内訳、平均残高）"
          description="現金通貨はお札と硬貨、預金通貨は普通預金などすぐ引き出せる預金です。定期預金などは、このどちらにも入りません。"
          series={[
            { key: "deposit", label: "預金通貨", color: "var(--s1)", points: cho(monthlySeries(money, "fin.deposit_money")) },
            { key: "cash", label: "現金通貨", color: "var(--s4)", points: cho(monthlySeries(money, "fin.cash")) },
          ]}
          unit="兆円"
          digits={0}
          zero
          defaultRange="all"
          csvName="cash-deposit"
        />
        <IndicatorChart
          title="貨幣流通速度（名目GDP ÷ マネーストック）"
          description="1年間の名目GDPを、その期のお金の量（季節調整値の3か月平均）で割った値です。値が下がるときは、経済の規模（名目GDP）に比べて、預金などとして持たれたままのお金が増えていることを表し、上がるときはその逆です。このサイトでの計算で、公表値ではありません。"
          series={[
            { key: "m2", label: "M2の流通速度", color: "var(--s1)", points: velocityM2 },
            { key: "m3", label: "M3の流通速度", color: "var(--s3)", points: velocityM3 },
          ]}
          unit="回"
          digits={3}
          zero
          quarterly
          defaultRange="all"
          csvName="money-velocity"
        />
        <IndicatorChart
          title="銀行貸出（総貸出平均残高）"
          description="国内の銀行（都市銀行・地方銀行など）が、企業・個人・地方公共団体などに貸しているお金の月中平均です。縦軸は0からです。"
          series={[{ key: "loans", label: "総貸出平残（銀行計）", color: "var(--s5)", points: cho(monthlySeries(money, "fin.bank_loans")) }]}
          unit="兆円"
          digits={0}
          zero
          defaultRange="all"
          csvName="bank-loans"
        />
        <IndicatorChart
          title="上場株式の時価（四半期末）"
          description="国内の企業・金融機関が発行している上場株式の、四半期末の時価の合計です（日本銀行「資金循環統計」）。株式時価総額に近い値で、株価が上がると増え、下がると減ります。縦軸は0からです。"
          series={[{ key: "equity", label: "上場株式の時価", color: "var(--s6)", points: cho(equity) }]}
          unit="兆円"
          digits={0}
          zero
          quarterly
          defaultRange="all"
          csvName="listed-equity"
        />
        <IndicatorChart
          title="上場株式の時価 ÷ 名目GDP、÷ M2"
          description="株式の時価が、経済の規模（名目GDP）やお金の量（M2）の何%にあたるかです。名目GDPとの比率は「バフェット指標」とも呼ばれます。このサイトでの計算で、公表値ではありません。株価の先行きを示すものではありません。"
          series={[
            { key: "gdp", label: "÷ 名目GDP", color: "var(--s1)", points: equityGdp },
            { key: "m2", label: "÷ M2", color: "var(--s3)", points: equityM2 },
          ]}
          unit="%"
          digits={1}
          reference={100}
          zero
          quarterly
          defaultRange="all"
          csvName="equity-ratios"
        />
        <IndicatorChart
          title="お金の量（前年同月比）"
          description="マネタリーベースは日本銀行が直接供給するお金、マネーストック（M2・M3）は企業や個人が持っている預金などのお金です。"
          series={[
            { key: "mb", label: "マネタリーベース", color: "var(--s2)", points: since1970(monthlySeries(monthly, "fin.monetary_base_yoy")) },
            { key: "m2", label: "M2", color: "var(--s1)", points: monthlySeries(monthly, "fin.m2_yoy") },
            { key: "m3", label: "M3", color: "var(--s3)", points: monthlySeries(monthly, "fin.m3_yoy") },
            { key: "loans", label: "銀行貸出", color: "var(--s5)", points: monthlySeries(monthly, "fin.bank_loans_yoy") },
          ]}
          unit="%"
          reference={0}
          csvName="money"
        />
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">この数字の見方</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>日本銀行が決める「政策金利」そのものではなく、実際に取引されたコール翌日物の金利を載せています。{indicator("fin.call_rate").definition}。</li>
          <li>月平均はこのサイトで計算した値です。今月分はまだ月の途中の平均です。</li>
          <li>マネーストックは2004年4月から統計の作り方が変わっていて、それより前はマネーサプライの値です。残高は2003年4月からの新しい統計だけを載せています。</li>
          <li>貨幣流通速度 ＝ 名目GDP（季節調整値・年率換算、内閣府）÷ マネーストック（平均残高・季節調整値の四半期平均、日本銀行）。単位をそろえるため、名目GDPの10億円を億円に直して割っています。</li>
          <li>上場株式の時価 ÷ 名目GDP ＝ 上場株式の時価（四半期末、日本銀行「資金循環統計」）÷ 名目GDP（季節調整値・年率換算）。÷ M2 は、その四半期の最後の月のM2（平均残高、原数値）で割っています。どちらもこのサイトでの計算です。</li>
          <li>資金循環統計の直近の四半期は速報で、あとで改訂されることがあります。</li>
          <li>ユーロ円は日本銀行の時系列統計に東京市場の系列がないため、載せていません。</li>
          <li>株価指数（日経平均・TOPIX）は、データ提供元の再配信の条件を確認できていないため、載せていません。株式市場の規模は、日本銀行が公表している資金循環統計の上場株式の時価で示しています。</li>
        </ul>
      </section>

      <FeedbackLink from="/kinyu" subject="金利・為替" />

      <p className="text-xs text-ink-3">
        出典：
        <a href="https://www.stat-search.boj.or.jp/" className="underline" target="_blank" rel="noreferrer">
          日本銀行「時系列統計データ」
        </a>
        （FM01 無担保コールO/N物レート、FM08 東京市場ドル・円、FM09 実質実効為替レート、IR01 基準貸付利率、MD01 マネタリーベース、MD02 マネーストック、MD13 貸出・預金動向、FF 資金循環）、
        <a href="https://www.mof.go.jp/jgbs/reference/interest_rate/index.htm" className="underline" target="_blank" rel="noreferrer">
          財務省「国債金利情報」
        </a>
        。{lastImport && `最終取得：${new Date(lastImport).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}。`}
      </p>
    </div>
  );
}

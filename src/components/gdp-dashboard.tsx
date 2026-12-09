import { formatQuarter } from "@/lib/gdp/parse";
import { contributionRows, quarterlySeries } from "@/lib/gdp/view";
import { getIndicatorValues, getLastImport } from "@/lib/stats/queries";
import { FeedbackLink } from "./feedback-link";
import { GdpContribChart } from "./gdp-contrib-chart";
import { IndicatorChart } from "./indicator-chart";

const signed = (v: number | null | undefined, unit = "%") => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}${unit}`);
const cho = (v: number | null | undefined) => (v == null ? "—" : `${(v / 1000).toLocaleString("ja-JP", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}兆円`);

export async function GdpDashboard() {
  const [levels, rates, contrib, lastImport] = await Promise.all([
    getIndicatorValues(["gdp.nominal", "gdp.real"], [""]),
    getIndicatorValues(["gdp.real_qoq", "gdp.real_annualized", "gdp.real_yoy", "gdp.nominal_yoy", "gdp.deflator_yoy"], null),
    getIndicatorValues(["gdp.contrib"], null),
    getLastImport("gdp"),
  ]);
  const real = quarterlySeries(levels, "gdp.real");
  const nominal = quarterlySeries(levels, "gdp.nominal");
  const qoq = quarterlySeries(rates, "gdp.real_qoq");
  if (real.length === 0 || qoq.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        データを準備中です。しばらくしてからもう一度ご覧ください。
      </p>
    );
  }
  const latestYm = real[real.length - 1].ym;
  const at = (indicator: string, dimension = "", ym = latestYm) =>
    quarterlySeries(indicator === "gdp.nominal" || indicator === "gdp.real" ? levels : rates, indicator, dimension).find((p) => p.ym === ym)?.value ?? null;
  const annualized = at("gdp.real_annualized");
  const prevYm = qoq.length > 1 ? qoq[qoq.length - 2].ym : null;
  const toCho = (points: { ym: number; value: number }[]) => points.map((p) => ({ ym: p.ym, value: Math.round(p.value) / 1000 }));

  const components = [
    { key: "consumption", label: "個人消費" },
    { key: "capex", label: "設備投資" },
    { key: "housing", label: "住宅投資" },
    { key: "government", label: "政府消費" },
    { key: "publicInvestment", label: "公共投資" },
    { key: "exports", label: "輸出" },
    { key: "imports", label: "輸入" },
  ];

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">GDP（国内総生産）</h1>
          <p className="text-sm text-ink-3">最新：{formatQuarter(latestYm)}</p>
        </div>
        <p className="text-sm text-ink-2">
          日本の国内で1年間（ここでは3か月ごと）に生み出されたもうけの合計です。「実質」は物価の動きを除いた量の変化、「名目」は金額そのものです。
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm font-semibold">実質GDP成長率（前期比）</p>
            <p className="tabular mt-1 text-3xl font-bold">{signed(at("gdp.real_qoq"))}</p>
            <p className="tabular text-sm text-ink-2">年率換算 {signed(annualized)}</p>
            <p className="mt-1 text-xs text-ink-3">前の期（{prevYm ? formatQuarter(prevYm) : "—"}）は {signed(prevYm ? at("gdp.real_qoq", "", prevYm) : null)}</p>
          </div>
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm font-semibold">名目GDP</p>
            <p className="tabular mt-1 text-3xl font-bold">{cho(at("gdp.nominal"))}</p>
            <p className="tabular text-sm text-ink-2">前年同期比 {signed(at("gdp.nominal_yoy"))}</p>
            <p className="mt-1 text-xs text-ink-3">季節調整値を1年分に換算した額</p>
          </div>
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm font-semibold">実質GDP（前年同期比）</p>
            <p className="tabular mt-1 text-3xl font-bold">{signed(at("gdp.real_yoy"))}</p>
            <p className="tabular text-sm text-ink-2">実質GDP {cho(at("gdp.real"))}（2020年価格）</p>
            <p className="mt-1 text-xs text-ink-3">季節調整をしていない原系列の比較</p>
          </div>
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm font-semibold">GDPデフレーター（前年同期比）</p>
            <p className="tabular mt-1 text-3xl font-bold">{signed(at("gdp.deflator_yoy"))}</p>
            <p className="mt-1 text-xs text-ink-3">
              国内で作られたもの全体の物価の動き。輸入品の値上がりは含まないため、消費者物価指数とは動きが違います
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <GdpContribChart rows={contributionRows(contrib)} />
        <IndicatorChart
          title="実質GDP・名目GDPの水準（季節調整値・年率換算）"
          description="縦軸は0からです。実質は2020年の物価で測った量、名目はその時々の金額です。"
          series={[
            { key: "real", label: "実質GDP", color: "var(--s1)", points: toCho(real) },
            { key: "nominal", label: "名目GDP", color: "var(--s2)", points: toCho(nominal) },
          ]}
          unit="兆円"
          digits={1}
          zero
          quarterly
          defaultRange="all"
          csvName="gdp-level"
        />
        <IndicatorChart
          title="前年同期比（実質・名目）とGDPデフレーター"
          description="名目の伸びと実質の伸びの差が、おおよそGDPデフレーター（物価）の伸びです。"
          series={[
            { key: "real", label: "実質", color: "var(--s1)", points: quarterlySeries(rates, "gdp.real_yoy") },
            { key: "nominal", label: "名目", color: "var(--s2)", points: quarterlySeries(rates, "gdp.nominal_yoy") },
            { key: "deflator", label: "GDPデフレーター", color: "var(--s4)", dashed: true, points: quarterlySeries(rates, "gdp.deflator_yoy") },
          ]}
          unit="%"
          reference={0}
          quarterly
          csvName="gdp-yoy"
        />
        <IndicatorChart
          title="需要項目ごとの実質の伸び（前年同期比）"
          description="季節調整をしていない原系列の前年同期比です。輸入の増加はGDPを押し下げる方向に働きます。"
          series={components.slice(0, 5).map((c, i) => ({
            key: c.key,
            label: c.label,
            color: ["var(--s1)", "var(--s3)", "var(--s5)", "var(--s7)", "var(--s4)"][i],
            points: quarterlySeries(rates, "gdp.real_yoy", c.key),
          }))}
          unit="%"
          reference={0}
          quarterly
          defaultRange="5y"
          csvName="gdp-components-yoy"
        />
        <IndicatorChart
          title="輸出・輸入（実質、前年同期比）"
          description="財貨・サービスの輸出入です。"
          series={[
            { key: "exports", label: "輸出", color: "var(--s3)", points: quarterlySeries(rates, "gdp.real_yoy", "exports") },
            { key: "imports", label: "輸入", color: "var(--s2)", points: quarterlySeries(rates, "gdp.real_yoy", "imports") },
          ]}
          unit="%"
          reference={0}
          quarterly
          defaultRange="5y"
          csvName="gdp-trade-yoy"
        />
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">この数字の見方</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>四半期ごとに、まず1次速報、約1か月後に2次速報が出ます。季節調整は毎回かけ直されるため、過去の値も1994年までさかのぼって変わります。このサイトは最新の速報で上書きします（すべて速報値です）。</li>
          <li>「年率換算」は、その期の前期比のペースが1年続いた場合の伸びです。前期比の約4倍になるため、数字が大きく見えます。</li>
          <li>実質値は「連鎖方式」で計算されていて、内訳を足しても合計と一致しません。</li>
          <li>一人当たりGDPは、人口のデータを取り込んだあとに加える予定です。</li>
        </ul>
      </section>

      <FeedbackLink from="/gdp" subject="GDP" />

      <p className="text-xs text-ink-3">
        出典：
        <a href="https://www.esri.cao.go.jp/jp/sna/sokuhou/sokuhou_top.html" className="underline" target="_blank" rel="noreferrer">
          内閣府経済社会総合研究所「四半期別GDP速報」
        </a>
        の統計表（名目・実質季節調整系列、前期比、年率、寄与度、前年同期比、デフレーター）。
        {lastImport && `最終取得：${new Date(lastImport).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}。`}
      </p>
    </div>
  );
}

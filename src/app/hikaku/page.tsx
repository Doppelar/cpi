import type { Metadata } from "next";
import { CompareExplorer } from "@/components/compare-explorer";
import { FeedbackLink } from "@/components/feedback-link";
import { loadCompareData } from "@/lib/compare/load";
import { COMPARE_SERIES, type CompareMode, parseSelection } from "@/lib/compare/series";

export const metadata: Metadata = {
  title: "指標をくらべる",
  description:
    "物価・賃金・家計の指標を選んで、同じグラフで比べられます。名目賃金と実質賃金と物価、消費と所得など。散布図では相関係数も確認できます。",
};

export const dynamic = "force-dynamic";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; s?: string; x?: string; y?: string }>;
}) {
  const params = await searchParams;
  const mode: CompareMode = params.mode === "index" ? "index" : "yoy";
  const isYoy = (id: string | undefined) => COMPARE_SERIES.some((s) => s.id === id && s.mode === "yoy");
  const data = await loadCompareData();
  const sources = [...new Set(COMPARE_SERIES.map((s) => s.source.replace(/全国$/, "").trim()))];

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold sm:text-3xl">指標をくらべる</h1>
        <p className="text-sm text-ink-2">
          物価・賃金・家計の指標を選んで、同じグラフで比べられます。選んだ組み合わせはURLに残るので、そのまま共有できます。
        </p>
      </section>
      <CompareExplorer
        data={data}
        initialMode={mode}
        initialSelection={parseSelection(params.s, mode)}
        initialX={isYoy(params.x) ? (params.x as string) : "cpi.total"}
        initialY={isYoy(params.y) ? (params.y as string) : "wage.nominal"}
      />
      <section className="space-y-2 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">比べるときの注意</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>名目は金額そのもの、実質は物価の上がり分を除いたものです。名目と実質を同じ線で比べないよう、名前に（名目）（実質）を付けています。</li>
          <li>実質賃金の計算に使う物価は「持家の帰属家賃を除く総合」で、グラフの消費者物価指数（総合）とは少し違います。</li>
          <li>家計調査は約9千世帯の家計簿、毎月勤労統計は事業所の給与の記録で、調べている対象が違います。</li>
          <li>「指数の動き」は、基準年の違う指数を、共通の最初の月を100として揃え直したこのサイトの換算です。公表されている指数の値とは違います。</li>
          <li>相関係数は、2つの指標が一緒に動く度合いです。原因と結果の関係を示すものではありません。</li>
        </ul>
        <p className="pt-2 text-xs text-ink-3">出典：{sources.join("、")}</p>
      </section>
      <FeedbackLink from="/hikaku" subject="指標の比較" />
    </div>
  );
}

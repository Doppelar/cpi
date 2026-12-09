import type { Metadata } from "next";
import { CompareExplorer } from "@/components/compare-explorer";
import { FeedbackLink } from "@/components/feedback-link";
import { loadCompareData } from "@/lib/compare/load";
import { COMPARE_SERIES, type CompareMode, parseSelection, SCATTER_SERIES } from "@/lib/compare/series";

export const metadata: Metadata = {
  title: "指標をくらべる",
  description:
    "物価・賃金・家計・雇用・GDP・金融の指標を選んで、同じグラフで比べられます。物価と賃金、物価と金利、マネーと株式の時価など。散布図では相関係数も確認できます。",
};

export const dynamic = "force-dynamic";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; s?: string; x?: string; y?: string }>;
}) {
  const params = await searchParams;
  const mode: CompareMode = params.mode === "index" || params.mode === "rate" ? params.mode : "yoy";
  const inScatter = (id: string | undefined) => SCATTER_SERIES.some((s) => s.id === id);
  const data = await loadCompareData();
  const sources = [...new Set(COMPARE_SERIES.map((s) => s.source.replace(/全国$/, "").trim()))];

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold sm:text-3xl">指標をくらべる</h1>
        <p className="text-sm text-ink-2">
          物価・賃金・家計・雇用・GDP・金融の指標を選んで、同じグラフで比べられます。「前年比」「指数の動き」「金利・率の水準」の3つの見方があり、単位がそろう指標どうしを重ねます。選んだ組み合わせはURLに残るので、そのまま共有できます。
        </p>
      </section>
      <CompareExplorer
        data={data}
        initialMode={mode}
        initialSelection={parseSelection(params.s, mode)}
        initialX={inScatter(params.x) ? (params.x as string) : "cpi.total"}
        initialY={inScatter(params.y) ? (params.y as string) : "wage.nominal"}
      />
      <section className="space-y-2 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">比べるときの注意</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>名目は金額そのもの、実質は物価の上がり分を除いたものです。名目と実質を同じ線で比べないよう、名前に（名目）（実質）を付けています。</li>
          <li>実質賃金の計算に使う物価は「持家の帰属家賃を除く総合」で、グラフの消費者物価指数（総合）とは少し違います。</li>
          <li>家計調査は約9千世帯の家計簿、毎月勤労統計は事業所の給与の記録で、調べている対象が違います。</li>
          <li>「指数の動き」は、基準年の違う指数を、共通の最初の月を100として揃え直したこのサイトの換算です。公表されている指数の値とは違います。</li>
          <li>「（四半期）」の指標は3か月に1つの値で、期の最後の月（3・6・9・12月）に置いています。月次の指標と散布図で比べるときは、その月どうしだけを使います。</li>
          <li>「※」の指標は、公表されている水準や日次の値から、このサイトで前年比や月平均を計算したものです（就業者数・雇用者数・ドル円・上場株式の時価の前年比、コール翌日物と国債利回りの月平均）。</li>
          <li>上場株式の時価は日本銀行「資金循環統計」の値で、株価指数（日経平均・TOPIX）ではありません。</li>
          <li>相関係数は、2つの指標が一緒に動く度合いです。原因と結果の関係を示すものではなく、先行きの予測を示すものでもありません。</li>
        </ul>
        <p className="pt-2 text-xs text-ink-3">出典：{sources.join("、")}</p>
      </section>
      <FeedbackLink from="/hikaku" subject="指標の比較" />
    </div>
  );
}

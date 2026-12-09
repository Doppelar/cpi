import type { Metadata } from "next";
import { FeedbackLink } from "@/components/feedback-link";
import { TaxSimulator } from "@/components/tax-simulator";
import { KENPO_SOURCE_URL } from "@/lib/sim/kenpo-r8";

export const metadata: Metadata = {
  title: "手取りシミュレーション（税・社会保険料）",
  description:
    "年収・年齢・勤め先の都道府県・家族構成から、所得税・住民税・社会保険料と手取りを試算します。令和8年の税制と令和8年度の保険料率を使い、料率を変えたときの手取りの変化も確かめられます。",
};

const SOURCES = [
  { label: "国税庁 No.1199 基礎控除", url: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1199.htm" },
  { label: "国税庁 No.1410 給与所得控除", url: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1410.htm" },
  { label: "国税庁 No.2260 所得税の税率", url: "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm" },
  { label: "総務省資料「個人住民税について」（令和8年10月6日 税制調査会）", url: "https://www.cao.go.jp/zei-cho/content/8life4kai2.pdf" },
  { label: "全国健康保険協会 令和8年3月分からの保険料額表", url: KENPO_SOURCE_URL },
  { label: "厚生労働省 令和8年度の雇用保険料率", url: "https://www.mhlw.go.jp/content/001692566.pdf" },
];

export default function TedoriPage() {
  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold sm:text-3xl">手取りシミュレーション（税・社会保険料）</h1>
        <p className="text-sm text-ink-2">
          会社員の年収から、社会保険料・所得税・住民税を差し引いた手取りを試算します。<strong>これは試算で、実際の統計や、あなたの給与明細の金額ではありません。</strong>
        </p>
      </section>

      <TaxSimulator />

      <section className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">計算のしかたと前提</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-ink-2">
          <li>
            社会保険料：（年収−賞与）÷12 から標準報酬月額を決め、令和8年度の料率×1/2 を12か月分。賞与は年2回に分けて支給とみなし、1,000円未満を切り捨てた額に料率をかけます（健康保険は年573万円、厚生年金は1回150万円が上限）。雇用保険は年収×0.5%。
          </li>
          <li>
            給与所得：年収から給与所得控除（令和8年分、最低74万円）を引きます。660万円未満は所得税法別表第五と同じく4千円刻みで計算します。
          </li>
          <li>
            所得税：給与所得−社会保険料−基礎控除（令和8年分、所得489万円以下は104万円）−配偶者控除・扶養控除。速算表で計算し、2.1%の復興特別所得税を加えて100円未満を切り捨てます。
          </li>
          <li>
            住民税（令和8年の所得にかかり、令和9年度に納める分）：給与所得−社会保険料−基礎控除43万円−配偶者控除33万円・扶養控除33万円（19〜22歳は45万円）。10%から調整控除を引き、均等割5,000円（森林環境税を含む標準額）を加えます。非課税の判定は1級地（大都市）の基準です。
          </li>
        </ol>
        <h3 className="pt-2 font-bold">この試算の限界</h3>
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>健康保険は協会けんぽの場合です。健康保険組合・共済組合・国民健康保険（自営業など）は料率や計算方法が違います。</li>
          <li>生命保険料控除・医療費控除・iDeCo・ふるさと納税・所得金額調整控除・定額減税などは入れていません。</li>
          <li>配偶者は収入なし、70歳未満としています。配偶者特別控除、障害者控除、ひとり親控除などは入れていません。</li>
          <li>住民税の均等割は、市区町村によって上乗せがあります。所得税は令和8年分の規則、社会保険料は令和8年度の料率で、対象の期間が少しずれます。</li>
          <li>標準報酬月額は、実際には4〜6月の給与で決まります。ここでは年収を12で割った月額で決めています。</li>
        </ul>
        <h3 className="pt-2 font-bold">出典</h3>
        <ul className="list-disc space-y-1 pl-5 text-xs">
          {SOURCES.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.label}</a>
            </li>
          ))}
        </ul>
      </section>

      <FeedbackLink from="/tedori" subject="手取りシミュレーション" />
    </div>
  );
}

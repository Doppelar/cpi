import type { Metadata } from "next";
import Link from "next/link";
import { FeedbackLink } from "@/components/feedback-link";
import { type CardMeta, WageCompare } from "@/components/wage-compare";
import { latestMonthly } from "@/lib/chingin/compare";
import {
  getCompareSeries,
  getImportStates,
  getLatestMeta,
  getSourceFiles,
} from "@/lib/chingin/compare-queries";
import { LONG_IMPORT_KEY } from "@/lib/chingin/long-import";
import { CHINGIN_IMPORT_KEY } from "@/lib/chingin/import";
import { MAIKIN_LIST_URL } from "@/lib/chingin/source";

export const metadata: Metadata = {
  title: "賃金の推移と物価との比較（毎月勤労統計×消費者物価指数）",
  description:
    "名目賃金・実質賃金・所定内給与の推移と、消費者物価指数との比較。物価の上昇に賃金が追いついているかを、厚生労働省と総務省の公表値で見られます。",
};

// データベースから読むので、ビルド時には作らず、アクセス時に作る（結果は1時間キャッシュ）
export const dynamic = "force-dynamic";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const date = (iso: string) => new Date(iso).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" });

const CARD_IDS = ["all", "general", "part"].flatMap((w) => [`wage.total.${w}.yoy`, `wage.total.${w}.real_yoy`, `wage.scheduled.${w}.yoy`]);

const FILE_LABELS: Record<string, string> = {
  "wage.total.all": "賃金指数 現金給与総額（就業形態計）",
  "wage.total.general": "賃金指数 現金給与総額（一般労働者）",
  "wage.total.part": "賃金指数 現金給与総額（パートタイム労働者）",
  "wage.scheduled.all": "賃金指数 所定内給与（就業形態計）",
  "wage.scheduled.general": "賃金指数 所定内給与（一般労働者）",
  "wage.scheduled.part": "賃金指数 所定内給与（パートタイム労働者）",
  "wage.real.all": "実質賃金指数 現金給与総額（就業形態計）",
  amounts: "給与額（実数・指数累積データ）",
  "cpi.monthly.index": "消費者物価指数 月次",
  "cpi.monthly.yoy": "消費者物価指数 前年同月比",
  "cpi.annual.index": "消費者物価指数 年平均",
  "cpi.annual.yoy": "消費者物価指数 前年比（年）",
};

export default async function WagePricePage() {
  const [series, metas, files, states] = await Promise.all([
    getCompareSeries(),
    getLatestMeta(CARD_IDS),
    getSourceFiles(),
    getImportStates([LONG_IMPORT_KEY, CHINGIN_IMPORT_KEY]),
  ]);

  if (!latestMonthly(series, "wage.total.all.yoy")) {
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        データを準備中です。しばらくしてからもう一度ご覧ください。
      </p>
    );
  }

  // 最新値カードの出典：毎月の公表資料（速報・確報）か、e-Stat の長期時系列表か
  const wageFile = files.find((file) => file.key === "wage.total.all");
  const latestMeta: CardMeta = {};
  for (const meta of metas) {
    const fromEstat = meta.sourceUrl.includes("e-stat.go.jp");
    latestMeta[meta.indicator] = fromEstat
      ? { source: "e-Stat 長期時系列表", date: `更新日 ${wageFile?.updatedOn ?? "—"}（取得 ${date(meta.fetchedAt)}）` }
      : {
          source: `厚生労働省 公表資料（${meta.status === "preliminary" ? "速報" : "確報"}）`,
          date: `取得日 ${date(meta.fetchedAt)}`,
        };
  }

  const longState = states.find((state) => state.source === LONG_IMPORT_KEY);
  const monthlyState = states.find((state) => state.source === CHINGIN_IMPORT_KEY);
  const failed = [longState, monthlyState].filter((state) => state?.status === "failed");
  const lastFetched = files.reduce<string | null>((latest, file) => (!latest || file.fetchedAt > latest ? file.fetchedAt : latest), null);

  const sourceNotes: string[][] = [
    ["出典（賃金）", "厚生労働省「毎月勤労統計調査」全国調査 長期時系列表・実数累積データ（e-Stat）、月次公表資料", MAIKIN_LIST_URL],
    ["出典（物価）", "総務省統計局「消費者物価指数」2025年基準 長期時系列データ（全国、e-Stat）", files.find((f) => f.key === "cpi.monthly.index")?.listingUrl ?? ""],
    ...files.map((file) => [`ファイル：${FILE_LABELS[file.key] ?? file.key}`, `${file.title}（調査年月 ${file.surveyPeriod ?? "—"}、更新日 ${file.updatedOn ?? "—"}）`, file.url]),
    ["取得日時", lastFetched ? dateTime(lastFetched) : "—"],
    ["欠測", "空欄（0ではありません）"],
  ];

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <p className="text-sm text-ink-3">
          <Link href="/chingin" className="underline">
            賃金・労働時間
          </Link>{" "}
          ＞ 賃金の推移と物価との比較
        </p>
        <h1 className="text-2xl font-bold sm:text-3xl">賃金の推移と物価との比較</h1>
        <p className="text-sm text-ink-2">
          物価の上がり方に対して、賃金がどれだけ増えているか（購買力が上がったか下がったか）を、厚生労働省「毎月勤労統計調査」と総務省「消費者物価指数」の公表値で比べます。
          対象は全国・調査産業計・事業所規模5人以上です。
        </p>
        {failed.length > 0 && (
          <p role="status" className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
            最新のデータの取得に失敗しました（{failed.map((state) => dateTime(state!.ranAt)).join("、")}）。保存済みのデータを表示しています
            {lastFetched && `（最終取得：${dateTime(lastFetched)}）`}。
          </p>
        )}
      </section>

      <WageCompare series={series} latestMeta={latestMeta} sourceNotes={sourceNotes} />

      <section id="notes" className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 className="text-lg font-bold">比べ方と注意</h2>
        <ul className="list-disc space-y-2 pl-5 text-ink-2">
          <li>
            <strong className="text-ink">前年比はすべて公表値</strong>
            です。月次は前年同月比、年次は前年比で、指数から計算し直していません。年次の値は公式の年平均（年の前年比）で、このサイトで集計し直したものはありません。
          </li>
          <li>
            <strong className="text-ink">実質賃金は厚生労働省の公表値</strong>
            です。名目の賃金指数を、消費者物価指数の「持家の帰属家賃を除く総合」（2020年基準）で割って作られています。このサイトの「物価と賃金の比較」の消費者物価指数は
            2025年基準の長期時系列で、「全国」ページの総合指数とも物価の範囲が違います（全国ページの主な数字は「総合」）。基準年の違いで前年比が少しずれる月があります
            （例：2026年10月分は、毎月勤労統計の資料では持家の帰属家賃を除く総合が2.8%上昇、2025年基準では2.7%上昇）。このページでは独自の実質賃金は計算していません。
          </li>
          <li>
            <strong className="text-ink">基準年のそろえ方</strong>
            ：賃金指数は2020年平均＝100、消費者物価指数は2025年平均＝100です。基準が違う指数はそのまま重ねず、両方に公式の年平均がある年（初期値は2020年）を選び、
            その年の平均が100になるように割り直しています。
          </li>
          <li>
            <strong className="text-ink">2024年1月の断層</strong>
            ：2024年1月分確報で、労働者数の推計を新しい経済センサスに合わせて更新（ベンチマーク更新）しました。賃金指数は過去にさかのぼって直されていないため、
            2023年12月と2024年1月の間に段差があります。公表の前年比はこの影響を取り除いて計算されているので、指数から計算した伸び率とは一致しません（グラフの点線）。
            このほか、毎年1月に調査対象の一部を入れ替えるため、小さな段差が出ます（2026年1月は現金給与総額で-0.5%）。
          </li>
          <li>
            <strong className="text-ink">賞与の影響</strong>
            ：現金給与総額は賞与を含むため、6・7・12月に大きく増えます。月々の流れを見るときは所定内給与か年次が向いています。
          </li>
          <li>
            <strong className="text-ink">平均賃金は個人の昇給率とは違います</strong>
            ：働く人の構成（パートタイム労働者の割合、年齢、産業など）が変わると、一人ひとりの給与が変わらなくても平均は動きます。一般労働者とパートタイム労働者を分けて見ると、構成の影響を一部除けます。
          </li>
          <li>
            <strong className="text-ink">取得できる範囲</strong>
            ：就業形態計は1990年から、一般労働者・パートタイム労働者は1993年から（前年比は1年後から）。実質賃金指数は就業形態計だけが公表されており、
            一般労働者・パートタイム労働者の実質は前年同月比（2021年以降の公表資料の分）だけを表示します。
          </li>
          <li>
            速報値は確報で直ることがあり、直ったときは自動で置き換えます（前の値は改定履歴として保存）。値がない月は空けて表示し、0として扱いません。
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-2xl border border-line bg-card p-4 text-xs text-ink-3 sm:p-6">
        <h2 className="text-sm font-bold text-ink-2">出典とデータの更新</h2>
        <p>
          厚生労働省「
          <a href={MAIKIN_LIST_URL} className="underline" target="_blank" rel="noreferrer">
            毎月勤労統計調査
          </a>
          」（全国調査）、総務省統計局「消費者物価指数」。長期の値は e-Stat の公表ファイル、最新月は厚生労働省の毎月の公表資料から、毎日自動で確認して取り込みます。
        </p>
        <ul className="space-y-0.5">
          {files.map((file) => (
            <li key={file.key}>
              {FILE_LABELS[file.key] ?? file.key}：
              <a href={file.listingUrl} className="underline" target="_blank" rel="noreferrer">
                {file.title}
              </a>
              （調査年月 {file.surveyPeriod ?? "—"}、e-Stat 更新日 {file.updatedOn ?? "—"}）
            </li>
          ))}
        </ul>
        <p>
          {lastFetched && <>長期時系列の最終取得：{dateTime(lastFetched)}。</>}
          {longState && <>最終確認：{dateTime(longState.ranAt)}（{longState.status === "failed" ? "失敗" : longState.status === "unchanged" ? "更新なし" : "取り込み"}）。</>}
        </p>
      </section>

      <FeedbackLink from="/chingin/bukka" subject="賃金の推移と物価との比較" />
    </div>
  );
}

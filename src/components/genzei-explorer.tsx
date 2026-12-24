"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { BrandChange, ItemSpec, RetailArea, RetailPoint } from "@/lib/retail/parse";
import {
  analyze,
  type ConditionBreak,
  formatYm,
  parseDate,
  type TaxSettings,
} from "@/lib/retail/reflection";
import { FOOD_CUT } from "@/lib/retail/policy";
import { type IndexPoint, overall, type OverallItemInput } from "@/lib/retail/overall";
import { GenzeiChart } from "./genzei-chart";
import { GenzeiOverall } from "./genzei-overall";
import { GenzeiRegional, type RegionalView } from "./genzei-regional";
import type { RegionalSpan } from "@/lib/retail/regional";
import { DataTable } from "./trend-charts";

export type GenzeiQuery = {
  item?: string;
  area?: string;
  /** "0" なら対象外として計算 */
  t?: string;
  /** 基準期間 YYYYMM */
  bf?: string;
  bt?: string;
  /** 比較月 YYYYMM（未設定なら実施後の最新月） */
  cm?: string;
  /** 表示期間 YYYYMM */
  from?: string;
  to?: string;
};

type ItemOption = { code: string; number: string; name: string; endedYm: number | null };

type Source = {
  statName: string;
  statisticsName: string;
  title: string;
  statsDataId: string;
  openDate: string;
  updatedDate: string;
  priceUnit: string | null;
  metaFetchedAt: string;
  seriesFetchedAt: string | null;
  overallFetchedAt: string | null;
  regionalFetchedAt: string | null;
  brandFetchedAt: string | null;
  itemListUrl: string | null;
  dbviewUrl: string;
  resultPageUrl: string;
  brandChangesUrl: string;
};


const ymParam = (value: string | undefined) => (value && /^\d{6}$/.test(value) ? Number(value) : null);

/** 日本時間の今日（YYYY-MM-DD） */
function todayJst(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const yen = (value: number | null | undefined) =>
  value == null ? "—" : `${value.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}円`;
const pct = (value: number | null | undefined, digits = 1) => (value == null ? null : `${value.toFixed(digits)}%`);


export function GenzeiExplorer({
  query,
  items,
  areas,
  itemCode,
  areaCode,
  points,
  breaks,
  brandHistory,
  spec,
  itemListAsOf,
  brandDocAvailable,
  source,
  overallItems,
  historyIndex,
  regionalViews,
  regionalError,
  regionalStale,
  overallError,
  overallStale,
  seriesError,
  seriesStale,
}: {
  query: GenzeiQuery;
  items: ItemOption[];
  areas: RetailArea[];
  itemCode: string;
  areaCode: string;
  points: RetailPoint[];
  breaks: ConditionBreak[];
  brandHistory: BrandChange[];
  spec: ItemSpec | null;
  itemListAsOf: number | null;
  brandDocAvailable: boolean;
  source: Source;
  overallItems: OverallItemInput[];
  historyIndex: IndexPoint[];
  regionalViews: Record<RegionalSpan, RegionalView>;
  regionalError: string | null;
  regionalStale: boolean;
  overallError: string | null;
  overallStale: boolean;
  seriesError: string | null;
  seriesStale: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [itemFilter, setItemFilter] = useState("");
  const date = FOOD_CUT.effectiveDate;
  const [targeted, setTargeted] = useState(query.t !== "0");
  const [baseFrom, setBaseFrom] = useState<number | null>(ymParam(query.bf));
  const [baseTo, setBaseTo] = useState<number | null>(ymParam(query.bt));
  const [compareYm, setCompareYm] = useState<number | null>(ymParam(query.cm));
  const months = useMemo(() => points.map((point) => point.ym), [points]);
  const [viewFrom, setViewFrom] = useState<number | null>(ymParam(query.from));
  const [viewTo, setViewTo] = useState<number | null>(ymParam(query.to));
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(todayJst()), []);

  const item = items.find((entry) => entry.code === itemCode);
  const area = areas.find((entry) => entry.code === areaCode);

  const settings: TaxSettings = {
    effectiveDate: date || null,
    beforeRate: FOOD_CUT.beforePercent / 100,
    afterRate: FOOD_CUT.afterPercent / 100,
    targeted,
    baseFrom: baseFrom != null && baseTo != null ? baseFrom : null,
    baseTo: baseFrom != null && baseTo != null ? baseTo : null,
    compareYm,
  };
  const result = useMemo(
    () => analyze(points, breaks, settings, today ?? todayJst()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points, breaks, targeted, baseFrom, baseTo, compareYm, today]
  );

  const overallResult = useMemo(
    () =>
      overall(
        overallItems,
        { effectiveDate: date, beforeRate: settings.beforeRate, afterRate: settings.afterRate, compareYm },
        today ?? todayJst()
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [overallItems, compareYm, today]
  );

  const params = (overrides: Record<string, string | null> = {}) => {
    const values: Record<string, string | null> = {
      item: itemCode,
      area: areaCode,
      t: targeted ? null : "0",
      bf: settings.baseFrom != null ? String(settings.baseFrom) : null,
      bt: settings.baseTo != null ? String(settings.baseTo) : null,
      cm: compareYm != null ? String(compareYm) : null,
      from: viewFrom != null ? String(viewFrom) : null,
      to: viewTo != null ? String(viewTo) : null,
      ...overrides,
    };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) if (value) search.set(key, value);
    return search.toString();
  };

  // 設定を URL に残す（共有・再読み込みしても同じ条件で見られる）
  useEffect(() => {
    window.history.replaceState(null, "", `?${params()}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targeted, baseFrom, baseTo, compareYm, viewFrom, viewTo, itemCode, areaCode]);

  const navigate = (overrides: Record<string, string | null>) => {
    startTransition(() => router.push(`/genzei?${params({ ...overrides, from: null, to: null })}`, { scroll: false }));
    setViewFrom(null);
    setViewTo(null);
  };

  const filteredItems = useMemo(() => {
    const word = itemFilter.trim();
    const list = word
      ? items.filter((entry) => entry.name.includes(word) || entry.number.includes(word) || entry.code === itemCode)
      : items;
    return [...list].sort((a, b) => Number(a.endedYm != null) - Number(b.endedYm != null) || a.code.localeCompare(b.code));
  }, [items, itemFilter, itemCode]);

  const valued = points.filter((point) => point.value != null);
  const firstYm = valued[0]?.ym ?? null;
  const lastYm = valued.at(-1)?.ym ?? null;
  const defaultViewFrom = lastYm ? Math.max(months[0] ?? lastYm, lastYm - 300) : null; // 直近3年
  const shownFrom = viewFrom ?? defaultViewFrom;
  const shownTo = viewTo ?? lastYm;
  const chartRows = result.chart.filter(
    (row) => (shownFrom == null || row.ym >= shownFrom) && (shownTo == null || row.ym <= shownTo)
  );
  const effective = parseDate(date || null);
  const afterMonths = result.chart.filter((row) => row.phase === "after" && row.actual != null).map((row) => row.ym);
  const simulation = result.mode === "simulation";

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h1 className="text-2xl font-bold sm:text-3xl">消費税の減税は、値段にどれだけ反映された？</h1>
        <p className="text-ink-2">
          総務省「小売物価統計調査」の都市別・品目別の税込価格で、減税の前後を比べます。
          税率の下がった分がそのまま値札に表れた場合の価格（全額反映した場合の価格）と、実際の価格を並べて見られます。
        </p>
        <div className="rounded-xl border border-line bg-surface-2 p-4 text-sm leading-relaxed">
          <p className="font-semibold">このデータについて</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-2">
            <li>
              毎月の<strong>都市・品目ごとの調査価格</strong>（税込）です。個別の店舗や個別の商品のレジ（POS）データではありません。
            </li>
            <li>
              反映率には、減税のほかに原材料費・季節・為替・人件費などの影響もまざります。減税の効果そのもの（因果効果）や、企業の利益を直接示すものではありません。
            </li>
            <li>成立済みの「飲食料品の消費税率の臨時的な引下げ」（2027年4月1日から 8% → 1%）の条件で計算します。実施日より前は、実施済みとして扱いません。</li>
          </ul>
        </div>
      </section>

      <GenzeiRegional
        views={regionalViews}
        selectedArea={areaCode}
        onSelectArea={(area) => navigate({ area })}
        selectedName={(() => {
          const tile = regionalViews["1y"].cities.find((city) => city.area === areaCode);
          const name = areas.find((entry) => entry.code === areaCode)?.name ?? areaCode;
          return tile ? `${tile.pref}（${name}）` : name;
        })()}
        history={historyIndex}
        pending={pending}
        error={regionalError}
        stale={regionalStale}
      />

      <section aria-labelledby="genzei-select" className="space-y-4 rounded-2xl border border-line bg-card p-4 sm:p-6">
        <h2 id="genzei-select" className="text-lg font-bold">
          都市と品目を選ぶ
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-semibold">都市</span>
            <select
              className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-base"
              value={areaCode}
              onChange={(event) => navigate({ area: event.target.value })}
            >
              {areas.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
          <div className="text-sm">
            <label className="block">
              <span className="font-semibold">品目</span>
              <input
                type="search"
                inputMode="search"
                placeholder="品目名で絞り込む（例: 牛乳、パン）"
                value={itemFilter}
                onChange={(event) => setItemFilter(event.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-base"
              />
            </label>
            <select
              aria-label="品目"
              className="mt-2 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-base"
              value={itemCode}
              onChange={(event) => navigate({ item: event.target.value })}
            >
              {filteredItems.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.number} {entry.name}
                  {entry.endedYm ? `（${formatYm(entry.endedYm)}調査終了）` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
        {spec && (
          <p className="text-sm text-ink-2">
            現在の基本銘柄{itemListAsOf ? `（${formatYm(itemListAsOf)}調査）` : ""}: {spec.brand.replace(/\s*\n+\s*/g, " ")}
            {spec.detail ? `（${spec.detail}）` : ""}／単位: {spec.unit}
            {spec.surveyMonths ? `／調査月: ${spec.surveyMonths}` : ""}
          </p>
        )}
        {pending && <p className="text-sm text-ink-2">読み込み中です…（初めての組み合わせは e-Stat から取得します）</p>}
      </section>

      <section aria-labelledby="genzei-settings" className="space-y-4 rounded-2xl border border-line bg-card p-4 sm:p-6">
        <h2 id="genzei-settings" className="text-lg font-bold">
          比べる条件
        </h2>
        <div className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
          <p className="font-semibold">
            {FOOD_CUT.label}：{FOOD_CUT.effectiveDate.replace(/-/g, "/")}から 税率 {FOOD_CUT.beforePercent}% → {FOOD_CUT.afterPercent}%
          </p>
          <p className="mt-1 text-ink-2">
            {FOOD_CUT.note}。対象は酒類・外食を除く飲食料品で、外食・酒類・日用品などは 10% のままです。{" "}
            <a className="text-accent underline" href={FOOD_CUT.sourceUrl} target="_blank" rel="noreferrer">
              国税庁の説明
            </a>
          </p>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={targeted}
            onChange={(event) => setTargeted(event.target.checked)}
            className="mt-1 h-4 w-4"
          />
          <span>
            <span className="font-semibold">この品目を減税の対象として計算する</span>
            <span className="block text-xs text-ink-2">外すと税率が変わらない品目として扱い、反映率は「算出対象外」になります（比べるための参考）。</span>
          </span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="text-sm">
            <legend className="font-semibold">基準期間（この期間の平均を基準価格にします）</legend>
            <div className="mt-1 flex items-center gap-2">
              <MonthSelect label="基準期間の始め" months={months} value={baseFrom} onChange={setBaseFrom} emptyLabel="自動" />
              <span>〜</span>
              <MonthSelect label="基準期間の終わり" months={months} value={baseTo} onChange={setBaseTo} emptyLabel="自動" />
            </div>
            <span className="mt-1 block text-xs text-ink-2">
              「自動」は実施日の直前3か月（実施前で、その月の調査結果がまだないあいだは最新の3か月）。
              {result.basePeriod && `いまは ${formatYm(result.basePeriod.from)}〜${formatYm(result.basePeriod.to)}。`}
            </span>
          </fieldset>
          <label className="block text-sm">
            <span className="font-semibold">比較月（実施後のどの月と比べるか）</span>
            <MonthSelect
              label="比較月"
              months={afterMonths}
              value={compareYm}
              onChange={setCompareYm}
              emptyLabel="実施後の最新月"
            />
            <span className="mt-1 block text-xs text-ink-2">2027年4月分以降の調査結果が公表されると、その月から選べます。</span>
          </label>
          <fieldset className="text-sm">
            <legend className="font-semibold">グラフの表示期間</legend>
            <div className="mt-1 flex items-center gap-2">
              <MonthSelect label="表示の始め" months={months} value={viewFrom} onChange={setViewFrom} emptyLabel="直近3年" />
              <span>〜</span>
              <MonthSelect label="表示の終わり" months={months} value={viewTo} onChange={setViewTo} emptyLabel="最新" />
            </div>
          </fieldset>
        </div>
      </section>

      <GenzeiOverall
        areaName={area?.name ?? ""}
        result={overallResult}
        history={historyIndex}
        effectiveYm={parseDate(date)?.ym ?? null}
        onSelectItem={(code) => navigate({ item: code })}
        error={overallError}
        stale={overallStale}
      />

      {seriesError && (
        <p role="alert" className="rounded-xl border border-up bg-up-soft p-4 text-sm">
          {seriesStale
            ? `e-Stat から最新の値を取り直せなかったため、前に保存した値を表示しています（${seriesError}）。`
            : `価格を取得できませんでした（${seriesError}）。架空の数値は表示しません。時間をおいてもう一度お試しください。`}
        </p>
      )}

      {valued.length > 0 && (
        <section aria-labelledby="genzei-result" className="space-y-4">
          <h2 id="genzei-result" className="text-lg font-bold">
            {area?.name}・{item?.name}
            {simulation && <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 align-middle text-xs font-semibold text-ink-2">シミュレーション</span>}
          </h2>
          {simulation && (
            <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm text-ink-2">
              {result.simulationReason}。価格の推移と、全額反映した場合の想定価格だけを表示します（実績の反映率は表示しません）。
            </p>
          )}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Stat
              label="基準価格"
              value={yen(result.base?.value)}
              sub={
                result.base && result.basePeriod
                  ? `${formatYm(result.basePeriod.from)}〜${formatYm(result.basePeriod.to)}の平均（${result.base.months}か月${
                      result.base.missingMonths.length ? `、欠損${result.base.missingMonths.length}か月を除く` : ""
                    }）`
                  : "算出できません"
              }
            />
            <Stat
              label={simulation ? "最新の調査価格" : compareYm != null ? "比較月の価格" : "実施後の最新価格"}
              value={yen(result.latest?.value)}
              sub={result.latest ? formatYm(result.latest.ym) : "—"}
            />
            <Stat
              label="実際の下落率"
              value={simulation ? "—" : (pct(result.actualDrop) ?? "算出対象外")}
              sub={simulation ? "実施後に表示" : "基準価格からの値下がり"}
            />
            <Stat
              label="想定下落率"
              value={pct(result.expectedDrop) ?? "算出対象外"}
              sub={result.fullPrice != null ? `全額反映なら ${yen(result.fullPrice)}` : "—"}
            />
            <Stat
              label="反映率"
              value={simulation ? "—" : (pct(result.rate) ?? "算出対象外")}
              sub={simulation ? "実施前・実施後データなしのため表示しません" : "0〜100%に丸めずに表示"}
              strong
            />
          </dl>
          {result.issues.length > 0 && (
            <ul className="space-y-1 rounded-xl border border-line bg-card p-3 text-sm text-ink-2">
              {result.issues.map((issue) => (
                <li key={issue}>※ {issue}</li>
              ))}
            </ul>
          )}

          <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
            <h3 className="font-bold">実際の価格と、全額反映した場合の価格</h3>
            <p className="mt-1 text-sm text-ink-2">
              線が途切れている月は、調査銘柄の出回りがない・調査していないなどで価格がない月です。
              {effective && `縦の線が減税の実施日（${date}）です。`}
            </p>
            <GenzeiChart
              rows={chartRows}
              basePeriod={result.basePeriod}
              effectiveYm={effective?.ym ?? null}
              fullPrice={result.fullPrice}
              simulation={simulation}
              breaks={breaks}
            />
            <DataTable
              caption={`${area?.name} ${item?.name} の月別価格`}
              headers={["年月", "実際の価格", "全額反映した場合", "注記"]}
              rows={[...chartRows].reverse().map((row) => [
                formatYm(row.ym),
                yen(row.actual),
                row.full == null ? "—" : yen(row.full),
                row.note ?? (row.phase === "transition" ? "移行月（比較に使わない）" : ""),
              ])}
            />
          </div>
        </section>
      )}

      <section aria-labelledby="genzei-conditions" className="space-y-3 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 id="genzei-conditions" className="text-lg font-bold">
          比較条件・出典
        </h2>
        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[10rem_1fr]">
          <dt className="font-semibold">比較条件</dt>
          <dd className="text-ink-2">
            {area?.name}・{item?.number} {item?.name}／実施日 {date || "未設定"}／税率 {FOOD_CUT.beforePercent}% → {FOOD_CUT.afterPercent}%
            （計算では {Number.isFinite(settings.beforeRate) ? settings.beforeRate : "?"} → {Number.isFinite(settings.afterRate) ? settings.afterRate : "?"}）／
            {targeted ? "減税の対象として計算" : "減税の対象外として計算"}／基準期間{" "}
            {result.basePeriod ? `${formatYm(result.basePeriod.from)}〜${formatYm(result.basePeriod.to)}${result.basePeriod.auto ? "（自動）" : ""}` : "—"}
            {effective && effective.day > 1 && `／${formatYm(effective.ym)}は実施日が月の途中のため移行月として比較に使いません`}
          </dd>
          <dt className="font-semibold">計算式</dt>
          <dd className="text-ink-2">
            全額反映した場合の価格 ＝ 基準価格 ×（1＋減税後税率）÷（1＋減税前税率）
            <br />
            反映率 ＝（基準価格 − 実際の価格）÷（基準価格 − 全額反映した場合の価格）× 100（分母が 0 のときは算出対象外）
          </dd>
          <dt className="font-semibold">出典</dt>
          <dd className="text-ink-2">
            {source.statName}（{source.statisticsName}）「{source.title}」（e-Stat 統計表ID {source.statsDataId}、公開日{" "}
            {source.openDate}、更新日 {source.updatedDate}）{" "}
            <a className="text-accent underline" href={source.dbviewUrl} target="_blank" rel="noreferrer">
              e-Stat で見る
            </a>
            。価格は消費税込みの調査価格（単位: {source.priceUnit ?? "—"}）。このページは e-Stat API 3.0 で取得しています。
          </dd>
          <dt className="font-semibold">対象年月</dt>
          <dd className="text-ink-2">{firstYm && lastYm ? `${formatYm(firstYm)}〜${formatYm(lastYm)}（価格のある月）` : "—"}</dd>
          <dt className="font-semibold">取得日時</dt>
          <dd className="text-ink-2">
            価格 {formatDateTime(source.seriesFetchedAt)}／飲食料品全体 {formatDateTime(source.overallFetchedAt)}／地図 {formatDateTime(source.regionalFetchedAt)}／統計表の情報 {formatDateTime(source.metaFetchedAt)}
            {source.brandFetchedAt && `／基本銘柄の資料 ${formatDateTime(source.brandFetchedAt)}`}（日本時間）
          </dd>
          <dt className="font-semibold">基本銘柄</dt>
          <dd className="text-ink-2">
            総務省統計局「
            <a className="text-accent underline" href={source.brandChangesUrl} target="_blank" rel="noreferrer">
              これまでの調査品目及び基本銘柄の新旧対照表
            </a>
            」
            {source.itemListUrl && (
              <>
                ・「
                <a className="text-accent underline" href={source.itemListUrl} target="_blank" rel="noreferrer">
                  調査品目及び基本銘柄
                </a>
                」
              </>
            )}
            で、銘柄（容量・規格）が改正された月を確かめ、改正の前後はそのまま比べません。
            {!brandDocAvailable && "（新旧対照表をまだ取り込めていないため、銘柄改正による区切りは確認できていません）"}
          </dd>
        </dl>
        {brandHistory.length > 0 && (
          <details>
            <summary className="cursor-pointer text-ink-2 hover:text-ink">この品目の基本銘柄の改正（{brandHistory.length}件）</summary>
            <ul className="mt-2 space-y-2">
              {brandHistory.map((change) => (
                <li key={`${change.ym}-${change.newBrand}`} className="rounded-lg bg-surface-2 p-2">
                  <span className="font-semibold">{formatYm(change.ym)}</span>
                  {change.nameOnly ? "（品目名の変更のみ。比較の区切りにはしません）" : ""}
                  <br />旧: {change.oldBrand.replace(/\s*\n+\s*/g, " ")}
                  <br />新: {change.newBrand.replace(/\s*\n+\s*/g, " ")}
                  {change.unit && `（単位 ${change.unit}）`}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="genzei-notes" className="space-y-2 rounded-2xl border border-line bg-card p-4 text-sm leading-relaxed sm:p-6">
        <h2 id="genzei-notes" className="text-lg font-bold">
          読み方の注意
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-ink-2">
          <li>
            このデータは、調査員が毎月決まった店舗で決まった銘柄（基本銘柄）の価格を調べた<strong>都市・品目ごとの平均的な価格</strong>です。個別の店舗・個別の商品のPOSデータではありません。
          </li>
          <li>
            反映率は「基準期間の平均価格」と「実施後の最新月の価格」を単純に比べたものです。原材料費・季節（旬）・為替・人件費・特売の有無などの影響も含まれるため、減税の因果効果や企業の利益（値下げしなかった分がだれの手元に残ったか）を直接示すものではありません。
          </li>
          <li>反映率が 100% を超える（減税分より大きく値下がり）ことも、マイナス（値上がり）になることもあります。丸めずにそのまま表示しています。</li>
          <li>銘柄の改正や表章単位の変更をはさむ期間は、容量・規格が違うため比べません（算出対象外と表示します）。</li>
          <li>実施日が月の途中の場合、その月の調査価格には実施前と実施後が混ざりうるため「移行月」として比較に使いません。</li>
          <li>実施日の前は、価格の推移と「全額反映した場合の想定価格」のシミュレーションだけを表示し、実績の反映率は表示しません。</li>
        </ul>
      </section>
    </div>
  );
}

function MonthSelect({
  label,
  months,
  value,
  onChange,
  emptyLabel,
}: {
  label: string;
  months: number[];
  value: number | null;
  onChange: (value: number | null) => void;
  emptyLabel: string;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
      className="w-full min-w-0 rounded-lg border border-line bg-surface-2 px-2 py-2 text-base"
    >
      <option value="">{emptyLabel}</option>
      {[...months].reverse().map((ym) => (
        <option key={ym} value={ym}>
          {formatYm(ym)}
        </option>
      ))}
    </select>
  );
}

function Stat({ label, value, sub, strong }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className={`rounded-xl border border-line bg-card p-3 ${strong ? "col-span-2 sm:col-span-1" : ""}`}>
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className={`tabular mt-1 font-bold ${strong ? "text-2xl" : "text-xl"}`}>{value}</dd>
      <dd className="mt-1 text-xs text-ink-2">{sub}</dd>
    </div>
  );
}

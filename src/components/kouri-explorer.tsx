"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatMonthShort } from "@/lib/cpi/areas";
import type { ItemSpec, RetailArea, RetailPoint } from "@/lib/retail/parse";
import { type ConditionBreak, formatYm } from "@/lib/retail/reflection";
import { chartRows, KOURI_RANGES, type KouriRange, type RankRow, rangeStart, yearOverYear } from "@/lib/retail/view";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle, TooltipBox } from "./chart-parts";
import { DataTable } from "./trend-charts";

export type KouriQuery = { item?: string; areas?: string; range?: string };

type ItemOption = { code: string; number: string; name: string; endedYm: number | null };

type Source = {
  statName: string;
  statisticsName: string;
  title: string;
  statsDataId: string;
  openDate: string;
  updatedDate: string;
  metaFetchedAt: string;
  seriesFetchedAt: string | null;
  dbviewUrl: string;
  brandChangesUrl: string;
  itemListUrl: string | null;
};

/** 都市の色（選んだ順。並べ替えても色は都市についたまま） */
const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s7)"];
const MAX_AREAS = 5;

const yen = (value: number | null | undefined) =>
  value == null ? "—" : `${value.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}円`;
const signedPct = (value: number | null | undefined) =>
  value == null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
const tone = (value: number | null | undefined) =>
  value == null || value === 0 ? "" : value > 0 ? "text-up" : "text-down";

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

export function KouriExplorer({
  query,
  items,
  areas,
  itemCode,
  selectedAreas,
  selectedSeries,
  latestYm,
  ranking,
  median,
  breaks,
  brandChanges,
  spec,
  source,
  error,
  stale,
}: {
  query: KouriQuery;
  items: ItemOption[];
  areas: RetailArea[];
  itemCode: string;
  selectedAreas: string[];
  selectedSeries: { code: string; points: RetailPoint[] }[];
  latestYm: number | null;
  ranking: RankRow[];
  median: number | null;
  breaks: ConditionBreak[];
  brandChanges: { ym: number; oldBrand: string; newBrand: string }[];
  spec: ItemSpec | null;
  source: Source;
  error: string | null;
  stale: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [itemFilter, setItemFilter] = useState("");
  const [range, setRange] = useState<KouriRange>(
    KOURI_RANGES.some((entry) => entry.id === query.range) ? (query.range as KouriRange) : "3y"
  );
  const [showAllRanking, setShowAllRanking] = useState(false);

  const item = items.find((entry) => entry.code === itemCode);
  const areaName = (code: string) => areas.find((area) => area.code === code)?.name ?? code;
  const colorOf = (code: string) => COLORS[selectedAreas.indexOf(code) % COLORS.length];

  const go = (next: { item?: string; areas?: string[]; range?: KouriRange }) => {
    const search = new URLSearchParams({
      item: next.item ?? itemCode,
      areas: (next.areas ?? selectedAreas).join(","),
      range: next.range ?? range,
    });
    startTransition(() => router.push(`/kouri?${search}`, { scroll: false }));
  };
  const changeRange = (next: KouriRange) => {
    setRange(next);
    const search = new URLSearchParams({ item: itemCode, areas: selectedAreas.join(","), range: next });
    window.history.replaceState(null, "", `?${search}`);
  };
  const addArea = (code: string) => {
    if (!code || selectedAreas.includes(code) || selectedAreas.length >= MAX_AREAS) return;
    go({ areas: [...selectedAreas, code] });
  };
  const removeArea = (code: string) => go({ areas: selectedAreas.filter((entry) => entry !== code) });

  const filteredItems = useMemo(() => {
    const word = itemFilter.trim();
    const list = word
      ? items.filter((entry) => entry.name.includes(word) || entry.number.includes(word) || entry.code === itemCode)
      : items;
    return [...list].sort((a, b) => Number(a.endedYm != null) - Number(b.endedYm != null) || a.code.localeCompare(b.code));
  }, [items, itemFilter, itemCode]);

  const rows = latestYm ? chartRows(selectedSeries, rangeStart(latestYm, range), latestYm) : [];
  const first = rows[0]?.ym;
  const visibleBreaks = breaks.filter((entry) => first != null && entry.ym >= first && rows.some((row) => row.ym === entry.ym));
  const highest = ranking[0];
  const lowest = ranking[ranking.length - 1];
  const maxValue = highest?.value ?? 0;
  const shownRanking = showAllRanking ? ranking : ranking.slice(0, 10);
  const rankOf = (code: string) => ranking.findIndex((row) => row.code === code) + 1;

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h1 className="text-2xl font-bold sm:text-3xl">品目別の小売価格（都市別）</h1>
        <p className="text-ink-2">
          総務省「小売物価統計調査」の、県庁所在市と人口15万人以上の市（{areas.length}都市）の品目別の税込価格です。
          品目を選ぶと、都市ごとの価格の推移と、最新月の都市別の順位を見られます。
        </p>
        <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm text-ink-2">
          調査員が毎月、決まった店で決まった銘柄（基本銘柄）の価格を調べた<strong>都市ごとの平均的な価格</strong>です。個別の店舗・商品のPOSデータではありません。
          銘柄（容量・規格）が改正された月の前後は、そのまま比べられません。
        </p>
      </section>

      <section aria-labelledby="kouri-select" className="space-y-4 rounded-2xl border border-line bg-card p-4 sm:p-6">
        <h2 id="kouri-select" className="text-lg font-bold">
          品目と都市を選ぶ
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="text-sm">
            <label className="block">
              <span className="font-semibold">品目</span>
              <input
                type="search"
                placeholder="品目名で絞り込む（例: 卵、牛乳、ガソリン）"
                value={itemFilter}
                onChange={(event) => setItemFilter(event.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-base"
              />
            </label>
            <select
              aria-label="品目"
              className="mt-2 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-base"
              value={itemCode}
              onChange={(event) => go({ item: event.target.value })}
            >
              {filteredItems.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.number} {entry.name}
                  {entry.endedYm ? `（${formatYm(entry.endedYm)}調査終了）` : ""}
                </option>
              ))}
            </select>
            {spec && (
              <p className="mt-2 text-xs text-ink-2">
                基本銘柄: {spec.brand.replace(/\s*\n+\s*/g, " ")}
                {spec.detail ? `（${spec.detail}）` : ""}／単位: {spec.unit}
                {spec.surveyMonths ? `／調査月: ${spec.surveyMonths}` : ""}
              </p>
            )}
          </div>
          <div className="text-sm">
            <span className="font-semibold">くらべる都市（{MAX_AREAS}つまで）</span>
            <ul className="mt-1 flex flex-wrap gap-2">
              {selectedAreas.map((code) => (
                <li key={code}>
                  <button
                    type="button"
                    onClick={() => removeArea(code)}
                    aria-label={`${areaName(code)}を外す`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5"
                  >
                    <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf(code) }} />
                    {areaName(code)}
                    <span aria-hidden className="text-ink-2">×</span>
                  </button>
                </li>
              ))}
            </ul>
            {selectedAreas.length < MAX_AREAS && (
              <select
                aria-label="都市を加える"
                className="mt-2 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-base"
                value=""
                onChange={(event) => addArea(event.target.value)}
              >
                <option value="">＋ 都市を加える</option>
                {areas
                  .filter((area) => !selectedAreas.includes(area.code))
                  .map((area) => (
                    <option key={area.code} value={area.code}>
                      {area.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>
        {pending && <p className="text-sm text-ink-2">読み込み中です…（初めての品目は e-Stat から全都市分を取得します）</p>}
      </section>

      {error && (
        <p role="alert" className="rounded-xl border border-up bg-up-soft p-4 text-sm">
          {stale
            ? `e-Stat から最新の値を取り直せなかったため、前に保存した値を表示しています（${error}）。`
            : `価格を取得できませんでした（${error}）。架空の数値は表示しません。時間をおいてもう一度お試しください。`}
        </p>
      )}

      {latestYm && (
        <>
          <section aria-labelledby="kouri-summary" className="space-y-3">
            <h2 id="kouri-summary" className="text-lg font-bold">
              {item?.name}（{formatYm(latestYm)}）
            </h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="調べた都市の中央値" value={yen(median)} sub={`${ranking.length}都市`} />
              <Stat label="いちばん高い都市" value={yen(highest?.value)} sub={highest?.name ?? "—"} />
              <Stat label="いちばん安い都市" value={yen(lowest?.value)} sub={lowest?.name ?? "—"} />
              <Stat
                label="高い都市と安い都市の差"
                value={highest && lowest ? yen(highest.value - lowest.value) : "—"}
                sub={highest && lowest && lowest.value > 0 ? `安い都市の${(highest.value / lowest.value).toFixed(2)}倍` : "—"}
              />
            </dl>
          </section>

          <section aria-labelledby="kouri-trend" className="rounded-2xl border border-line bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="kouri-trend" className="text-lg font-bold">
                価格の推移
              </h2>
              <RangeToggle<KouriRange> value={range} onChange={changeRange} options={KOURI_RANGES} />
            </div>
            <p className="mt-1 text-sm text-ink-2">
              税込価格（円）。線が途切れている月は、銘柄の出回りがない・調査していないなどで価格がない月です。
              {visibleBreaks.length > 0 && "点線の縦線は、銘柄や単位が変わった月です（前後はそのまま比べられません）。"}
            </p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {selectedSeries.map(({ code, points }) => {
                const latest = points.find((point) => point.ym === latestYm)?.value;
                return <LegendChip key={code} color={colorOf(code)} label={areaName(code)} value={latest != null ? yen(latest) : undefined} />;
              })}
            </div>
            {selectedSeries.length === 0 ? (
              <p className="mt-4 text-sm text-ink-2">都市を選ぶと、推移のグラフが出ます。</p>
            ) : (
              <ChartFrame className="mt-2 h-72 w-full sm:h-80">
                {({ width, height }) => (
                  <LineChart width={width} height={height} data={rows} margin={{ top: 12, right: 12, bottom: 4, left: 4 }}>
                    <CartesianGrid stroke="var(--grid)" vertical={false} />
                    <XAxis
                      dataKey="ym"
                      tickFormatter={formatMonthShort}
                      tickLine={false}
                      axisLine={{ stroke: "var(--axis)" }}
                      minTickGap={24}
                      interval="preserveStartEnd"
                      tick={{ fontSize: 12 }}
                    />
                    <YAxis
                      width={56}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 12 }}
                      domain={["auto", "auto"]}
                      tickFormatter={(value: number) => value.toLocaleString("ja-JP")}
                    />
                    {visibleBreaks.map((entry) => (
                      <ReferenceLine key={entry.ym} x={entry.ym} stroke="var(--axis)" strokeDasharray="2 3" />
                    ))}
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload as Record<string, number | null> & { ym: number };
                        return (
                          <TooltipBox
                            ym={row.ym}
                            rows={selectedSeries.map(({ code }) => ({
                              color: colorOf(code),
                              label: areaName(code),
                              value: row[code] == null ? "値なし" : yen(row[code]),
                            }))}
                          />
                        );
                      }}
                    />
                    {selectedSeries.map(({ code }) => (
                      <Line
                        key={code}
                        type="linear"
                        dataKey={code}
                        stroke={colorOf(code)}
                        strokeWidth={2}
                        dot={rows.length <= 24 ? { r: 3 } : false}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                )}
              </ChartFrame>
            )}
            <DataTable
              caption={`${item?.name} の都市別価格`}
              headers={["年月", ...selectedSeries.map(({ code }) => areaName(code))]}
              rows={[...rows].reverse().map((row) => [formatYm(row.ym), ...selectedSeries.map(({ code }) => yen(row[code]))])}
            />
            {selectedSeries.length > 0 && (
              <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {selectedSeries.map(({ code, points }) => (
                  <li key={code} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf(code) }} />
                      {areaName(code)}
                      {rankOf(code) > 0 && <span className="text-xs text-ink-2">（{ranking.length}都市中 {rankOf(code)}位）</span>}
                    </span>
                    <span className="tabular">
                      前年同月比 <span className={`font-semibold ${tone(yearOverYear(points, latestYm, breaks))}`}>{signedPct(yearOverYear(points, latestYm, breaks))}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-sm">
              <Link
                className="text-accent underline"
                href={`/genzei?item=${itemCode}${selectedAreas[0] ? `&area=${selectedAreas[0]}` : ""}`}
              >
                この品目で、消費税の減税がどれだけ反映されたかを見る →
              </Link>
            </p>
          </section>

          <section aria-labelledby="kouri-ranking" className="rounded-2xl border border-line bg-card p-4 sm:p-6">
            <h2 id="kouri-ranking" className="text-lg font-bold">
              都市別の価格（{formatYm(latestYm)}、高い順）
            </h2>
            <p className="mt-1 text-sm text-ink-2">前年同月比は、1年前と銘柄・単位が同じ場合だけ表示します。都市名を押すと、推移のグラフに加えます。</p>
            <ol className="mt-3 space-y-1 text-sm">
              {shownRanking.map((row, index) => {
                const chosen = selectedAreas.includes(row.code);
                return (
                  <li key={row.code} className="grid grid-cols-[2rem_7rem_1fr_auto] items-center gap-2 sm:grid-cols-[2rem_9rem_1fr_6rem_5rem]">
                    <span className="tabular text-right text-ink-2">{index + 1}</span>
                    <button
                      type="button"
                      onClick={() => addArea(row.code)}
                      disabled={chosen || selectedAreas.length >= MAX_AREAS}
                      className={`truncate text-left ${chosen ? "font-bold" : "hover:underline"}`}
                    >
                      {row.name}
                    </button>
                    <span className="h-3 rounded-sm bg-surface-2">
                      <span
                        className="block h-3 rounded-sm"
                        style={{ width: `${maxValue ? (row.value / maxValue) * 100 : 0}%`, background: chosen ? colorOf(row.code) : "var(--axis)" }}
                      />
                    </span>
                    <span className="tabular text-right font-semibold">{yen(row.value)}</span>
                    <span className={`tabular hidden text-right sm:block ${tone(row.yoy)}`}>{signedPct(row.yoy)}</span>
                  </li>
                );
              })}
            </ol>
            {ranking.length > 10 && (
              <button type="button" onClick={() => setShowAllRanking(!showAllRanking)} className="mt-3 text-sm text-accent underline">
                {showAllRanking ? "上位10都市だけにする" : `すべての都市（${ranking.length}）を見る`}
              </button>
            )}
          </section>
        </>
      )}

      <section aria-labelledby="kouri-source" className="space-y-2 rounded-2xl border border-line bg-card p-4 text-sm sm:p-6">
        <h2 id="kouri-source" className="text-lg font-bold">
          出典・注意
        </h2>
        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[10rem_1fr]">
          <dt className="font-semibold">出典</dt>
          <dd className="text-ink-2">
            {source.statName}（{source.statisticsName}）「{source.title}」（e-Stat 統計表ID {source.statsDataId}、公開日 {source.openDate}、更新日{" "}
            {source.updatedDate}）{" "}
            <a className="text-accent underline" href={source.dbviewUrl} target="_blank" rel="noreferrer">
              e-Stat で見る
            </a>
            。e-Stat API 3.0 で取得。価格は消費税込みの調査価格です。
          </dd>
          <dt className="font-semibold">取得日時</dt>
          <dd className="text-ink-2">
            価格 {formatDateTime(source.seriesFetchedAt)}／統計表の情報 {formatDateTime(source.metaFetchedAt)}（日本時間）
          </dd>
          <dt className="font-semibold">基本銘柄</dt>
          <dd className="text-ink-2">
            総務省統計局「
            <a className="text-accent underline" href={source.brandChangesUrl} target="_blank" rel="noreferrer">
              これまでの調査品目及び基本銘柄の新旧対照表
            </a>
            」{source.itemListUrl && (
              <>
                ・「
                <a className="text-accent underline" href={source.itemListUrl} target="_blank" rel="noreferrer">
                  調査品目及び基本銘柄
                </a>
                」
              </>
            )}
            。この品目の銘柄の改正: {brandChanges.length ? brandChanges.map((change) => formatYm(change.ym)).join("、") : "なし（2001年以降）"}
          </dd>
        </dl>
        <ul className="list-disc space-y-1 pl-5 text-ink-2">
          <li>都市ごとの価格は、調べる店や銘柄の出回りの違いもあるため、差のすべてが「その都市の物価の高さ」を表すわけではありません。</li>
          <li>中央値・最高・最安は、その月に価格のある都市だけで計算しています（全国平均ではありません）。</li>
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-line bg-card p-3">
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className="tabular mt-1 text-xl font-bold">{value}</dd>
      <dd className="mt-1 text-xs text-ink-2">{sub}</dd>
    </div>
  );
}

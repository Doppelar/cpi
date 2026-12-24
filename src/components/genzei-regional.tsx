"use client";

import { useEffect, useRef, useState } from "react";
import { REGIONAL_SPANS, type RegionalSpan } from "@/lib/retail/regional";
import { formatYm } from "@/lib/retail/reflection";
import { RangeToggle } from "./chart-parts";
import type { IndexPoint } from "@/lib/retail/overall";
import { RegionalTrend } from "./regional-trend";

export type RegionalCity = { area: string; pref: string; city: string; col: number; row: number; change: number | null; items: number };
export type RegionalView = {
  fromYm: number;
  toYm: number;
  national: { change: number; cities: number } | null;
  cities: RegionalCity[];
};

const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;

/** 変化率 → タイルの色（上がった＝赤、下がった＝青。濃さは期間内のいちばん大きい変化に対する割合） */
function tileStyle(change: number | null, max: number) {
  if (change == null) return { background: "var(--surface-2)", color: "var(--text-muted)" };
  const strength = Math.min(1, Math.abs(change) / max);
  const share = Math.round(12 + strength * 78);
  const hue = change >= 0 ? "var(--up)" : "var(--down)";
  return {
    background: `color-mix(in oklab, ${hue} ${share}%, var(--card))`,
    color: strength > 0.55 ? "#ffffff" : "var(--text-primary)",
  };
}

export function GenzeiRegional({
  views,
  selectedArea,
  onSelectArea,
  error,
  stale,
  selectedName,
  history,
  pending,
}: {
  views: Record<RegionalSpan, RegionalView>;
  selectedArea: string;
  onSelectArea: (area: string) => void;
  error: string | null;
  stale: boolean;
  selectedName: string;
  history: IndexPoint[];
  pending: boolean;
}) {
  const [span, setSpan] = useState<RegionalSpan>("1y");
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 画面が狭いと横にスクロールする。最初は地図のまん中（本州）を見せる
    const element = scroller.current;
    if (element) element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
  }, []);
  const view = views[span];
  const values = view.cities.map((city) => city.change).filter((value): value is number => value != null);
  const max = Math.max(1, ...values.map((value) => Math.abs(value)));
  const cols = Math.max(...view.cities.map((city) => city.col)) + 1;
  const rows = Math.max(...view.cities.map((city) => city.row)) + 1;
  const ranked = view.cities.filter((city) => city.change != null).sort((a, b) => b.change! - a.change!);
  const spanLabel = REGIONAL_SPANS.find((entry) => entry.id === span)!.label;

  return (
    <section aria-labelledby="genzei-regional" className="space-y-4 rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="genzei-regional" className="text-lg font-bold">
            全国の飲食料品の値動き
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            {formatYm(view.toYm)}の価格を、{spanLabel}前（{formatYm(view.fromYm)}）と比べた変化率です。
          </p>
        </div>
        <RangeToggle<RegionalSpan> value={span} onChange={setSpan} options={REGIONAL_SPANS} />
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-up bg-up-soft p-3 text-sm">
          {stale
            ? `e-Stat から最新の値を取り直せなかったため、前に保存した値を表示しています（${error}）。`
            : `地域別の価格を取得できませんでした（${error}）。架空の数値は表示しません。`}
        </p>
      )}

      <div className="rounded-xl border border-line bg-surface-2 p-4">
        <p className="text-sm text-ink-2">全国（47都道府県庁所在市の平均）</p>
        <p className="tabular mt-1 text-4xl font-bold">{view.national ? signed(view.national.change) : "—"}</p>
        <p className="mt-1 text-xs text-ink-2">
          {view.national
            ? `${spanLabel}前の同じ月と比べて。値を出せた${view.national.cities}市を同じ重みで平均（幾何平均）`
            : "比べられる都市がありません"}
        </p>
      </div>

      <p className="text-xs text-ink-2 sm:hidden">地図は横にスクロールできます。</p>
      <div ref={scroller} className="overflow-x-auto">
        <div
          className="mx-auto grid min-w-[540px] max-w-3xl gap-1"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, auto)` }}
        >
          {view.cities.map((city) => {
            const selected = city.area === selectedArea;
            return (
              <button
                key={city.area}
                type="button"
                onClick={() => onSelectArea(city.area)}
                title={`${city.city}: ${city.change == null ? "値なし" : signed(city.change)}（${city.items}品目）`}
                aria-label={`${city.pref}（${city.city}） ${city.change == null ? "値なし" : signed(city.change)}`}
                aria-pressed={selected}
                className={`flex aspect-square flex-col items-center justify-center rounded-md text-center leading-tight transition hover:ring-2 hover:ring-ink-2 focus-visible:outline-2 ${selected ? "ring-2 ring-ink" : ""}`}
                style={{ gridColumn: city.col + 1, gridRow: city.row + 1, ...tileStyle(city.change, max) }}
              >
                <span className="text-[10px] font-semibold sm:text-xs">{city.pref}</span>
                <span className="tabular text-[10px] sm:text-[11px]">{city.change == null ? "—" : signed(city.change)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
        <span>{signed(-max)}</span>
        <span
          aria-hidden
          className="h-3 w-40 rounded-full"
          style={{
            background: "linear-gradient(to right, var(--down), color-mix(in oklab, var(--down) 12%, var(--card)), color-mix(in oklab, var(--up) 12%, var(--card)), var(--up))",
          }}
        />
        <span>{signed(max)}</span>
        <span className="ml-2">赤は値上がり、青は値下がり。マスを押すと、その都市の長期の推移を下に表示します。</span>
      </div>

      <RegionalTrend name={selectedName} history={history} pending={pending} />

      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">都市ごとの変化率（表）</summary>
        <table className="mt-2 w-full max-w-xl text-left text-sm">
          <thead className="text-xs text-ink-2">
            <tr>
              <th className="py-1 pr-2 font-normal">順位</th>
              <th className="py-1 pr-2 font-normal">都道府県</th>
              <th className="py-1 pr-2 font-normal">都市</th>
              <th className="py-1 pr-2 text-right font-normal">変化率</th>
              <th className="py-1 text-right font-normal">品目数</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((city, index) => (
              <tr key={city.area} className="border-t border-line">
                <td className="tabular py-1 pr-2">{index + 1}</td>
                <td className="py-1 pr-2">{city.pref}</td>
                <td className="py-1 pr-2">{city.city}</td>
                <td className="tabular py-1 pr-2 text-right">{signed(city.change!)}</td>
                <td className="tabular py-1 text-right">{city.items}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <p className="text-xs text-ink-2">
        各都道府県の県庁所在市（東京は特別区部）の価格です。品目ごとに「今の価格 ÷ 前の同じ月の価格」を求め、
        銘柄や表示単位が変わっていない品目だけで幾何平均しました。同じ月どうしなので、旬による上がり下がりはまざりません。
        家計の支出額による重みづけはしていないため、消費者物価指数（CPI）とは一致しません。
      </p>
    </section>
  );
}

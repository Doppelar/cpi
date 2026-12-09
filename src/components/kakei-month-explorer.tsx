"use client";

import { usePathname, useRouter } from "next/navigation";
import { Fragment, useState, useTransition } from "react";
import { formatMonth } from "@/lib/cpi/areas";
import { formatSigned } from "@/lib/cpi/chart-data";
import { formatYen, type Mover, topMovers } from "@/lib/kakei/chart-data";
import { consumptionTree, type Household, type KakeiItemRow } from "@/lib/kakei/parse";
import { RangeToggle } from "./chart-parts";
import { KakeiMonthNote } from "./easy-notes";

export type CategoryRow = {
  code: string;
  name: string;
  amount: number | null;
  realYoy: number | null;
  nominalYoy: number | null;
  contrib: number | null;
};

const HOUSEHOLDS: readonly { id: Household; label: string }[] = [
  { id: "all", label: "二人以上の世帯" },
  { id: "workers", label: "勤労者世帯" },
  { id: "noOccupation", label: "無職世帯" },
];

const tone = (value: number | null) =>
  value == null || value === 0 ? "text-ink-3" : value > 0 ? "text-up" : "text-down";

/** 寄与度の横棒（中央が0） */
function ContribBar({ value, scale }: { value: number | null; scale: number }) {
  if (value == null) return <div className="h-2" />;
  const width = (Math.abs(value) / scale) * 50;
  return (
    <div className="relative h-2 rounded bg-surface-2">
      <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-[var(--axis)]" />
      <div
        aria-hidden
        className={`absolute inset-y-0 rounded ${value >= 0 ? "bg-[var(--up)]" : "bg-[var(--down)]"}`}
        style={{ left: value >= 0 ? "50%" : `${50 - width}%`, width: `${Math.max(width, 0.5)}%` }}
      />
    </div>
  );
}

function MoverList({ title, movers, scale }: { title: string; movers: Mover[]; scale: number }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <h4 className="font-bold">{title}</h4>
      {movers.length === 0 ? (
        <p className="mt-2 text-sm text-ink-3">ありません。</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {movers.map((mover) => (
            <li key={mover.name} className="text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0">
                  {mover.name}
                  <span className="ml-1 text-xs text-ink-3">（{mover.category}）</span>
                </span>
                <span className={`tabular shrink-0 font-semibold ${tone(mover.contrib)}`}>
                  {formatSigned(mover.contrib, 2, "")}
                </span>
              </div>
              <ContribBar value={mover.contrib} scale={scale} />
              <p className="tabular mt-0.5 text-xs text-ink-3">
                {formatYen(mover.amount)}／実質 {formatSigned(mover.rate)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function rateText(item: KakeiItemRow, household: Household) {
  const rate = item.values[household].rate;
  if (rate == null) return "—";
  return item.rateKind === "nominal" ? `${formatSigned(rate)}（名目）` : formatSigned(rate);
}

export function KakeiMonthExplorer({
  months,
  selected,
  categories,
  total,
  itemsYm,
  items,
}: {
  months: number[];
  selected: number;
  categories: CategoryRow[];
  total: CategoryRow;
  /** 内訳（第2表）の年月。選んだ月の内訳がないときは最新の月 */
  itemsYm: number | null;
  items: KakeiItemRow[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [household, setHousehold] = useState<Household>("all");
  const index = months.indexOf(selected);
  const prev = index > 0 ? months[index - 1] : null;
  const next = index < months.length - 1 ? months[index + 1] : null;
  const go = (ym: number) =>
    startTransition(() => router.push(`${pathname}?ym=${ym}#month`, { scroll: false }));

  const contribScale = Math.max(...categories.map((row) => Math.abs(row.contrib ?? 0)), 0.01);
  const hasContrib = categories.some((row) => row.contrib != null);
  const tree = consumptionTree(items);
  const { up, down } = topMovers(items, household, 5);
  const moverScale = Math.max(...[...up, ...down].map((mover) => Math.abs(mover.contrib)), 0.01);

  return (
    <section id="month" className="scroll-mt-4 space-y-4">
      <div>
        <h2 className="text-xl font-bold">月を選んで、何にいくら使ったかを見る</h2>
        <p className="text-sm text-ink-2">
          消費支出を、食料・住居・光熱・水道など10の費目に分けて見ます（二人以上の世帯）。
        </p>
      </div>

      <KakeiMonthNote />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={prev == null}
          onClick={() => prev && go(prev)}
          className="rounded-full border border-line bg-card px-3 py-1.5 text-sm disabled:opacity-40"
        >
          ◀ 前の月
        </button>
        <select
          value={selected}
          onChange={(event) => go(Number(event.target.value))}
          className="rounded-full border border-line bg-card px-3 py-1.5 text-base font-semibold"
          aria-label="年月を選ぶ"
        >
          {[...months].reverse().map((ym) => (
            <option key={ym} value={ym}>
              {formatMonth(ym)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={next == null}
          onClick={() => next && go(next)}
          className="rounded-full border border-line bg-card px-3 py-1.5 text-sm disabled:opacity-40"
        >
          次の月 ▶
        </button>
        {pending && <span className="text-sm text-ink-3">読み込み中…</span>}
      </div>

      <div className={`space-y-4 transition-opacity ${pending ? "opacity-50" : ""}`}>
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="tabular w-full min-w-[36rem] text-sm">
            <caption className="sr-only">{formatMonth(selected)}の10大費目</caption>
            <thead className="bg-surface-2 text-ink-2">
              <tr>
                <th className="px-3 py-2 text-left font-medium">費目</th>
                <th className="px-3 py-2 text-right font-medium">金額</th>
                <th className="px-3 py-2 text-right font-medium">割合</th>
                <th className="px-3 py-2 text-right font-medium">実質</th>
                <th className="px-3 py-2 text-right font-medium">名目</th>
                {hasContrib && <th className="w-40 px-3 py-2 text-left font-medium">寄与度</th>}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-line font-bold">
                <td className="px-3 py-2">消費支出</td>
                <td className="px-3 py-2 text-right">{formatYen(total.amount)}</td>
                <td className="px-3 py-2 text-right">100%</td>
                <td className={`px-3 py-2 text-right ${tone(total.realYoy)}`}>{formatSigned(total.realYoy)}</td>
                <td className="px-3 py-2 text-right">{formatSigned(total.nominalYoy)}</td>
                {hasContrib && <td className="px-3 py-2 text-ink-3">—</td>}
              </tr>
              {categories.map((row) => (
                <tr key={row.code} className="border-t border-line">
                  <td className="px-3 py-2">{row.name}</td>
                  <td className="px-3 py-2 text-right">{formatYen(row.amount)}</td>
                  <td className="px-3 py-2 text-right text-ink-2">
                    {row.amount != null && total.amount
                      ? `${((row.amount / total.amount) * 100).toFixed(1)}%`
                      : "—"}
                  </td>
                  <td className={`px-3 py-2 text-right ${tone(row.realYoy)}`}>{formatSigned(row.realYoy)}</td>
                  <td className="px-3 py-2 text-right">{formatSigned(row.nominalYoy)}</td>
                  {hasContrib && (
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className={`w-12 shrink-0 text-right text-xs ${tone(row.contrib)}`}>
                          {formatSigned(row.contrib, 2, "")}
                        </span>
                        <div className="min-w-16 flex-1">
                          <ContribBar value={row.contrib} scale={contribScale} />
                        </div>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-3">
          「その他の消費支出」の実質は、統計局が消費者物価指数（持家の帰属家賃を除く総合）で実質化した値です。
          {hasContrib
            ? "寄与度は、消費支出の実質増減率への寄与（%ポイント）です。"
            : "寄与度は、統計局が公表した最新月だけ表示しています。"}
        </p>

        {itemsYm != null && items.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold">支出を動かした項目（{formatMonth(itemsYm)}）</h3>
                <p className="text-sm text-ink-2">
                  中分類（「外食」「電気代」など）ごとに、消費支出の実質の増え方・減り方への寄与度が大きい順に並べます。
                  {itemsYm !== selected && (
                    <span className="text-ink-3">
                      （{formatMonth(selected)}分の細かい内訳はないため、{formatMonth(itemsYm)}分を表示しています）
                    </span>
                  )}
                </p>
              </div>
              <RangeToggle value={household} onChange={setHousehold} options={HOUSEHOLDS} />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <MoverList title="押し上げた項目" movers={up} scale={moverScale} />
              <MoverList title="押し下げた項目" movers={down} scale={moverScale} />
            </div>
            <details className="rounded-2xl border border-line bg-card p-4 text-sm">
              <summary className="cursor-pointer font-semibold">すべての内訳を見る（中分類）</summary>
              <div className="mt-3 overflow-x-auto">
                <table className="tabular w-full min-w-[30rem]">
                  <thead className="text-ink-3">
                    <tr>
                      <th className="py-1.5 pr-3 text-left font-medium">項目</th>
                      <th className="py-1.5 pr-3 text-right font-medium">金額</th>
                      <th className="py-1.5 pr-3 text-right font-medium">前年同月比</th>
                      <th className="py-1.5 text-right font-medium">寄与度</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tree.map(({ item, children }) => (
                      <Fragment key={item.name}>
                        <tr className="border-t border-line font-semibold">
                          <td className="py-1.5 pr-3">{item.name}</td>
                          <td className="py-1.5 pr-3 text-right">{formatYen(item.values[household].amount)}</td>
                          <td className={`py-1.5 pr-3 text-right ${tone(item.values[household].rate)}`}>
                            {rateText(item, household)}
                          </td>
                          <td className="py-1.5 text-right">
                            {formatSigned(item.values[household].contrib, 2, "")}
                          </td>
                        </tr>
                        {children.map((child) => (
                          <tr key={`${item.name}-${child.name}`} className="text-ink-2">
                            <td className="py-1 pl-4 pr-3">{child.name}</td>
                            <td className="py-1 pr-3 text-right">{formatYen(child.values[household].amount)}</td>
                            <td className={`py-1 pr-3 text-right ${tone(child.values[household].rate)}`}>
                              {rateText(child, household)}
                            </td>
                            <td className="py-1 text-right">
                              {formatSigned(child.values[household].contrib, 2, "")}
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-ink-3">
                前年同月比は実質（「名目」とあるものだけ名目）。勤労者世帯は世帯主が会社などに勤めている世帯、無職世帯は世帯主が仕事をしていない世帯（多くは年金で暮らす世帯）です。
              </p>
            </details>
          </div>
        )}
      </div>
    </section>
  );
}

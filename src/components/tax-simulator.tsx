"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { CARE_RATE, CHILD_SUPPORT_RATE, KENPO_RATES, PENSION_RATE } from "@/lib/sim/kenpo-r8";
import { EMPLOYMENT_RATE, RESIDENT_RATE, type RateOverrides, type SimInput, simulate } from "@/lib/sim/tax";
import { ChartFrame } from "./chart-frame";

const yen = (value: number) => `${Math.round(value).toLocaleString("ja-JP")}円`;
const man = (value: number) => `${(value / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円`;
const pct = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;

function NumberField({ label, value, onChange, step = 1, min = 0, max, suffix }: {
  label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-ink-2">{label}</span>
      <span className="flex items-center gap-1">
        <input
          type="number"
          inputMode="decimal"
          className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-right tabular"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          min={min}
          max={max}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {suffix && <span className="shrink-0 text-ink-3">{suffix}</span>}
      </span>
    </label>
  );
}

export function TaxSimulator() {
  const [annualMan, setAnnualMan] = useState(500);
  const [bonusMan, setBonusMan] = useState(0);
  const [age, setAge] = useState(35);
  const [prefecture, setPrefecture] = useState("13");
  const [spouse, setSpouse] = useState(false);
  const [dependents, setDependents] = useState(0);
  const [specificDependents, setSpecificDependents] = useState(0);
  const [children, setChildren] = useState(0);
  const [useOverrides, setUseOverrides] = useState(false);
  const prefRate = KENPO_RATES.find((r) => r.code === prefecture)?.health ?? 0.0985;
  const [health, setHealth] = useState<number | null>(null);
  const [pension, setPension] = useState(PENSION_RATE * 100);
  const [employment, setEmployment] = useState(EMPLOYMENT_RATE * 100);
  const [resident, setResident] = useState(RESIDENT_RATE * 100);

  const input: SimInput = {
    annual: annualMan * 10000,
    bonus: bonusMan * 10000,
    age,
    prefecture,
    spouse,
    dependents,
    specificDependents,
    children,
  };
  const overrides: RateOverrides = useOverrides
    ? { health: (health ?? prefRate * 100) / 100, pension: pension / 100, employment: employment / 100, resident: resident / 100 }
    : {};
  const result = simulate(input);
  const changed = useOverrides ? simulate(input, overrides) : null;

  const breakdown = [
    { name: "健康保険", value: result.health },
    ...(result.care ? [{ name: "介護保険", value: result.care }] : []),
    { name: "子ども・子育て支援金", value: result.childSupport },
    { name: "厚生年金", value: result.pension },
    { name: "雇用保険", value: result.employment },
    { name: "所得税（復興特別所得税を含む）", value: result.incomeTax },
    { name: "住民税", value: result.residentTax },
  ];

  const curve = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => (i + 1) * 50).map((m) => {
        const r = simulate({ ...input, annual: m * 10000, bonus: 0 });
        return { annual: m, takeHome: Math.round(r.takeHome / 10000), rate: Math.round(r.burdenRate * 1000) / 10 };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [age, prefecture, spouse, dependents, specificDependents, children]
  );

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-line bg-card p-4 sm:p-6">
        <h2 className="text-lg font-bold">条件を入れる</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberField label="年収（額面・賞与を含む）" value={annualMan} onChange={setAnnualMan} step={10} suffix="万円" />
          <NumberField label="そのうち賞与（年合計）" value={bonusMan} onChange={setBonusMan} step={10} suffix="万円" />
          <NumberField label="年齢" value={age} onChange={setAge} min={15} max={74} suffix="歳" />
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">勤め先の都道府県</span>
            <select className="rounded-lg border border-line bg-card px-2 py-1.5" value={prefecture}
              onChange={(e) => { setPrefecture(e.target.value); setHealth(null); }}>
              {KENPO_RATES.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-1">
            <input type="checkbox" checked={spouse} onChange={(e) => setSpouse(e.target.checked)} />
            収入のない配偶者がいる
          </label>
          <NumberField label="扶養親族（16〜18歳・23歳以上）" value={dependents} onChange={setDependents} max={10} suffix="人" />
          <NumberField label="扶養親族（19〜22歳）" value={specificDependents} onChange={setSpecificDependents} max={10} suffix="人" />
          <NumberField label="16歳未満の子" value={children} onChange={setChildren} max={10} suffix="人" />
        </div>
        <p className="mt-3 text-xs text-ink-3">
          会社員（協会けんぽ・厚生年金・雇用保険に加入）を想定しています。健康保険料率は {pct(prefRate, 2)}（{KENPO_RATES.find((r) => r.code === prefecture)?.name}、令和8年度）。
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="rounded-2xl border border-line bg-card p-6">
          <p className="text-sm text-ink-2">推定の手取り（年額）</p>
          <p className="tabular mt-1 text-4xl font-bold">{yen(result.takeHome)}</p>
          <p className="tabular mt-1 text-sm text-ink-2">月あたり 約{yen(result.takeHome / 12)}（賞与を12か月にならした額）</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
            <div>
              <dt className="text-ink-3">社会保険料（本人負担）</dt>
              <dd className="tabular text-xl font-bold">{yen(result.social)}</dd>
            </div>
            <div>
              <dt className="text-ink-3">税（所得税＋住民税）</dt>
              <dd className="tabular text-xl font-bold">{yen(result.incomeTax + result.residentTax)}</dd>
            </div>
            <div>
              <dt className="text-ink-3">年収に対する負担率</dt>
              <dd className="tabular text-xl font-bold">{pct(result.burdenRate)}</dd>
            </div>
            <div>
              <dt className="text-ink-3">会社負担も含めた負担率</dt>
              <dd className="tabular text-xl font-bold">{pct(result.totalBurdenRate)}</dd>
              <dd className="text-xs text-ink-3">会社負担の社会保険料 約{yen(result.employerSocial)}</dd>
            </div>
          </dl>
        </div>
        <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
          <h3 className="font-bold">引かれるものの内訳（年額）</h3>
          <ChartFrame className="mt-2 h-64">
            {({ width, height }) => (
              <BarChart layout="vertical" width={width} height={height} data={breakdown} margin={{ top: 0, right: 72, bottom: 0, left: 4 }}>
                <XAxis type="number" hide domain={[0, "dataMax"]} />
                <YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                <Bar dataKey="value" fill="var(--s1)" isAnimationActive={false}
                  label={{ position: "right", fontSize: 11, formatter: (v: unknown) => yen(Number(v)) }} />
              </BarChart>
            )}
          </ChartFrame>
          <table className="tabular mt-2 w-full text-xs text-ink-2">
            <tbody>
              <tr><td>標準報酬月額</td><td className="text-right">健康保険 {yen(result.monthlyStandard.health)}／厚生年金 {yen(result.monthlyStandard.pension)}</td></tr>
              <tr><td>給与所得（給与所得控除の後）</td><td className="text-right">{yen(result.employmentIncome)}</td></tr>
              <tr><td>所得税の課税所得</td><td className="text-right">{yen(result.incomeTaxable)}</td></tr>
              <tr><td>住民税の課税所得（所得割／均等割）</td><td className="text-right">{yen(result.residentTaxable)}（{yen(result.residentIncomeLevy)}／{yen(result.residentPerCapita)}）</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 sm:p-6">
        <label className="flex items-center gap-2 font-bold">
          <input type="checkbox" checked={useOverrides} onChange={(e) => setUseOverrides(e.target.checked)} />
          税率・保険料率を変えて試す
        </label>
        {useOverrides && changed && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <NumberField label="健康保険料率（全体）" value={health ?? Math.round(prefRate * 10000) / 100} onChange={setHealth} step={0.01} suffix="%" />
              <NumberField label="厚生年金保険料率（全体）" value={pension} onChange={setPension} step={0.1} suffix="%" />
              <NumberField label="雇用保険料率（本人負担）" value={employment} onChange={setEmployment} step={0.05} suffix="%" />
              <NumberField label="住民税の所得割の税率" value={resident} onChange={setResident} step={0.5} suffix="%" />
            </div>
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-ink-3">手取り（変更後）</p>
                <p className="tabular text-xl font-bold">{yen(changed.takeHome)}</p>
                <p className="tabular text-ink-2">
                  いまの料率との差 {changed.takeHome - result.takeHome >= 0 ? "+" : ""}{yen(changed.takeHome - result.takeHome)}
                </p>
              </div>
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-ink-3">社会保険料（変更後）</p>
                <p className="tabular text-xl font-bold">{yen(changed.social)}</p>
                <p className="tabular text-ink-2">差 {changed.social - result.social >= 0 ? "+" : ""}{yen(changed.social - result.social)}</p>
              </div>
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-ink-3">負担率（変更後）</p>
                <p className="tabular text-xl font-bold">{pct(changed.burdenRate)}</p>
                <p className="tabular text-ink-2">いまは {pct(result.burdenRate)}</p>
              </div>
            </div>
            <p className="text-xs text-ink-3">
              これは仮の料率での試算で、実際に決まった制度ではありません。社会保険料が変わると、課税所得も変わるため税額も動きます。
            </p>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 sm:p-6">
        <h3 className="font-bold">年収ごとの手取りと負担率（賞与なし、上の家族構成・都道府県のまま）</h3>
        <ChartFrame className="mt-3 h-64 sm:h-80">
          {({ width, height }) => (
            <LineChart width={width} height={height} data={curve} margin={{ top: 8, right: 44, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="annual" tickFormatter={(v: number) => `${v}万`} tickLine={false} minTickGap={16} />
              <YAxis yAxisId="yen" tickFormatter={(v: number) => `${v}万`} tickLine={false} axisLine={false} width={52} domain={[0, "dataMax"]} />
              <YAxis yAxisId="rate" orientation="right" tickFormatter={(v: number) => `${v}%`} tickLine={false} axisLine={false} width={40} domain={[0, 50]} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as (typeof curve)[number];
                  return (
                    <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                      <p className="font-semibold">年収 {p.annual}万円</p>
                      <p className="tabular">手取り 約{p.takeHome}万円</p>
                      <p className="tabular">負担率 {p.rate}%</p>
                    </div>
                  );
                }}
              />
              <Line yAxisId="yen" dataKey="takeHome" stroke="var(--s1)" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line yAxisId="rate" dataKey="rate" stroke="var(--s2)" strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
            </LineChart>
          )}
        </ChartFrame>
        <p className="mt-2 text-xs text-ink-3">実線：手取り（左の目盛り）、点線：年収に対する負担率（右の目盛り）。</p>
      </section>

      <p className="text-xs text-ink-3">
        料率（令和8年度）：介護保険 {pct(CARE_RATE, 2)}（40〜64歳）、子ども・子育て支援金 {pct(CHILD_SUPPORT_RATE, 2)}、厚生年金 {pct(PENSION_RATE, 1)}（いずれも本人と会社で半分ずつ）、雇用保険の本人負担 {pct(EMPLOYMENT_RATE, 1)}（一般の事業）。
      </p>
    </div>
  );
}

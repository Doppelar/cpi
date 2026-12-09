/**
 * 指標のデータカタログ。stat_values に入る指標は、ここに必ず定義する。
 * 「何の数字か・どこから取ったか・どう更新されるか」をページと管理の両方で使う。
 */
export type Frequency = "monthly" | "quarterly" | "annual";
export type ValueKind = "index" | "yoy" | "amount" | "hours" | "rate" | "level";

export type Indicator = {
  id: string;
  name: string;
  category: "prices" | "household" | "wages" | "labor" | "gdp" | "finance" | "fiscal" | "population";
  unit: string;
  kind: ValueKind;
  frequency: Frequency;
  /** 名目・実質の区別（どちらでもないものは null） */
  real: boolean | null;
  seasonallyAdjusted: boolean;
  /** 指数の基準年（指数のときだけ） */
  baseYear?: number;
  source: string;
  sourceUrl: string;
  /** 統計表の名前（e-Stat の表IDがある場合はそれも） */
  table: string;
  update: string;
  definition: string;
};

const MAIKIN = {
  category: "wages" as const,
  frequency: "monthly" as const,
  seasonallyAdjusted: false,
  source: "厚生労働省「毎月勤労統計調査」（全国調査、事業所規模5人以上）",
  sourceUrl: "https://www.mhlw.go.jp/toukei/list/30-1a.html",
  update: "毎月上旬に前々月分の速報、下旬に前々月分の確報（速報値は確報で置き換える）",
};

type Worker = { key: string; label: string };
export const MAIKIN_WORKERS: readonly Worker[] = [
  { key: "all", label: "就業形態計" },
  { key: "general", label: "一般労働者（フルタイム）" },
  { key: "part", label: "パートタイム労働者" },
];

export const WAGE_SECTIONS = [
  { key: "total", label: "現金給与総額", note: "きまって支給する給与と、賞与など特別に支払われた給与の合計" },
  { key: "regular", label: "きまって支給する給与", note: "毎月決まって支払われる給与（残業代を含む）" },
  { key: "scheduled", label: "所定内給与", note: "きまって支給する給与から残業代などを除いたもの（基本給に近い）" },
] as const;

export const HOURS_SECTIONS = [
  { key: "total", label: "総実労働時間", note: "所定内労働時間と所定外労働時間の合計" },
  { key: "scheduled", label: "所定内労働時間", note: "就業規則などで決められた労働時間のうち、実際に働いた時間" },
  { key: "overtime", label: "所定外労働時間", note: "残業・休日出勤などの時間" },
] as const;

export type WageSectionKey = (typeof WAGE_SECTIONS)[number]["key"];
export type HoursSectionKey = (typeof HOURS_SECTIONS)[number]["key"];

function maikinIndicators(): Indicator[] {
  const list: Indicator[] = [];
  for (const section of WAGE_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const base = `wage.${section.key}.${worker.key}`;
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push(
        {
          ...MAIKIN, id: `${base}.index`, name: `${section.label}指数${who}`, unit: "2020年=100",
          kind: "index", real: false, baseYear: 2020, table: "時系列表第1表 賃金指数", definition: section.note,
        },
        {
          ...MAIKIN, id: `${base}.yoy`, name: `${section.label}・前年同月比（名目）${who}`, unit: "%",
          kind: "yoy", real: false, table: "時系列表第1表 賃金指数", definition: section.note,
        },
        {
          ...MAIKIN, id: `${base}.real_yoy`, name: `${section.label}・前年同月比（実質）${who}`, unit: "%",
          kind: "yoy", real: true, table: "時系列表第1表 賃金指数",
          definition: `${section.note}。名目賃金指数を消費者物価指数（持家の帰属家賃を除く総合）で割った実質賃金指数の前年同月比`,
        }
      );
    }
  }
  for (const section of HOURS_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const base = `hours.${section.key}.${worker.key}`;
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push(
        {
          ...MAIKIN, category: "labor", id: `${base}.index`, name: `${section.label}指数${who}`, unit: "2020年=100",
          kind: "index", real: null, baseYear: 2020, table: "時系列表第2表 労働時間指数", definition: section.note,
        },
        {
          ...MAIKIN, category: "labor", id: `${base}.yoy`, name: `${section.label}・前年同月比${who}`, unit: "%",
          kind: "yoy", real: null, table: "時系列表第2表 労働時間指数", definition: section.note,
        }
      );
    }
  }
  for (const section of WAGE_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push({
        ...MAIKIN, id: `wage.${section.key}.${worker.key}.amount`, name: `${section.label}（1人1か月平均）${who}`,
        unit: "円", kind: "amount", real: false, table: "第1表 月間現金給与額", definition: section.note,
      });
    }
  }
  for (const section of HOURS_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push({
        ...MAIKIN, category: "labor", id: `hours.${section.key}.${worker.key}.amount`,
        name: `${section.label}（1人1か月平均）${who}`, unit: "時間", kind: "hours", real: null,
        table: "第2表 月間実労働時間及び出勤日数", definition: section.note,
      });
    }
  }
  return list;
}

const MINWAGE = {
  category: "wages" as const,
  frequency: "annual" as const,
  real: false,
  seasonallyAdjusted: false,
  source: "厚生労働省「地域別最低賃金の全国一覧」",
  sourceUrl: "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/",
  table: "平成14年度から令和8年度までの地域別最低賃金改定状況",
  update: "毎年度の改定（多くは10月ごろ発効）ごと。期間は年度（FY2026 = 令和8年度）",
};

const minwageIndicators: Indicator[] = [
  {
    ...MINWAGE, id: "minwage.amount", name: "地域別最低賃金（時間額）", unit: "円", kind: "level",
    definition: "都道府県ごとに決められた、使用者が支払わなければならない最低の時給。内訳（dimension）は都道府県コード",
  },
  {
    ...MINWAGE, id: "minwage.effective", name: "地域別最低賃金の発効日", unit: "YYYYMMDD", kind: "level",
    definition: "その年度の最低賃金が効力を持ち始めた日",
  },
  {
    ...MINWAGE, id: "minwage.national_weighted", name: "全国加重平均額（公表値）", unit: "円", kind: "level",
    definition: "厚生労働省が公表する、都道府県の最低賃金を労働者数で重みづけした全国平均",
  },
];

export const INDICATORS: readonly Indicator[] = [...maikinIndicators(), ...minwageIndicators];

const byId = new Map(INDICATORS.map((indicator) => [indicator.id, indicator]));

export function indicator(id: string): Indicator {
  const found = byId.get(id);
  if (!found) throw new Error(`カタログにない指標です: ${id}`);
  return found;
}

export function hasIndicator(id: string): boolean {
  return byId.has(id);
}

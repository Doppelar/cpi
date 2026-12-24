import { MIN_CHAIN_ITEMS } from "./overall";
import type { RetailPoint } from "./parse";
import { addMonths, type ConditionBreak, segmentOf, unitBreaks } from "./reflection";

/** 地図に置く都市（都道府県庁所在市）と、タイル地図での位置（列・行） */
export const CAPITAL_TILES: readonly { pref: string; area: string; col: number; row: number }[] = [
  { pref: "北海道", area: "01100", col: 13, row: 0 },
  { pref: "青森", area: "02201", col: 13, row: 1 },
  { pref: "秋田", area: "05201", col: 12, row: 2 },
  { pref: "岩手", area: "03201", col: 13, row: 2 },
  { pref: "山形", area: "06201", col: 12, row: 3 },
  { pref: "宮城", area: "04100", col: 13, row: 3 },
  { pref: "石川", area: "17201", col: 9, row: 4 },
  { pref: "富山", area: "16201", col: 10, row: 4 },
  { pref: "新潟", area: "15100", col: 11, row: 4 },
  { pref: "福島", area: "07201", col: 12, row: 4 },
  { pref: "福井", area: "18201", col: 8, row: 5 },
  { pref: "岐阜", area: "21201", col: 9, row: 5 },
  { pref: "長野", area: "20201", col: 10, row: 5 },
  { pref: "群馬", area: "10201", col: 11, row: 5 },
  { pref: "栃木", area: "09201", col: 12, row: 5 },
  { pref: "茨城", area: "08201", col: 13, row: 5 },
  { pref: "島根", area: "32201", col: 3, row: 6 },
  { pref: "鳥取", area: "31201", col: 4, row: 6 },
  { pref: "兵庫", area: "28100", col: 5, row: 6 },
  { pref: "京都", area: "26100", col: 6, row: 6 },
  { pref: "滋賀", area: "25201", col: 7, row: 6 },
  { pref: "愛知", area: "23100", col: 8, row: 6 },
  { pref: "静岡", area: "22100", col: 9, row: 6 },
  { pref: "山梨", area: "19201", col: 10, row: 6 },
  { pref: "埼玉", area: "11100", col: 11, row: 6 },
  { pref: "東京", area: "13100", col: 12, row: 6 },
  { pref: "千葉", area: "12100", col: 13, row: 6 },
  { pref: "福岡", area: "40130", col: 1, row: 7 },
  { pref: "山口", area: "35203", col: 2, row: 7 },
  { pref: "広島", area: "34100", col: 3, row: 7 },
  { pref: "岡山", area: "33100", col: 4, row: 7 },
  { pref: "大阪", area: "27100", col: 5, row: 7 },
  { pref: "奈良", area: "29201", col: 6, row: 7 },
  { pref: "三重", area: "24201", col: 7, row: 7 },
  { pref: "神奈川", area: "14100", col: 12, row: 7 },
  { pref: "長崎", area: "42201", col: 0, row: 8 },
  { pref: "佐賀", area: "41201", col: 1, row: 8 },
  { pref: "大分", area: "44201", col: 2, row: 8 },
  { pref: "愛媛", area: "38201", col: 3, row: 8 },
  { pref: "香川", area: "37201", col: 4, row: 8 },
  { pref: "和歌山", area: "30201", col: 6, row: 8 },
  { pref: "熊本", area: "43100", col: 1, row: 9 },
  { pref: "宮崎", area: "45201", col: 2, row: 9 },
  { pref: "高知", area: "39201", col: 3, row: 9 },
  { pref: "徳島", area: "36201", col: 4, row: 9 },
  { pref: "鹿児島", area: "46201", col: 1, row: 10 },
  { pref: "沖縄", area: "47201", col: 0, row: 11 },
];

/** 比べる期間（何年前の同じ月と比べるか） */
export const REGIONAL_SPANS = [
  { id: "1y", label: "1年", years: 1 },
  { id: "3y", label: "3年", years: 3 },
  { id: "10y", label: "10年", years: 10 },
] as const;
export type RegionalSpan = (typeof REGIONAL_SPANS)[number]["id"];

/** 地図に使う月（最新月と、その1・3・10年前の同じ月） */
export function regionalMonths(latestYm: number): number[] {
  return [latestYm, ...REGIONAL_SPANS.map((span) => addMonths(latestYm, -12 * span.years))];
}

export type RegionalItem = { points: readonly RetailPoint[]; breaks: readonly ConditionBreak[] };
export type RegionalChange = { change: number; items: number };

/**
 * from 月 → to 月の価格の変化率（%）。両方の月に価格があり、銘柄・単位が同じ品目の「価格の比」の幾何平均。
 * 比べられる品目が少なすぎるときは null。
 */
export function regionChange(items: readonly RegionalItem[], fromYm: number, toYm: number): RegionalChange | null {
  const logs: number[] = [];
  for (const item of items) {
    const from = item.points.find((point) => point.ym === fromYm)?.value;
    const to = item.points.find((point) => point.ym === toYm)?.value;
    if (from == null || to == null || from <= 0 || to <= 0) continue;
    const breaks = [...item.breaks, ...unitBreaks(item.points)];
    if (segmentOf(fromYm, breaks) !== segmentOf(toYm, breaks)) continue;
    logs.push(Math.log(to / from));
  }
  if (logs.length < MIN_CHAIN_ITEMS) return null;
  const ratio = Math.exp(logs.reduce((sum, value) => sum + value, 0) / logs.length);
  return { change: round1((ratio - 1) * 100), items: logs.length };
}

/** 都市ごとの変化率の幾何平均（各都市を同じ重みで扱う「全国」の値）。値のある都市がなければ null */
export function nationalChange(changes: readonly (RegionalChange | null)[]): { change: number; cities: number } | null {
  const values = changes.filter((entry): entry is RegionalChange => entry != null);
  if (values.length === 0) return null;
  const meanLog = values.reduce((sum, entry) => sum + Math.log(1 + entry.change / 100), 0) / values.length;
  return { change: round1((Math.exp(meanLog) - 1) * 100), cities: values.length };
}

const round1 = (value: number) => Math.round(value * 10) / 10;

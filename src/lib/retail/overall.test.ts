import { describe, expect, it } from "vitest";
import { chainedIndex, isFoodHistoryItem, isFoodTargetItem, overall, overallWindowStart, rebaseIndex } from "./overall";
import type { RetailPoint } from "./parse";
import { addMonths } from "./reflection";

const pts = (values: [number, number | null][]): RetailPoint[] =>
  values.map(([ym, value]) => ({ ym, value, mark: null, note: null, unit: "円" }));

const settings = { effectiveDate: "2027-04-01", beforeRate: 0.08, afterRate: 0.01, compareYm: null };

describe("対象品目", () => {
  it("品目符号 1001〜1999 の、調査中で外食でない品目", () => {
    expect(isFoodTargetItem({ code: "01303", name: "牛乳(紙パック入り)", endedYm: null })).toBe(true);
    expect(isFoodTargetItem({ code: "02001", name: "清酒", endedYm: null })).toBe(false);
    expect(isFoodTargetItem({ code: "02101", name: "うどん(外食)", endedYm: null })).toBe(false);
    expect(isFoodTargetItem({ code: "01003", name: "うるち米(複数原料米)", endedYm: 201112 })).toBe(false);
    expect(isFoodTargetItem({ code: "07301", name: "ガソリン", endedYm: null })).toBe(false);
  });

  it("必要な月の始まりは、実施日の3か月前か最新の3か月の早いほう", () => {
    expect(overallWindowStart(202611, "2027-04-01")).toBe(202609);
    expect(overallWindowStart(202706, "2027-04-01")).toBe(202701);
  });
});

describe("全体の指標", () => {
  const base: [number, number][] = [[202701, 108], [202702, 108], [202703, 108]];

  it("品目の価格比の幾何平均で、全体の下落率・反映率を出す", () => {
    const result = overall(
      [
        { code: "01001", name: "A", points: pts([...base, [202704, 101]]), breaks: [] },
        { code: "01002", name: "B", points: pts([...base, [202704, 108]]), breaks: [] },
      ],
      settings,
      "2027-06-01"
    );
    expect(result.mode).toBe("actual");
    expect(result.compareYm).toBe(202704);
    const mean = Math.sqrt((101 / 108) * 1);
    const expectedDrop = (1 - 1.01 / 1.08) * 100;
    expect(result.expectedDrop).toBeCloseTo(expectedDrop);
    expect(result.actualDrop).toBeCloseTo((1 - mean) * 100);
    expect(result.rate).toBeCloseTo(((1 - mean) * 100 * 100) / expectedDrop);
    expect(result.medianRate).toBeCloseTo(50);
    expect(result.buckets.find((bucket) => bucket.label === "80〜120%")?.count).toBe(1);
    expect(result.index.at(-1)).toMatchObject({ ym: 202704, items: 2 });
    expect(result.index.at(-1)?.full).toBeCloseTo(93.52, 1);
  });

  it("銘柄が改正された品目・価格がない品目は除いて数える", () => {
    const result = overall(
      [
        { code: "01001", name: "A", points: pts([...base, [202704, 101]]), breaks: [] },
        { code: "01002", name: "B", points: pts([...base, [202704, 90]]), breaks: [{ ym: 202704, reason: "基本銘柄の改正" }] },
        { code: "01003", name: "C", points: pts([[202701, null], [202702, null], [202703, null], [202704, 50]]), breaks: [] },
      ],
      settings,
      "2027-06-01"
    );
    expect(result.used.map((item) => item.code)).toEqual(["01001"]);
    expect(result.excluded.map((item) => item.code).sort()).toEqual(["01002", "01003"]);
    expect(result.targetCount).toBe(3);
  });

  it("実施前は実績を出さない", () => {
    const result = overall(
      [{ code: "01001", name: "A", points: pts([[202609, 100], [202610, 100], [202611, 100]]), breaks: [] }],
      settings,
      "2026-12-24"
    );
    expect(result.mode).toBe("simulation");
    expect(result.rate).toBeNull();
    expect(result.actualDrop).toBeNull();
    expect(result.used).toHaveLength(1);
    expect(result.basePeriod).toEqual({ from: 202609, to: 202611 });
  });
});

describe("長い期間の指数（連鎖方式）", () => {
  const many = (make: (index: number) => [number, number | null][], count = 20) =>
    Array.from({ length: count }, (_, index) => ({ points: pts(make(index)), breaks: [] as { ym: number; reason: string }[] }));

  const months = (start: number, count: number) => Array.from({ length: count }, (_, index) => addMonths(start, index));

  it("最初の1年は最初の月との比、そのあとは前年同月とつなぐ", () => {
    // 毎年1割ずつ上がり、夏(7月)だけ旬で半額になる品目
    const items = many(() =>
      months(202401, 25).map((ym): [number, number] => {
        const year = Math.floor(ym / 100) - 2024;
        return [ym, 100 * 1.1 ** year * (ym % 100 === 7 ? 0.5 : 1)];
      })
    );
    const result = chainedIndex(items);
    const at = (ym: number) => result.find((point) => point.ym === ym)!;
    expect(at(202407).value).toBeCloseTo(50);
    expect(at(202501).value).toBeCloseTo(110);
    expect(at(202507).value).toBeCloseTo(55);
    expect(at(202601).value).toBeCloseTo(121);
    expect(at(202601).yoy).toBe(10);
    expect(at(202412).yoy).toBeNull(); // 前年同月がまだない
    expect(at(202501).items).toBe(20);
  });

  it("旬で上下しても、前月とつなぐ方式のように下へずれていかない", () => {
    // いつもある20品目は100円のまま。旬の20品目は5月に200円で出て毎月1割下がり、10月で消え、翌年5月にまた200円で出る。
    // 前月とつなぐと値下がりだけを拾い続けて下へずれるが、前年同月とつなげば同じ水準に戻る。
    const steady = many(() => months(202401, 37).map((ym): [number, number] => [ym, 100]));
    const seasonal = many(() =>
      months(202401, 37)
        .filter((ym) => ym % 100 >= 5 && ym % 100 <= 10)
        .map((ym): [number, number] => [ym, 200 * 0.9 ** ((ym % 100) - 5)])
    );
    const result = chainedIndex([...steady, ...seasonal]);
    const at = (ym: number) => result.find((point) => point.ym === ym)!.value;
    expect(at(202601)).toBeCloseTo(at(202401)!);
    expect(at(202610)).toBeCloseTo(at(202410)!);
  });

  it("銘柄が変わった月は、その品目を比べない", () => {
    const items = [
      ...many(() => [[202601, 100], [202602, 100]]),
      { points: pts([[202601, 100], [202602, 500]]), breaks: [{ ym: 202602, reason: "改正" }] },
    ];
    expect(chainedIndex(items)[1]).toMatchObject({ value: 100, items: 20 });
  });

  it("比べられる品目が少ない月は出さない。前年同月がなければ前月とつなぐ", () => {
    const items = many((index) =>
      index < 5 ? [[202601, 100], [202602, 120], [202603, 120]] : [[202601, 100], [202603, 100]]
    );
    const result = chainedIndex(items);
    expect(result[1].value).toBeNull();
    expect(result[2].value).toBeCloseTo(100 * 1.2 ** (5 / 20)); // 最初の月とは20品目で比べられる
    const gap = chainedIndex(many(() => [[202501, 100], [202502, 100], [202602, 100], [202603, 110]]));
    expect(gap.find((point) => point.ym === 202603)?.value).toBeCloseTo(110); // 前年同月はないので前月とつなぐ
  });

  it("期間の平均を100にそろえる", () => {
    const rebased = rebaseIndex(
      [
        { ym: 202601, value: 50, yoy: null, items: 1 },
        { ym: 202602, value: 100, yoy: null, items: 1 },
        { ym: 202603, value: null, yoy: null, items: 0 },
      ],
      202601,
      202602
    );
    expect(rebased?.map((point) => point.value)).toEqual([66.67, 133.33, null]);
    expect(rebaseIndex([{ ym: 202601, value: null, yoy: null, items: 0 }], 202601, 202601)).toBeNull();
  });

  it("長い期間の品目には、調査を終えた品目も入れる（外食は入れない）", () => {
    expect(isFoodHistoryItem({ code: "01003", name: "うるち米(複数原料米)" })).toBe(true);
    expect(isFoodHistoryItem({ code: "02101", name: "うどん(外食)" })).toBe(false);
  });
});

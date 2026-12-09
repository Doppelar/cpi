import { describe, expect, it } from "vitest";
import {
  type Cell,
  cleanItemName,
  consumptionTree,
  parseMarked,
  parseSummaryPdf,
  parseTable1,
  parseTable2,
  TABLE1_COLUMNS,
} from "./parse";

/** 第1表の形（見出し・実数・名目・実質・寄与度）を小さく作る */
function table1Rows(): Cell[][] {
  const width = 38;
  const blank = () => Array.from({ length: width }, () => "" as Cell);
  const header = blank();
  for (const { col, header: label } of TABLE1_COLUMNS) header[col] = label;
  header[9] = "消費支出(除く住居等※)";
  header[31] = "平均消費性向";
  header[36] = "消費者物価指数";
  const data = (year: string, month: string, base: number) => {
    const row = blank();
    row[3] = year;
    row[4] = month;
    TABLE1_COLUMNS.forEach(({ col }, i) => (row[col] = base + i));
    return row;
  };
  const section = (label: string) => {
    const row = blank();
    row[7] = label;
    return row;
  };
  const contrib = data("2026年", "10", 0.5);
  contrib[9] = "-";
  return [
    header,
    section("　実　数（円）　Actual figures in yen"),
    data("2026年", "９", 1000),
    data("", "10", 2000),
    section("対前年同月　名目増減率（％）"),
    data("2026年", "９", 1),
    data("", "10", 2),
    section("対前年同月　実質増減率（％）"),
    data("2026年", "９", -1),
    data("", "10", -2),
    section("対前年同月 実質増減率への寄与度（％）"),
    contrib,
  ];
}

describe("parseTable1", () => {
  it("実数・名目・実質・寄与度を、年月と系列ごとにまとめる", () => {
    const rows = parseTable1(table1Rows());
    const food = rows.find((row) => row.ym === 202610 && row.code === "food");
    expect(food).toEqual({
      ym: 202610,
      code: "food",
      amount: 2002,
      nominalYoy: 4,
      realYoy: 0,
      contrib: 2.5,
    });
    const september = rows.find((row) => row.ym === 202609 && row.code === "consumption");
    expect(september).toMatchObject({ amount: 1000, nominalYoy: 1, realYoy: -1, contrib: null });
    expect(rows.find((r) => r.ym === 202610 && r.code === "consumptionEx")?.contrib).toBeNull();
  });

  it("列の見出しが変わっていたら止める", () => {
    const rows = table1Rows();
    rows[0][10] = "住居";
    expect(() => parseTable1(rows)).toThrow(/食料/);
  });
});

describe("parseMarked", () => {
  it("「*」は名目、「**」は前年同月の印として分ける", () => {
    expect(parseMarked("*  -4.8")).toEqual({ value: -4.8, mark: "*" });
    expect(parseMarked("** 7,232")).toEqual({ value: 7232, mark: "**" });
    expect(parseMarked("310,784")).toEqual({ value: 310784, mark: "" });
    expect(parseMarked("-")).toEqual({ value: null, mark: "" });
  });
});

describe("cleanItemName", () => {
  it("全角・空白・注の記号をそろえる", () => {
    expect(cleanItemName(" （特掲）消費支出（除く住居等※)")).toBe("消費支出(除く住居等)");
    expect(cleanItemName("世帯数分布(抽出率調整)    ")).toBe("世帯数分布(抽出率調整)");
  });
});

describe("parseTable2", () => {
  const row = (col: number, name: string, values: Cell[], unit = ""): Cell[] => {
    const cells: Cell[] = Array.from({ length: 25 }, () => "");
    cells[col] = name;
    cells[9] = unit;
    values.forEach((value, i) => (cells[[12, 13, 14, 16, 17, 18, 20, 21, 22][i]] = value));
    return cells;
  };
  const rows: Cell[][] = [
    ["", "", "2026 年 10 月 分"],
    row(2, "世帯人員", ["2.85", "** 2.87", "-", "3.14", "** 3.17", "-", "2.34", "** 2.37", "-"], "(人)"),
    row(3, "消費支出", ["310,784", "-1.4", "-1.4", "334,556", "-3.9", "-3.9", "265,116", "-1.0", "-1.0"]),
    row(1, " （特掲）消費支出（除く住居等※)", ["272,662", "-1.5", "-", "290,580", "-2.6", "-", "239,023", "-1.9", "-"]),
    row(4, "食料", ["96,613", "-0.3", "-0.09", "98,256", "-0.8", "-0.23", "91,278", "-1.3", "-0.43"]),
    row(5, "穀類", ["8,861", "-5.3", "-0.18", "8,259", "-7.2", "-0.21", "9,750", "-3.6", "-0.15"]),
    row(6, "米", ["3,668", "1.0", "0.02", "2,851", "-11.1", "-0.15", "4,887", "11.8", "0.28"]),
    row(4, "被服及び履物", ["9,284", "-9.9", "-0.32", "10,849", "-13.1", "-0.47", "6,231", "-4.9", "-0.12"]),
    row(5, "生地・糸類", ["82", "*  -2.4", "-", "81", "*   8.0", "-", "97", "*  -2.0", "-"]),
    row(3, "非消費支出", ["-", "-", "-", "98,620", "*  -2.0", "-", "42,403", "*  -6.8", "-"]),
    row(2, "エンゲル係数", ["29.7", "**  29.3", "-", "28.3", "**  27.4", "-", "32.5", "**  32.5", "-"], "(％)"),
    ["", "(特掲)", "", "", "", "その他の消費支出", "", "", "", "", "f)", "", "50,556", "-6.5", "-1.12"],
    ["", "注１ 　＊印は対前年同月名目増減率を示す。"],
  ];

  it("年月と、世帯の種類ごとの実数・増減率・寄与度を読む", () => {
    const { ym, items } = parseTable2(rows);
    expect(ym).toBe(202610);
    expect(items.map((item) => item.name)).toEqual([
      "世帯人員",
      "消費支出",
      "消費支出(除く住居等)",
      "食料",
      "穀類",
      "米",
      "被服及び履物",
      "生地・糸類",
      "非消費支出",
      "エンゲル係数",
    ]);
    const food = items.find((item) => item.name === "食料");
    expect(food).toMatchObject({ level: 4, rateKind: "real", unit: null });
    expect(food?.values.workers).toEqual({ amount: 98256, rate: -0.8, contrib: -0.23 });
    expect(items.find((item) => item.name === "生地・糸類")?.rateKind).toBe("nominal");
    expect(items.find((item) => item.name === "世帯人員")).toMatchObject({
      rateKind: "previous",
      unit: "人",
    });
    expect(items.find((item) => item.name === "エンゲル係数")?.unit).toBe("%");
  });

  it("消費支出の内訳を、10大費目と中分類の木にする", () => {
    const tree = consumptionTree(parseTable2(rows).items);
    expect(tree.map(({ item, children }) => [item.name, children.map((c) => c.name)])).toEqual([
      ["食料", ["穀類"]],
      ["被服及び履物", ["生地・糸類"]],
    ]);
  });
});

describe("parseSummaryPdf", () => {
  const text = [
    "消費支出（二人以上の世帯）は、 １世帯当たり ３１０，７８４ 円",
    "2025年 2026年",
    "10 月 11 月 12 月 1 月 2 月 3 月 4 月 5 月 6 月 7 月 8 月 9 月 10 月",
    "-3.0 2.9 -2.6 -1.1 -1.8 -2.9 -0.5 -0.4 -3.3 -3.6 -3.1 -6.8 -1.4",
    "0.4 0.5 -1.1 -0.3 -1.8 -2.0 -1.8 -1.3 -1.4 -2.5 -3.3 -4.5 -3.7",
    "注 ３か月後方移動平均は…",
    "96.6 102.1 99.9 97.2 98.7 97.4 98.9 102.4 95.9 96.4 96.5 93.8 95.6",
    "-3.6 5.7 -2.2 -2.7 1.5 -1.3 1.5 3.5 -6.3 0.5 0.1 -2.8 1.9",
    "－2026年(令和８年)10月分－",
    "-12\n-8\n90\n95",
  ].join("\n");

  it("13か月分の移動平均・季節調整済実質指数・前月比を、年月つきで読む", () => {
    const rows = parseSummaryPdf(text);
    expect(rows).toHaveLength(13);
    expect(rows[0]).toEqual({ ym: 202510, realMa3: 0.4, saIndex: 96.6, saMom: -3.6 });
    expect(rows[3]).toMatchObject({ ym: 202601, saIndex: 97.2 });
    expect(rows[12]).toEqual({ ym: 202610, realMa3: -3.7, saIndex: 95.6, saMom: 1.9 });
  });

  it("表の形が違えば止める", () => {
    expect(() => parseSummaryPdf(text.replace("96.6 102.1", "x"))).toThrow(/表の形/);
  });
});

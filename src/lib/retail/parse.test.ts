import { describe, expect, it } from "vitest";
import { conditionBreaks } from "./conditions";
import {
  brandCodeToEStat,
  checkResult,
  EStatApiError,
  parseBrandChanges,
  parseItemList,
  parseItemName,
  parseMetaInfo,
  parsePrice,
  parseStatsData,
  ymFromName,
} from "./parse";
import { latestItemListUrl } from "./source";

/* e-Stat API 3.0 の応答の形（2026年12月に getMetaInfo / getStatsData で確かめた形を縮めたもの） */
const META = {
  GET_META_INFO: {
    RESULT: { STATUS: 0, ERROR_MSG: "正常に終了しました。" },
    METADATA_INF: {
      TABLE_INF: {
        "@id": "0003421913",
        STAT_NAME: { "@code": "00200571", $: "小売物価統計調査" },
        STATISTICS_NAME: "小売物価統計調査（動向編）",
        TITLE: "主要品目の都市別小売価格－都道府県庁所在市及び人口15万以上の市(2000年1月～)",
        OPEN_DATE: "2026-12-18",
        UPDATED_DATE: "2026-12-18",
      },
      CLASS_INF: {
        CLASS_OBJ: [
          { "@id": "tab", "@name": "表章項目", CLASS: { "@code": "10", "@name": "価格" } },
          { "@id": "cat01", "@name": "データの種別", CLASS: { "@code": "0020", "@name": "価格", "@unit": "円" } },
          {
            "@id": "cat02",
            "@name": "銘柄",
            CLASS: [
              { "@code": "01303", "@name": "1303 牛乳(紙パック入り)" },
              { "@code": "01003", "@name": "1003 うるち米(複数原料米)【2011年12月調査終了】" },
              { "@code": "03186", "@name": "3186 火災・地震保険料(地震保険，イ構造，保険料率)【表章単位：割合　※2024年12月までは円単位】" },
            ],
          },
          { "@id": "area", "@name": "地域", CLASS: [{ "@code": "13100", "@name": "東京都区部" }] },
          {
            "@id": "time",
            "@name": "時間軸（月）",
            CLASS: [
              { "@code": "2026001111", "@name": "2026年11月" },
              { "@code": "2026000909", "@name": "2026年9月" },
              { "@code": "2026000000", "@name": "2026年" },
            ],
          },
        ],
      },
    },
  },
};

describe("メタ情報", () => {
  const meta = parseMetaInfo(META);

  it("表の説明と分類コードを読む", () => {
    expect(meta).toMatchObject({
      statsDataId: "0003421913",
      statCode: "00200571",
      tabCode: "10",
      cat01Code: "0020",
      priceUnit: "円",
      updatedDate: "2026-12-18",
    });
    expect(meta.areas).toEqual([{ code: "13100", name: "東京都区部" }]);
  });

  it("年月は名前から読み、年だけの行は除いて古い順に並べる", () => {
    expect(meta.times).toEqual([
      { code: "2026000909", ym: 202609 },
      { code: "2026001111", ym: 202611 },
    ]);
    expect(ymFromName("2026年13月")).toBeNull();
  });

  it("品目名から調査終了・表章単位の変更を読む", () => {
    expect(meta.items[0]).toMatchObject({ code: "01303", number: "1303", name: "牛乳(紙パック入り)", endedYm: null });
    expect(meta.items[1]).toMatchObject({ name: "うるち米(複数原料米)", endedYm: 201112 });
    expect(meta.items[2]).toMatchObject({
      unitChangedAfterYm: 202412,
    });
  });

  it("エラーの STATUS は例外にする（アプリケーションIDの誤りなど）", () => {
    expect(() =>
      parseMetaInfo({ GET_META_INFO: { RESULT: { STATUS: 100, ERROR_MSG: "認証に失敗しました。" } } })
    ).toThrow(EStatApiError);
    expect(checkResult({ STATUS: 1 })).toBe("empty");
    expect(checkResult({ STATUS: 2 })).toBe("ok");
  });
});

describe("統計データ", () => {
  const times = new Map([
    ["2026001111", 202611],
    ["2026001010", 202610],
    ["2026000909", 202609],
  ]);
  const page = (values: unknown, extra: Record<string, unknown> = {}) => ({
    GET_STATS_DATA: {
      RESULT: { STATUS: 0 },
      STATISTICAL_DATA: {
        RESULT_INF: { TOTAL_NUMBER: 3, FROM_NUMBER: 1, TO_NUMBER: 3, ...extra },
        DATA_INF: {
          NOTE: [
            { "@char": "-", $: "調査銘柄の出回りがなかったもの" },
            { "@char": "...", $: "当該市町村で調査を行わないもの" },
          ],
          VALUE: values,
        },
      },
    },
  });

  it("値・欠損の記号・次のページを読む", () => {
    const result = parseStatsData(
      page(
        [
          { "@time": "2026001111", "@area": "13100", "@unit": "円", $: "260" },
          { "@time": "2026001010", "@unit": "円", $: "-" },
          { "@time": "2026000909", "@unit": "円", $: "1,234" },
        ],
        { NEXT_KEY: 4 }
      ),
      times
    );
    expect(result.nextKey).toBe(4);
    expect(result.points).toEqual([
      { ym: 202609, value: 1234, mark: null, note: null, unit: "円", area: null, item: null },
      { ym: 202610, value: null, mark: "-", note: "調査銘柄の出回りがなかったもの", unit: "円", area: null, item: null },
      { ym: 202611, value: 260, mark: null, note: null, unit: "円", area: "13100", item: null },
    ]);
  });

  it("値が1つだけ（配列でない）でも読む", () => {
    expect(parseStatsData(page({ "@time": "2026001111", $: "..." }), times).points[0]).toMatchObject({
      value: null,
      note: "当該市町村で調査を行わないもの",
    });
  });

  it("該当データなしは空、エラーは例外", () => {
    expect(parseStatsData({ GET_STATS_DATA: { RESULT: { STATUS: 1 } } }, times).status).toBe("empty");
    expect(() => parseStatsData({ GET_STATS_DATA: { RESULT: { STATUS: 101 } } }, times)).toThrow(EStatApiError);
  });

  it("価格の文字を読む", () => {
    expect(parsePrice("１，０００")).toBe(1000);
    expect(parsePrice("***")).toBeNull();
  });
});

describe("銘柄の Excel", () => {
  it("新旧対照表は改正月を下の行へ引き継ぎ、品目名だけの変更を見分ける", () => {
    const { changes, skippedSheets } = parseBrandChanges([
      {
        name: "2026年",
        rows: [
          ["2026年に改正した基本銘柄の新旧対照表"],
          ["銘柄    符号", "品　目", "新基本銘柄", "旧基本銘柄", "単位", "改正月"],
          [1303, "牛乳", "紙パック入り（１，０００ｍＬ入り）", "牛乳，店頭売り，紙容器入り（１，０００ｍＬ入り）", "１本", "１月"],
          [1923, "コーヒー飲料", "ペットボトル入り", "ペットボトル入り", "１０００ｍＬ", ""],
          [1311, "粉ミルク", "缶入り（７８０ｇ入り）", "缶入り（８００ｇ入り）", "１缶", "４月"],
          [1471, "豆腐", "木綿豆腐，並", "木綿豆腐，並", "１００ｇ\n↓\n１ｋｇ\n", ""],
        ],
      },
      { name: "説明", rows: [["なにもない"]] },
    ]);
    expect(skippedSheets).toEqual(["説明"]);
    expect(changes.map((change) => [change.code, change.ym, change.nameOnly])).toEqual([
      ["01303", 202601, false],
      ["01311", 202604, false],
      ["01471", 202604, false],
      ["01923", 202601, true],
    ]);
  });

  it("調査品目及び基本銘柄の一覧を読む", () => {
    const result = parseItemList([
      ["調 査 品 目 及 び 基 本 銘 柄"],
      ["", "", "", "", "", "", "", "", "", "", "", "", "2026年12月調査"],
      ["符号", "品        名", "銘                 柄", " ", " ", "単位"],
      ["", "", "", "［細部指定］", "［調  査  月］", ""],
      [1303, "牛乳", "紙パック入り（１，０００ｍＬ入り）", "", "", "１本"],
    ]);
    expect(result.asOfYm).toBe(202612);
    expect(result.specs).toEqual([
      { code: "01303", name: "牛乳", brand: "紙パック入り（１，０００ｍＬ入り）", detail: "", surveyMonths: "", unit: "１本" },
    ]);
  });

  it("銘柄符号を e-Stat のコードの形にする", () => {
    expect(brandCodeToEStat(1303)).toBe("01303");
    expect(brandCodeToEStat("９９６２")).toBe("09962");
    expect(brandCodeToEStat("")).toBeNull();
  });

  it("結果ページから最新の銘柄一覧のファイルを選ぶ", () => {
    expect(
      latestItemListUrl('<a href="/data/kouri/doukou/zuhyou/202611.xlsx">11月</a><a href="/data/kouri/doukou/zuhyou/202612.xlsx">12月</a><a href="/data/kouri/doukou/zuhyou/200001.xls">')
    ).toBe("https://www.stat.go.jp/data/kouri/doukou/zuhyou/202612.xlsx");
  });
});

describe("調査条件の切り替わり", () => {
  it("銘柄の改正と表章単位の変更を集め、品目名だけの変更は含めない", () => {
    const item = parseItemName("03186", "3186 火災・地震保険料(地震保険)【表章単位：割合　※2024年12月までは円単位】");
    const breaks = conditionBreaks(item, [
      { code: "03186", ym: 202501, itemName: "", newBrand: "保険料率", oldBrand: "保険料", unit: "", nameOnly: false },
      { code: "03186", ym: 202601, itemName: "", newBrand: "同じ", oldBrand: "同じ", unit: "", nameOnly: true },
      { code: "01303", ym: 202601, itemName: "", newBrand: "a", oldBrand: "b", unit: "", nameOnly: false },
    ]);
    expect(breaks.map((item) => item.ym)).toEqual([202501, 202501]);
  });

  it("銘柄が同じでも、表示単位の変更は区切りにする（前の形で保存した資料でも）", () => {
    const tofu = parseItemName("01471", "1471 豆腐");
    const breaks = conditionBreaks(tofu, [
      { code: "01471", ym: 201401, itemName: "豆腐", newBrand: "木綿豆腐，並", oldBrand: "木綿豆腐，並", unit: "１００ｇ\n↓\n１ｋｇ\n", nameOnly: true },
    ]);
    expect(breaks).toHaveLength(1);
    expect(breaks[0].reason).toContain("表示単位の変更");
  });
});

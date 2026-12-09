import { describe, expect, it } from "vitest";
import { findCiPrefix } from "./source";

describe("findCiPrefix", () => {
  it("公開ページに載っている Excel の頭の4けたを読む", () => {
    const html = '<a href="1207ci.xlsx">CI</a><a href="1207ci1.xlsx">先行</a><a href="1207ci_cont1.xlsx">寄与度</a>';
    expect(findCiPrefix(html)).toBe("1207");
    expect(findCiPrefix('<a href="/jp/stat/di/0108ci.xlsx">')).toBe("0108");
  });
  it("見つからなければ null", () => {
    expect(findCiPrefix('<a href="1207ci1.xlsx">')).toBeNull();
  });
});

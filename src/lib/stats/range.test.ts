import { describe, expect, it } from "vitest";
import { availableRanges, longRangeStart } from "./range";

describe("longRangeStart / availableRanges", () => {
  it("最新月を含めた n 年分", () => {
    expect(longRangeStart(202610, "1y")).toBe(202511);
    expect(longRangeStart(202610, "10y")).toBe(201611);
    expect(longRangeStart(202610, "all")).toBe(0);
  });
  it("データより長い期間は選べない", () => {
    expect(availableRanges(202409, 202610).map((r) => r.id)).toEqual(["1y", "all"]);
    expect(availableRanges(195301, 202610).map((r) => r.id)).toEqual(["1y", "3y", "5y", "10y", "20y", "all"]);
  });
});

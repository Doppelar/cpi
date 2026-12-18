"use client";

import { toCsv } from "@/lib/chingin/chart-data";

/** 表の数字を CSV で保存する（Excel で開けるよう BOM をつける） */
export function CsvButton({
  filename,
  headers,
  rows,
  notes,
}: {
  filename: string;
  headers: string[];
  rows: (string | number | null)[][];
  /** 表のあとに空行をはさんで書く出典・単位などの行 */
  notes?: (string | number | null)[][];
}) {
  return (
    <button
      type="button"
      className="rounded-full border border-line px-3 py-1 text-xs text-ink-2 hover:text-ink"
      onClick={() => {
        const blob = new Blob(["﻿", toCsv(headers, notes?.length ? [...rows, [], ...notes] : rows)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
      }}
    >
      CSVで保存
    </button>
  );
}

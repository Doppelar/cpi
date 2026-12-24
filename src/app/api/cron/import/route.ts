import { revalidateTag } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";
import { AREA_IDS } from "@/lib/cpi/areas";
import { importArea } from "@/lib/cpi/import";
import { CPI_CACHE_TAG } from "@/lib/cpi/queries";
import { importChingin } from "@/lib/chingin/import";
import { importLongSeries } from "@/lib/chingin/long-import";
import { importKakei } from "@/lib/kakei/import";
import { importGdp } from "@/lib/gdp/import";
import { importKinyu } from "@/lib/kinyu/import";
import { importKoyou } from "@/lib/koyou/import";
import { importMinWage } from "@/lib/minwage/import";
import { KAKEI_CACHE_TAG } from "@/lib/kakei/queries";
import { importKeiki } from "@/lib/keiki/import";
import { KEIKI_CACHE_TAG } from "@/lib/keiki/queries";
import { STATS_CACHE_TAG } from "@/lib/stats/queries";
import { importRetail } from "@/lib/retail/import";
import { RETAIL_CACHE_TAG } from "@/lib/retail/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * 総務省の消費者物価指数（CSV）・家計調査（Excel）と、内閣府の景気動向指数（Excel）を取り込む（Vercel Cron が毎日呼ぶ）。
 * Authorization: Bearer <CRON_SECRET> が必要。?force=1 で変化がなくても取り込む。
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const force = request.nextUrl.searchParams.get("force") === "1";
  // どれか1つが失敗しても、ほかの取り込みは続ける（失敗は最後に 500 で知らせる）
  const errors: Record<string, string> = {};
  const attempt = async <T,>(name: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (error) {
      console.error(`${name} の取り込みに失敗しました`, error);
      errors[name] = error instanceof Error ? error.message : String(error);
      return null;
    }
  };
  const results = [];
  for (const area of AREA_IDS) {
    results.push(await attempt(`cpi:${area}`, () => importArea(area, { force })));
  }
  if (results.some((result) => result?.status === "imported")) {
    revalidateTag(CPI_CACHE_TAG);
  }
  const keiki = await attempt("keiki", () => importKeiki({ force }));
  if (keiki && (keiki.status === "imported" || keiki.judgmentsAdded > 0)) {
    revalidateTag(KEIKI_CACHE_TAG);
  }
  const kakei = await attempt("kakei", () => importKakei({ force }));
  if (kakei?.status === "imported") {
    revalidateTag(KAKEI_CACHE_TAG);
  }
  const chingin = await attempt("chingin", () => importChingin({ force }));
  const chinginLong = await attempt("chinginLong", () => importLongSeries({ force }));
  const minwage = await attempt("minwage", () => importMinWage({ force }));
  const koyou = await attempt("koyou", () => importKoyou({ force }));
  const gdp = await attempt("gdp", () => importGdp({ force }));
  const kinyu = await attempt("kinyu", () => importKinyu({ force }));
  if ([chingin, chinginLong, minwage, koyou, gdp, kinyu].some((result) => result?.status === "imported")) {
    revalidateTag(STATS_CACHE_TAG);
  }
  const retail = await attempt("retail", () => importRetail({ force }));
  if (retail?.status === "imported") {
    revalidateTag(RETAIL_CACHE_TAG);
  }
  const failed = Object.keys(errors).length > 0;
  return NextResponse.json({ results, keiki, kakei, chingin, chinginLong, minwage, koyou, gdp, kinyu, retail, errors }, { status: failed ? 500 : 200 });
}

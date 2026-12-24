import type { Metadata } from "next";
import { KouriDashboard } from "@/components/kouri-dashboard";
import type { KouriQuery } from "@/components/kouri-explorer";

export const metadata: Metadata = {
  title: "品目別の小売価格（都市別）",
  description:
    "総務省「小売物価統計調査」の主要品目の都市別小売価格を、グラフでわかりやすく。卵・牛乳・パン・ガソリンなどの税込価格の推移を都市ごとに比べ、最新月の都市別の順位と前年同月比を確認できます。",
};

export default async function KouriPage({ searchParams }: { searchParams: Promise<KouriQuery> }) {
  const query = await searchParams;
  const pick = (value: unknown) => (typeof value === "string" ? value : undefined);
  return <KouriDashboard query={{ item: pick(query.item), areas: pick(query.areas), range: pick(query.range) }} />;
}

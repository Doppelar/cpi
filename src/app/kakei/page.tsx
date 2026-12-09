import type { Metadata } from "next";
import { KakeiDashboard } from "@/components/kakei-dashboard";

export const metadata: Metadata = {
  title: "生活費（家計調査）",
  description:
    "総務省統計局の家計調査を、グラフでわかりやすく。1世帯あたりの消費支出、物価の上がり分を除いた実質の増え方、食料・光熱費など費目別の支出、働く世帯の収入と手取りを確認できます。",
};

export default async function KakeiPage({
  searchParams,
}: {
  searchParams: Promise<{ ym?: string }>;
}) {
  const { ym } = await searchParams;
  return <KakeiDashboard requestedYm={ym} />;
}

import type { Metadata } from "next";
import { ChinginDashboard } from "@/components/chingin-dashboard";

export const metadata: Metadata = {
  title: "賃金・労働時間（毎月勤労統計）",
  description:
    "厚生労働省「毎月勤労統計調査」の名目賃金・実質賃金・労働時間を、グラフと産業別の表で分かりやすく見られます。",
};

// データベースから読むので、ビルド時には作らず、アクセス時に作る（結果は1時間キャッシュ）
export const dynamic = "force-dynamic";

export default function ChinginPage() {
  return <ChinginDashboard />;
}

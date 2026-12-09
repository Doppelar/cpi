import type { Metadata } from "next";
import { MinWageDashboard } from "@/components/minwage-dashboard";

export const metadata: Metadata = {
  title: "最低賃金（都道府県別）",
  description:
    "厚生労働省の地域別最低賃金を、47都道府県のランキングと平成14年度からの推移で比べられます。全国加重平均額や引き上げ額も確認できます。",
};

// データベースから読むので、ビルド時には作らず、アクセス時に作る（結果は1時間キャッシュ）
export const dynamic = "force-dynamic";

export default function MinWagePage() {
  return <MinWageDashboard />;
}

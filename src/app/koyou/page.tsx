import type { Metadata } from "next";
import { KoyouDashboard } from "@/components/koyou-dashboard";

export const metadata: Metadata = {
  title: "雇用（失業率・求人倍率）",
  description:
    "完全失業率・有効求人倍率・就業者数・正規と非正規の人数を、1953年からの長期のグラフと都道府県別のランキングで見られます。",
};

export const dynamic = "force-dynamic";

export default function KoyouPage() {
  return <KoyouDashboard />;
}

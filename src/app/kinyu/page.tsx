import type { Metadata } from "next";
import { KinyuDashboard } from "@/components/kinyu-dashboard";

export const metadata: Metadata = {
  title: "金利・為替・マネー",
  description:
    "ドル円、実質実効為替レート、長期金利（10年国債利回り）、短期金利、マネタリーベース・マネーストックを、日本銀行と財務省のデータでグラフにしています。",
};

export const dynamic = "force-dynamic";

export default function KinyuPage() {
  return <KinyuDashboard />;
}

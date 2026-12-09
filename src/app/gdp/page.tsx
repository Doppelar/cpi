import type { Metadata } from "next";
import { GdpDashboard } from "@/components/gdp-dashboard";

export const metadata: Metadata = {
  title: "GDP（国内総生産）",
  description:
    "内閣府の四半期別GDP速報から、実質・名目GDP、成長率（前期比・年率）、個人消費や設備投資などの寄与度、GDPデフレーターを1994年からのグラフで見られます。",
};

export const dynamic = "force-dynamic";

export default function GdpPage() {
  return <GdpDashboard />;
}

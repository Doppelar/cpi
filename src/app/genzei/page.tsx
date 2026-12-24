import type { Metadata } from "next";
import { GenzeiDashboard } from "@/components/genzei-dashboard";
import type { GenzeiQuery } from "@/components/genzei-explorer";

export const metadata: Metadata = {
  title: "減税の反映チェック（小売物価統計）",
  description:
    "消費税の減税が税込価格の値下がりにどれだけ反映されたかを、総務省「小売物価統計調査」の都市別・品目別価格で確かめられます。実施日・税率・基準期間を設定して、全額反映した場合の価格と実際の価格を比べます。",
};

export default async function GenzeiPage({ searchParams }: { searchParams: Promise<GenzeiQuery> }) {
  const query = await searchParams;
  const pick = (value: unknown) => (typeof value === "string" ? value : undefined);
  return (
    <GenzeiDashboard
      query={{
        item: pick(query.item),
        area: pick(query.area),
        d: pick(query.d),
        rb: pick(query.rb),
        ra: pick(query.ra),
        t: pick(query.t),
        bf: pick(query.bf),
        bt: pick(query.bt),
        cm: pick(query.cm),
        from: pick(query.from),
        to: pick(query.to),
      }}
    />
  );
}

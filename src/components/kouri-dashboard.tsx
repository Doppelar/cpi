import { conditionBreaks } from "@/lib/retail/conditions";
import { getRetailDocuments, getRetailItemAllAreas, getRetailMeta } from "@/lib/retail/queries";
import { RETAIL_BRAND_CHANGES_URL, RETAIL_DBVIEW_URL } from "@/lib/retail/source";
import { latestYmOf, median, parseAreaList, rankAreas } from "@/lib/retail/view";
import { FeedbackLink } from "./feedback-link";
import { KouriExplorer, type KouriQuery } from "./kouri-explorer";

/** 最初に開いたときの品目と都市（画面の初期値。名前でメタ情報から探す） */
const DEFAULT_ITEM = "01341";
const DEFAULT_AREA_NAMES = ["特別区部", "大阪市", "名古屋市", "札幌市", "福岡市"];

export async function KouriDashboard({ query }: { query: KouriQuery }) {
  let metaResult: Awaited<ReturnType<typeof getRetailMeta>>;
  try {
    metaResult = await getRetailMeta();
  } catch (error) {
    console.error("小売物価のメタ情報を読めませんでした", error instanceof Error ? error.message : error);
    return (
      <p className="rounded-xl border border-line bg-card p-6 text-ink-2">
        e-Stat から統計表の情報を取得できませんでした。しばらくしてからもう一度ご覧ください（架空の数値は表示しません）。
      </p>
    );
  }
  const { meta, fetchedAt: metaFetchedAt } = metaResult;
  const itemCode = meta.items.some((item) => item.code === query.item)
    ? query.item!
    : meta.items.some((item) => item.code === DEFAULT_ITEM)
      ? DEFAULT_ITEM
      : meta.items[0].code;
  const item = meta.items.find((entry) => entry.code === itemCode)!;
  let selected = parseAreaList(query.areas, meta.areas);
  if (selected.length === 0 && query.areas === undefined) {
    selected = DEFAULT_AREA_NAMES.map((name) => meta.areas.find((area) => area.name === name)?.code).filter(
      (code): code is string => code != null
    );
  }

  const [all, documents] = await Promise.all([getRetailItemAllAreas(meta, itemCode), getRetailDocuments()]);
  const changes = documents.brandChanges?.data.changes ?? [];
  const breaks = conditionBreaks(item, changes);
  const latestYm = latestYmOf(all.series);
  const ranking = latestYm ? rankAreas(all.series, meta.areas, latestYm, breaks) : [];
  const spec = documents.itemList?.data.specs.find((entry) => entry.code === itemCode) ?? null;

  return (
    <div className="space-y-8">
      <KouriExplorer
        query={query}
        items={meta.items.map(({ code, number, name, endedYm }) => ({ code, number, name, endedYm }))}
        areas={meta.areas}
        itemCode={itemCode}
        selectedAreas={selected}
        selectedSeries={selected.map((code) => ({ code, points: all.series[code] ?? [] }))}
        latestYm={latestYm}
        ranking={ranking}
        median={median(ranking.map((row) => row.value))}
        breaks={breaks}
        brandChanges={changes.filter((change) => change.code === itemCode && !change.nameOnly).map(({ ym, oldBrand, newBrand }) => ({ ym, oldBrand, newBrand }))}
        spec={spec}
        source={{
          statName: meta.statName,
          statisticsName: meta.statisticsName,
          title: meta.title,
          statsDataId: meta.statsDataId,
          openDate: meta.openDate,
          updatedDate: meta.updatedDate,
          metaFetchedAt,
          seriesFetchedAt: all.fetchedAt,
          dbviewUrl: RETAIL_DBVIEW_URL,
          brandChangesUrl: RETAIL_BRAND_CHANGES_URL,
          itemListUrl: documents.itemList?.sourceUrl ?? null,
        }}
        error={all.error}
        stale={all.stale}
      />
      <FeedbackLink from="/kouri" subject="品目別の小売価格" />
    </div>
  );
}

import { conditionBreaks } from "@/lib/retail/conditions";
import { chainedIndex, isFoodHistoryItem, isFoodTargetItem, overallWindowStart } from "@/lib/retail/overall";
import { FOOD_CUT } from "@/lib/retail/policy";
import { getFoodData, getRegionalData, getRetailDocuments, getRetailMeta, getRetailSeries } from "@/lib/retail/queries";
import { CAPITAL_TILES, nationalChange, REGIONAL_SPANS, type RegionalSpan, regionalMonths, regionChange } from "@/lib/retail/regional";
import { addMonths } from "@/lib/retail/reflection";
import { RETAIL_BRAND_CHANGES_URL, RETAIL_DBVIEW_URL, RETAIL_RESULT_PAGE_URL } from "@/lib/retail/source";
import { FeedbackLink } from "./feedback-link";
import { GenzeiExplorer, type GenzeiQuery } from "./genzei-explorer";
import type { RegionalView } from "./genzei-regional";

/** 最初に開いたときの都市・品目（画面の初期値。データではない） */
const DEFAULT_AREA = "13100";
const DEFAULT_ITEM = "01303";

export async function GenzeiDashboard({ query }: { query: GenzeiQuery }) {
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
  const areaCode = meta.areas.some((area) => area.code === query.area) ? query.area! : DEFAULT_AREA;
  const itemCode = meta.items.some((item) => item.code === query.item)
    ? query.item!
    : meta.items.some((item) => item.code === DEFAULT_ITEM)
      ? DEFAULT_ITEM
      : meta.items[0].code;
  const item = meta.items.find((entry) => entry.code === itemCode)!;
  const area = meta.areas.find((entry) => entry.code === areaCode) ?? meta.areas[0];

  const targets = meta.items.filter(isFoodTargetItem);
  const historyItems = meta.items.filter(isFoodHistoryItem);
  const latestYm = meta.times[meta.times.length - 1].ym;
  const windowStart = overallWindowStart(latestYm, FOOD_CUT.effectiveDate);
  const capitals = CAPITAL_TILES.filter((tile) => meta.areas.some((entry) => entry.code === tile.area));
  const [series, documents, food, regional] = await Promise.all([
    getRetailSeries(meta, itemCode, area.code),
    getRetailDocuments(),
    getFoodData(
      meta,
      area.code,
      historyItems.map((entry) => entry.code)
    ),
    getRegionalData(
      meta,
      historyItems.map((entry) => entry.code),
      capitals.map((tile) => tile.area),
      regionalMonths(latestYm)
    ),
  ]);
  const changes = documents.brandChanges?.data.changes ?? [];
  const breaks = conditionBreaks(item, changes);
  const history = changes.filter((change) => change.code === itemCode);
  const itemBreaks = new Map(historyItems.map((entry) => [entry.code, conditionBreaks(entry, changes)]));
  const areaNames = new Map(meta.areas.map((entry) => [entry.code, entry.name]));
  const regionalViews = Object.fromEntries(
    REGIONAL_SPANS.map((span) => {
      const fromYm = addMonths(latestYm, -12 * span.years);
      const cities = capitals.map((tile) => {
        const byItem = regional.data[tile.area] ?? {};
        const result = regionChange(
          historyItems.map((entry) => ({ points: byItem[entry.code] ?? [], breaks: itemBreaks.get(entry.code) ?? [] })),
          fromYm,
          latestYm
        );
        return {
          ...tile,
          city: areaNames.get(tile.area) ?? tile.pref,
          change: result?.change ?? null,
          items: result?.items ?? 0,
        };
      });
      return [span.id, { fromYm, toYm: latestYm, national: nationalChange(cities.map((city) => (city.change == null ? null : { change: city.change, items: city.items }))), cities }];
    })
  ) as Record<RegionalSpan, RegionalView>;
  const spec = documents.itemList?.data.specs.find((entry) => entry.code === itemCode) ?? null;

  return (
    <div className="space-y-8">
      <GenzeiExplorer
        query={query}
        items={meta.items.map(({ code, number, name, endedYm }) => ({ code, number, name, endedYm }))}
        areas={meta.areas}
        itemCode={itemCode}
        areaCode={area.code}
        points={series.points}
        breaks={breaks}
        brandHistory={history}
        spec={spec}
        itemListAsOf={documents.itemList?.data.asOfYm ?? null}
        brandDocAvailable={documents.brandChanges != null}
        source={{
          statName: meta.statName,
          statisticsName: meta.statisticsName,
          title: meta.title,
          statsDataId: meta.statsDataId,
          openDate: meta.openDate,
          updatedDate: meta.updatedDate,
          priceUnit: meta.priceUnit,
          metaFetchedAt,
          seriesFetchedAt: series.fetchedAt,
          overallFetchedAt: food.fetchedAt,
          regionalFetchedAt: regional.fetchedAt,
          brandFetchedAt: documents.brandChanges?.fetchedAt ?? null,
          itemListUrl: documents.itemList?.sourceUrl ?? null,
          dbviewUrl: RETAIL_DBVIEW_URL,
          resultPageUrl: RETAIL_RESULT_PAGE_URL,
          brandChangesUrl: RETAIL_BRAND_CHANGES_URL,
        }}
        overallItems={targets.map((target) => ({
          code: target.code,
          name: target.name,
          points: (food.data[target.code] ?? []).filter((point) => point.ym >= windowStart),
          breaks: conditionBreaks(target, changes),
        }))}
        historyIndex={chainedIndex(
          historyItems.map((entry) => ({ points: food.data[entry.code] ?? [], breaks: conditionBreaks(entry, changes) }))
        )}
        regionalViews={regionalViews}
        regionalError={regional.error}
        regionalStale={regional.stale}
        overallError={food.error}
        overallStale={food.stale}
        seriesError={series.error}
        seriesStale={series.stale}
      />
      <FeedbackLink from="/genzei" subject="減税の反映チェック" />
    </div>
  );
}

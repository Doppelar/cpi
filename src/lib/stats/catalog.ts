/**
 * 指標のデータカタログ。stat_values に入る指標は、ここに必ず定義する。
 * 「何の数字か・どこから取ったか・どう更新されるか」をページと管理の両方で使う。
 */
export type Frequency = "monthly" | "quarterly" | "annual";
export type ValueKind = "index" | "yoy" | "amount" | "hours" | "rate" | "level";

export type Indicator = {
  id: string;
  name: string;
  category: "prices" | "household" | "wages" | "labor" | "gdp" | "finance" | "fiscal" | "population";
  unit: string;
  kind: ValueKind;
  frequency: Frequency;
  /** 名目・実質の区別（どちらでもないものは null） */
  real: boolean | null;
  seasonallyAdjusted: boolean;
  /** 指数の基準年（指数のときだけ） */
  baseYear?: number;
  source: string;
  sourceUrl: string;
  /** 統計表の名前（e-Stat の表IDがある場合はそれも） */
  table: string;
  update: string;
  definition: string;
};

const MAIKIN = {
  category: "wages" as const,
  frequency: "monthly" as const,
  seasonallyAdjusted: false,
  source: "厚生労働省「毎月勤労統計調査」（全国調査、事業所規模5人以上）",
  sourceUrl: "https://www.mhlw.go.jp/toukei/list/30-1a.html",
  update: "毎月上旬に前々月分の速報、下旬に前々月分の確報（速報値は確報で置き換える）",
};

type Worker = { key: string; label: string };
export const MAIKIN_WORKERS: readonly Worker[] = [
  { key: "all", label: "就業形態計" },
  { key: "general", label: "一般労働者（フルタイム）" },
  { key: "part", label: "パートタイム労働者" },
];

export const WAGE_SECTIONS = [
  { key: "total", label: "現金給与総額", note: "きまって支給する給与と、賞与など特別に支払われた給与の合計" },
  { key: "regular", label: "きまって支給する給与", note: "毎月決まって支払われる給与（残業代を含む）" },
  { key: "scheduled", label: "所定内給与", note: "きまって支給する給与から残業代などを除いたもの（基本給に近い）" },
] as const;

export const HOURS_SECTIONS = [
  { key: "total", label: "総実労働時間", note: "所定内労働時間と所定外労働時間の合計" },
  { key: "scheduled", label: "所定内労働時間", note: "就業規則などで決められた労働時間のうち、実際に働いた時間" },
  { key: "overtime", label: "所定外労働時間", note: "残業・休日出勤などの時間" },
] as const;

export type WageSectionKey = (typeof WAGE_SECTIONS)[number]["key"];
export type HoursSectionKey = (typeof HOURS_SECTIONS)[number]["key"];

function maikinIndicators(): Indicator[] {
  const list: Indicator[] = [];
  for (const section of WAGE_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const base = `wage.${section.key}.${worker.key}`;
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push(
        {
          ...MAIKIN, id: `${base}.index`, name: `${section.label}指数${who}`, unit: "2020年=100",
          kind: "index", real: false, baseYear: 2020, table: "時系列表第1表 賃金指数", definition: section.note,
        },
        {
          ...MAIKIN, id: `${base}.yoy`, name: `${section.label}・前年同月比（名目）${who}`, unit: "%",
          kind: "yoy", real: false, table: "時系列表第1表 賃金指数", definition: section.note,
        },
        {
          ...MAIKIN, id: `${base}.real_yoy`, name: `${section.label}・前年同月比（実質）${who}`, unit: "%",
          kind: "yoy", real: true, table: "時系列表第1表 賃金指数",
          definition: `${section.note}。名目賃金指数を消費者物価指数（持家の帰属家賃を除く総合）で割った実質賃金指数の前年同月比`,
        }
      );
    }
  }
  for (const section of HOURS_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const base = `hours.${section.key}.${worker.key}`;
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push(
        {
          ...MAIKIN, category: "labor", id: `${base}.index`, name: `${section.label}指数${who}`, unit: "2020年=100",
          kind: "index", real: null, baseYear: 2020, table: "時系列表第2表 労働時間指数", definition: section.note,
        },
        {
          ...MAIKIN, category: "labor", id: `${base}.yoy`, name: `${section.label}・前年同月比${who}`, unit: "%",
          kind: "yoy", real: null, table: "時系列表第2表 労働時間指数", definition: section.note,
        }
      );
    }
  }
  for (const section of WAGE_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push({
        ...MAIKIN, id: `wage.${section.key}.${worker.key}.amount`, name: `${section.label}（1人1か月平均）${who}`,
        unit: "円", kind: "amount", real: false, table: "第1表 月間現金給与額", definition: section.note,
      });
    }
  }
  for (const section of HOURS_SECTIONS) {
    for (const worker of MAIKIN_WORKERS) {
      const who = worker.key === "all" ? "" : `（${worker.label}）`;
      list.push({
        ...MAIKIN, category: "labor", id: `hours.${section.key}.${worker.key}.amount`,
        name: `${section.label}（1人1か月平均）${who}`, unit: "時間", kind: "hours", real: null,
        table: "第2表 月間実労働時間及び出勤日数", definition: section.note,
      });
    }
  }
  return list;
}

const MINWAGE = {
  category: "wages" as const,
  frequency: "annual" as const,
  real: false,
  seasonallyAdjusted: false,
  source: "厚生労働省「地域別最低賃金の全国一覧」",
  sourceUrl: "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/",
  table: "平成14年度から令和8年度までの地域別最低賃金改定状況",
  update: "毎年度の改定（多くは10月ごろ発効）ごと。期間は年度（FY2026 = 令和8年度）",
};

const minwageIndicators: Indicator[] = [
  {
    ...MINWAGE, id: "minwage.amount", name: "地域別最低賃金（時間額）", unit: "円", kind: "level",
    definition: "都道府県ごとに決められた、使用者が支払わなければならない最低の時給。内訳（dimension）は都道府県コード",
  },
  {
    ...MINWAGE, id: "minwage.effective", name: "地域別最低賃金の発効日", unit: "YYYYMMDD", kind: "level",
    definition: "その年度の最低賃金が効力を持ち始めた日",
  },
  {
    ...MINWAGE, id: "minwage.national_weighted", name: "全国加重平均額（公表値）", unit: "円", kind: "level",
    definition: "厚生労働省が公表する、都道府県の最低賃金を労働者数で重みづけした全国平均",
  },
];

const LFS = {
  category: "labor" as const,
  frequency: "monthly" as const,
  real: null,
  seasonallyAdjusted: true,
  source: "総務省統計局「労働力調査（基本集計）」長期時系列データ",
  sourceUrl: "https://www.stat.go.jp/data/roudou/longtime/03roudou.html",
  update: "毎月末ごろに前月分。季節調整値は毎年1月分の公表時に過去にさかのぼって改定される",
};
const JOBS = {
  category: "labor" as const,
  frequency: "monthly" as const,
  real: null,
  seasonallyAdjusted: true,
  source: "厚生労働省「一般職業紹介状況（職業安定業務統計）」",
  sourceUrl: "https://www.mhlw.go.jp/toukei/list/114-1.html",
  update: "毎月末ごろに前月分。季節調整値は毎年1月分の公表時に改定される",
};

/** 内訳（dimension）は "" が男女計、"male"・"female" が男女別 */
const laborIndicators: Indicator[] = [
  { ...LFS, id: "labor.labourForce", name: "労働力人口", unit: "万人", kind: "level", table: "長期時系列表1 a-1", definition: "15歳以上で、働いている人と、仕事を探している人の合計" },
  { ...LFS, id: "labor.employed", name: "就業者", unit: "万人", kind: "level", table: "長期時系列表1 a-1", definition: "調査期間中に少しでも収入になる仕事をした人（休業者を含む）" },
  { ...LFS, id: "labor.employees", name: "雇用者", unit: "万人", kind: "level", table: "長期時系列表1 a-1", definition: "会社や団体などに雇われている人（役員を含む）" },
  { ...LFS, id: "labor.unemployed", name: "完全失業者", unit: "万人", kind: "level", table: "長期時系列表1 a-1", definition: "仕事がなく、仕事を探していて、すぐに働ける人" },
  { ...LFS, id: "labor.notInLabourForce", name: "非労働力人口", unit: "万人", kind: "level", table: "長期時系列表1 a-1", definition: "15歳以上で、働いておらず仕事も探していない人（学生・家事・高齢者など）" },
  { ...LFS, id: "labor.unemploymentRate", name: "完全失業率", unit: "%", kind: "rate", table: "長期時系列表1 a-1", definition: "労働力人口に占める完全失業者の割合" },
  { ...LFS, id: "labor.regular", name: "正規の職員・従業員", unit: "万人", kind: "level", table: "長期時系列表1 a-4", definition: "勤め先で「正規の職員・従業員」と呼ばれている人（役員を除く雇用者）" },
  { ...LFS, id: "labor.nonRegular", name: "非正規の職員・従業員", unit: "万人", kind: "level", table: "長期時系列表1 a-4", definition: "パート・アルバイト・派遣社員・契約社員・嘱託など" },
  { ...JOBS, id: "labor.jobsRatio", name: "有効求人倍率", unit: "倍", kind: "rate", table: "第3表・第11表（季節調整値、パートタイムを含む一般）", definition: "ハローワークの有効求人数を有効求職者数で割ったもの。内訳は都道府県コード（受理地別）" },
  { ...JOBS, id: "labor.newJobsRatio", name: "新規求人倍率", unit: "倍", kind: "rate", table: "第2表（季節調整値、パートタイムを含む一般）", definition: "その月の新規求人数を新規求職申込件数で割ったもの" },
];

const QE = {
  category: "gdp" as const,
  frequency: "quarterly" as const,
  source: "内閣府経済社会総合研究所「四半期別GDP速報」",
  sourceUrl: "https://www.esri.cao.go.jp/jp/sna/sokuhou/sokuhou_top.html",
  update: "四半期ごとに1次速報と2次速報。季節調整は毎回かけ直すため、1994年までさかのぼって改定される。期間は 2026Q3 = 2026年7-9月期",
};
const QE_NOTE = "内訳（dimension）は需要項目（\"\" は国内総生産、consumption・capex・netExports など）";

const gdpIndicators: Indicator[] = [
  { ...QE, id: "gdp.nominal", name: "名目GDP（季節調整値・年率換算）", unit: "10億円", kind: "level", real: false, seasonallyAdjusted: true, table: "名目季節調整系列（gaku-mk）", definition: `その期の値を1年分に換算した額。${QE_NOTE}` },
  { ...QE, id: "gdp.real", name: "実質GDP（季節調整値・年率換算）", unit: "10億円（2020暦年連鎖価格）", kind: "level", real: true, seasonallyAdjusted: true, table: "実質季節調整系列（gaku-jk）", definition: `物価の動きを除いた額。${QE_NOTE}` },
  { ...QE, id: "gdp.real_qoq", name: "実質GDP成長率（前期比）", unit: "%", kind: "rate", real: true, seasonallyAdjusted: true, table: "実質季節調整系列 前期比（ritu-jk）", definition: QE_NOTE },
  { ...QE, id: "gdp.real_annualized", name: "実質GDP成長率（前期比年率）", unit: "%", kind: "rate", real: true, seasonallyAdjusted: true, table: "実質季節調整系列 年率（nritu-jk）", definition: `前期比のペースが1年続いた場合の伸び（(当期÷前期)の4乗−1）。${QE_NOTE}` },
  { ...QE, id: "gdp.contrib", name: "実質GDP成長率への寄与度（前期比）", unit: "%ポイント", kind: "rate", real: true, seasonallyAdjusted: true, table: "実質季節調整系列 寄与度（kiyo-jk）", definition: `前期比の伸びのうち、それぞれの需要項目が押し上げ・押し下げた分。${QE_NOTE}` },
  { ...QE, id: "gdp.real_yoy", name: "実質GDP（前年同期比）", unit: "%", kind: "yoy", real: true, seasonallyAdjusted: false, table: "実質原系列 前年同期比（ritu-jg）", definition: QE_NOTE },
  { ...QE, id: "gdp.nominal_yoy", name: "名目GDP（前年同期比）", unit: "%", kind: "yoy", real: false, seasonallyAdjusted: false, table: "名目原系列 前年同期比（ritu-mg）", definition: QE_NOTE },
  { ...QE, id: "gdp.deflator_yoy", name: "GDPデフレーター（前年同期比）", unit: "%", kind: "yoy", real: null, seasonallyAdjusted: false, table: "四半期デフレーター原系列 前年同期比（rdef-qg）", definition: `名目GDP÷実質GDPで表される、国内で生産されたもの全体の物価の動き。${QE_NOTE}` },
];

const BOJ = {
  category: "finance" as const,
  real: null,
  seasonallyAdjusted: false,
  source: "日本銀行「時系列統計データ」",
  sourceUrl: "https://www.stat-search.boj.or.jp/",
  update: "日次の系列は毎営業日、月次の系列は翌月上旬〜中旬",
};
const MOF_JGB = {
  category: "finance" as const,
  real: null,
  seasonallyAdjusted: false,
  source: "財務省「国債金利情報」",
  sourceUrl: "https://www.mof.go.jp/jgbs/reference/interest_rate/index.htm",
  table: "国債金利情報（jgbcm_all.csv）",
  update: "毎営業日",
};

const financeIndicators: Indicator[] = [
  { ...BOJ, id: "fin.call_rate", name: "無担保コール翌日物金利（月平均）", unit: "%", kind: "rate", frequency: "monthly", table: "FM01 STRDCLUCON の日次の平均値をこのサイトで月平均", definition: "銀行どうしが翌日まで無担保でお金を貸し借りするときの金利。日本銀行の金融政策の誘導目標になっている" },
  { ...BOJ, id: "fin.call_rate_daily", name: "無担保コール翌日物金利（日次）", unit: "%", kind: "rate", frequency: "monthly", table: "FM01 STRDCLUCON（平均値）", definition: "期間は日付（2026-12-07）。直近2年分だけ保存" },
  { ...BOJ, id: "fin.base_rate", name: "基準割引率および基準貸付利率", unit: "%", kind: "rate", frequency: "monthly", table: "IR01 MADR1M", definition: "日本銀行が金融機関にお金を貸すときの金利（補完貸付の金利）" },
  { ...BOJ, id: "fin.usdjpy", name: "ドル円（東京市場17時、月中平均）", unit: "円/ドル", kind: "level", frequency: "monthly", table: "FM08 FXERM07", definition: "1ドルが何円か。数字が大きいほど円安" },
  { ...BOJ, id: "fin.usdjpy_daily", name: "ドル円（東京市場17時、日次）", unit: "円/ドル", kind: "level", frequency: "monthly", table: "FM08 FXERD04", definition: "期間は日付。直近2年分だけ保存" },
  { ...BOJ, id: "fin.reer", name: "実質実効為替レート指数", unit: "2020年=100", kind: "index", frequency: "monthly", baseYear: 2020, table: "FM09 FX180110002", definition: "相手国との物価の違いと貿易量を考えた、円の総合的な実力。数字が小さいほど円の購買力が弱い（円安）" },
  { ...BOJ, id: "fin.monetary_base", name: "マネタリーベース（平均残高）", unit: "億円", kind: "level", frequency: "monthly", table: "MD01 MABS1AN11", definition: "日本銀行が供給するお金（お札・硬貨・日銀当座預金）の量" },
  { ...BOJ, id: "fin.monetary_base_yoy", name: "マネタリーベース（前年比）", unit: "%", kind: "yoy", frequency: "monthly", table: "MD01 MABS1AN11@", definition: "マネタリーベース平均残高の前年同月比" },
  { ...BOJ, id: "fin.m2_yoy", name: "マネーストックM2（前年比）", unit: "%", kind: "yoy", frequency: "monthly", table: "MD02 MAM1YAM2M2MO", definition: "世の中に出回っているお金（現金と国内銀行などの預金）の量の前年同月比。2004年3月以前はマネーサプライ" },
  { ...BOJ, id: "fin.m3_yoy", name: "マネーストックM3（前年比）", unit: "%", kind: "yoy", frequency: "monthly", table: "MD02 MAM1YAM3M3MO", definition: "M2にゆうちょ銀行などの預金も加えた量の前年同月比" },
  { ...BOJ, id: "fin.m2", name: "マネーストックM2（平均残高）", unit: "億円", kind: "level", frequency: "monthly", table: "MD02 MAM1NAM2M2MO", definition: "現金通貨と、国内銀行など（ゆうちょ銀行などを除く）の預金の合計。2003年4月から" },
  { ...BOJ, id: "fin.m3", name: "マネーストックM3（平均残高）", unit: "億円", kind: "level", frequency: "monthly", table: "MD02 MAM1NAM3M3MO", definition: "現金通貨と、ゆうちょ銀行・信用組合などを含むすべての預金取扱機関の預金の合計。2003年4月から" },
  { ...BOJ, id: "fin.broad_liquidity", name: "広義流動性（平均残高）", unit: "億円", kind: "level", frequency: "monthly", table: "MD02 MAM1NABLBLMO", definition: "M3に、投資信託・国債・金融債など、お金に近い金融資産を加えたもの。2003年4月から" },
  { ...BOJ, id: "fin.cash", name: "現金通貨（平均残高）", unit: "億円", kind: "level", frequency: "monthly", table: "MD02 MAM1NAM3CCMO", definition: "金融機関の外にあるお札と硬貨" },
  { ...BOJ, id: "fin.deposit_money", name: "預金通貨（平均残高）", unit: "億円", kind: "level", frequency: "monthly", table: "MD02 MAM1NAM3DMMO", definition: "普通預金・当座預金など、すぐに引き出せる預金（M3ベース）" },
  { ...BOJ, id: "fin.m2_sa", name: "マネーストックM2（平均残高・季節調整値）", unit: "億円", kind: "level", frequency: "monthly", seasonallyAdjusted: true, table: "MD02 MAM1XAM2M2MO", definition: "貨幣流通速度の計算に使う" },
  { ...BOJ, id: "fin.bank_loans", name: "銀行貸出（総貸出平均残高、銀行計）", unit: "億円", kind: "level", frequency: "monthly", table: "MD13 FAAPOBAL1（貸出・預金動向）", definition: "都市銀行・地方銀行などの国内銀行が、企業・個人・地方公共団体などに貸しているお金の月中平均残高。1991年7月から" },
  { ...BOJ, id: "fin.bank_loans_yoy", name: "銀行貸出（総貸出平均残高、前年比）", unit: "%", kind: "yoy", frequency: "monthly", table: "MD13 FAAPOBAL1@（貸出・預金動向）", definition: "銀行の総貸出平均残高の前年同月比" },
  { ...BOJ, id: "fin.listed_equity", name: "上場株式の時価（資金循環統計、全部門の発行残高）", unit: "億円", kind: "level", frequency: "quarterly", table: "FF FOF_FFAS700L331（資金循環統計 負債・上場株式／合計／ストック）", update: "四半期ごと（四半期末の約2か月半後）", definition: "国内の企業・金融機関が発行している上場株式の、四半期末の時価の合計。株式時価総額に近い値。1997年10-12月期から" },
  { ...BOJ, id: "fin.m3_sa", name: "マネーストックM3（平均残高・季節調整値）", unit: "億円", kind: "level", frequency: "monthly", seasonallyAdjusted: true, table: "MD02 MAM1XAM3M3MO", definition: "貨幣流通速度の計算に使う" },
  { ...MOF_JGB, id: "fin.jgb", name: "国債利回り（月平均）", unit: "%", kind: "rate", frequency: "monthly", definition: "内訳は年限（2y・10y・30y）。日次の値をこのサイトで月平均した" },
  { ...MOF_JGB, id: "fin.jgb_daily", name: "国債利回り（日次）", unit: "%", kind: "rate", frequency: "monthly", definition: "期間は日付。内訳は年限。直近2年分だけ保存" },
];

/** 毎月勤労統計調査の長期時系列表・累積データ（e-Stat）と、消費者物価指数の長期時系列（e-Stat）からだけ入る指標 */
const ESTAT_MAIKIN_LONG = "https://www.e-stat.go.jp/stat-search/files?page=1&toukei=00450071&tstat=000001011791&cycle=0&tclass1=000001035519&tclass2=000001144287&layout=datalist&tclass3val=0";
export const CPI_LONG_URL = "https://www.e-stat.go.jp/stat-search/files?page=1&layout=datalist&toukei=00200573&tstat=000001243876&tclass1=000001243880&tclass2val=0&cycle=0&tclass2=000001243881&tclass3=000001243883&tclass4=000001243886&tclass5val=0";
const CPI_LONG = {
  category: "prices" as const,
  frequency: "monthly" as const,
  seasonallyAdjusted: false,
  real: null,
  source: "総務省統計局「消費者物価指数」2025年基準 長期時系列データ（全国）",
  sourceUrl: CPI_LONG_URL,
  update: "毎月下旬に前月分を公表（e-Stat の長期時系列データは公表日に更新）",
};
const longIndicators: Indicator[] = [
  {
    ...MAIKIN, id: "wage.total.all.real_index", name: "実質賃金指数（現金給与総額）", unit: "2020年=100",
    kind: "index", real: true, baseYear: 2020, sourceUrl: ESTAT_MAIKIN_LONG,
    table: "長期時系列表 表番号25-1 実質賃金（現金給与総額）指数－消費者物価指数（持家の帰属家賃を除く総合）による",
    definition: "現金給与総額指数を消費者物価指数（持家の帰属家賃を除く総合、2020年基準）で割ったもの。厚生労働省の公表値",
  },
  {
    ...CPI_LONG, id: "cpi.all.index", name: "消費者物価指数（総合）", unit: "2025年=100", kind: "index", baseYear: 2025,
    table: "中分類指数（月次・年平均）", definition: "全国の消費者物価指数の総合",
  },
  {
    ...CPI_LONG, id: "cpi.all.yoy", name: "消費者物価指数（総合）・前年同月比", unit: "%", kind: "yoy",
    table: "中分類指数 前年同月比・前年比", definition: "全国の消費者物価指数の総合の前年同月比（年は前年比）。総務省の公表値",
  },
  {
    ...CPI_LONG, id: "cpi.ex_imputed.index", name: "消費者物価指数（持家の帰属家賃を除く総合）", unit: "2025年=100", kind: "index", baseYear: 2025,
    table: "中分類指数（月次・年平均）", definition: "実際に支払いが発生しない持家の帰属家賃を除いた総合。毎月勤労統計の実質賃金に使われる系列（ただし実質賃金は2020年基準）",
  },
  {
    ...CPI_LONG, id: "cpi.ex_imputed.yoy", name: "消費者物価指数（持家の帰属家賃を除く総合）・前年同月比", unit: "%", kind: "yoy",
    table: "中分類指数 前年同月比・前年比", definition: "持家の帰属家賃を除く総合の前年同月比（年は前年比）。総務省の公表値",
  },
];

export const INDICATORS: readonly Indicator[] = [...maikinIndicators(), ...longIndicators, ...minwageIndicators, ...laborIndicators, ...gdpIndicators, ...financeIndicators];

const byId = new Map(INDICATORS.map((indicator) => [indicator.id, indicator]));

export function indicator(id: string): Indicator {
  const found = byId.get(id);
  if (!found) throw new Error(`カタログにない指標です: ${id}`);
  return found;
}

export function hasIndicator(id: string): boolean {
  return byId.has(id);
}

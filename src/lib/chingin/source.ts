/** 厚生労働省「毎月勤労統計調査」の公表場所 */
export const MAIKIN_BASE = "https://www.mhlw.go.jp";
export const MAIKIN_LIST_URL = `${MAIKIN_BASE}/toukei/list/30-1a.html`;

export type MaikinRelease = {
  /** 例: "r08" */
  dir: string;
  /** 例: "2610" */
  yymm: string;
  /** p = 速報、r = 確報 */
  kind: "p" | "r";
};

/** 結果の概要ページから、公表済みの速報・確報の一覧を読む（新しい順） */
export function findReleases(html: string): MaikinRelease[] {
  const found = new Map<string, MaikinRelease>();
  for (const match of html.matchAll(/\/toukei\/itiran\/roudou\/monthly\/(r\d{2})\/(\d{4})([pr])\/\2\3\.html/g)) {
    const release = { dir: match[1], yymm: match[2], kind: match[3] as "p" | "r" };
    found.set(`${release.yymm}${release.kind}`, release);
  }
  // 同じ月は確報を先に（確報の方が新しい数字）
  return [...found.values()].sort((a, b) =>
    a.yymm === b.yymm ? (a.kind === "r" ? -1 : 1) : b.yymm.localeCompare(a.yymm)
  );
}

export type MaikinFile = "t01" | "t02" | "c01" | "c02";

export function releaseFileUrl(release: MaikinRelease, file: MaikinFile): string {
  const name = `${release.yymm}${file}${release.kind}`;
  return `${MAIKIN_BASE}/toukei/itiran/roudou/monthly/${release.dir}/${release.yymm}${release.kind}/xls/${name}.xlsx`;
}

export function releasePageUrl(release: MaikinRelease): string {
  return `${MAIKIN_BASE}/toukei/itiran/roudou/monthly/${release.dir}/${release.yymm}${release.kind}/${release.yymm}${release.kind}.html`;
}

/** 1年前の同じ月の速報（初回の取り込みで期間を延ばすのに使う） */
export function yearEarlier(release: MaikinRelease): MaikinRelease {
  const yy = Number(release.yymm.slice(0, 2)) - 1;
  return { dir: `r${String(yy - 18).padStart(2, "0")}`, yymm: `${String(yy).padStart(2, "0")}${release.yymm.slice(2)}`, kind: "p" };
}

/** 都道府県（JIS X 0401 のコード順） */
export const PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県",
  "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
  "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
  "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県",
  "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県",
] as const;

/** "01"〜"47" */
export function prefectureCode(index: number): string {
  return String(index + 1).padStart(2, "0");
}

export function prefectureName(code: string): string {
  return PREFECTURES[Number(code) - 1] ?? code;
}

/** "青　森" "東京" "東京都" "茨　城　" などから都道府県コードを探す */
export function findPrefectureCode(label: string): string | null {
  const text = label.normalize("NFKC").replace(/\s+/g, "");
  if (!text) return null;
  const index = PREFECTURES.findIndex(
    (name) => name === text || (name !== "北海道" && name.replace(/[都府県]$/, "") === text)
  );
  return index >= 0 ? prefectureCode(index) : null;
}

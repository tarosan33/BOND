// このファイルの役割:
// アプリ全体で使う「選択肢」を1箇所にまとめる。
// プロフィール入力・募集投稿の両方から使うので、
// 選択肢を増やしたり減らしたいときは、このファイルだけ直せば全画面に反映される。

// 楽器パートの選択肢。
// 「ギターボーカル」のように兼任するパートも1つの選択肢として用意している
// （「ギター」と「ボーカル」の2つを選ばせると、募集の意図がぼやけるため）。
export const PART_OPTIONS = [
  "ボーカル",
  "ギター",
  "ギターボーカル",
  "ベース",
  "ベースボーカル",
  "ドラム",
  "キーボード",
  "その他",
];

// 1つのパートで募集できる人数の上限（ギターを2人募集する、など）
export const MAX_PART_COUNT = 5;

// 活動の目的。応募する前に「熱量」が分かるようにするための項目。
// 空欄（未設定）の古い投稿もあるので、表示側では未設定を考慮すること。
export const PURPOSE_OPTIONS = [
  "コピーバンド",
  "オリジナル",
  "どちらでも",
];

// 演奏の経験年数。プロフィールで使う。
// 「腕が伝わらない」「経験の合わない相手から連絡が来る」を減らすための項目。
export const EXPERIENCE_OPTIONS = [
  "1年未満",
  "1〜3年",
  "3〜5年",
  "5〜10年",
  "10年以上",
];

// 活動の頻度。ここが合わないと、組んでも続かないことが多い。
export const FREQUENCY_OPTIONS = [
  "月1回程度",
  "月2〜3回",
  "週1回以上",
  "相談して決めたい",
];

// 募集のパート行（同じパートが人数分ある）を、表示用にパートごとへまとめる。
// 例: ギターの行が2つあり、1つが決定済みなら
//     { part: "ギター", total: 2, openCount: 1 } を返す。
// 一覧では、これをもとに「ギター: 募集中（残り1人）」のように表示する。
export function summarizeParts(partRows) {
  const summaryByPart = new Map();

  for (const partRow of partRows ?? []) {
    const current = summaryByPart.get(partRow.part) ?? {
      part: partRow.part,
      total: 0,
      openCount: 0,
    };
    current.total += 1;
    if (partRow.status === "open") current.openCount += 1;
    summaryByPart.set(partRow.part, current);
  }

  return [...summaryByPart.values()];
}

// 音楽ジャンルの選択肢（複数選べる）
export const GENRE_OPTIONS = [
  "ロック",
  "ポップス",
  "パンク",
  "メタル",
  "ブルース",
  "ジャズ",
  "R&B/ソウル",
  "アニソン",
  "V系",
  "その他",
];

// 活動エリアの選択肢。
// 地方ブロックごとに都道府県をまとめてある。
// 画面のプルダウンでは「関東」などの見出しの下に都道府県を並べて表示し、
// 実際にデータベースへ保存するのは「東京都」のような都道府県名ひとつ。
export const AREA_GROUPS = [
  {
    region: "北海道・東北",
    prefectures: [
      "北海道",
      "青森県",
      "岩手県",
      "宮城県",
      "秋田県",
      "山形県",
      "福島県",
    ],
  },
  {
    region: "関東",
    prefectures: [
      "茨城県",
      "栃木県",
      "群馬県",
      "埼玉県",
      "千葉県",
      "東京都",
      "神奈川県",
    ],
  },
  {
    region: "中部",
    prefectures: [
      "新潟県",
      "富山県",
      "石川県",
      "福井県",
      "山梨県",
      "長野県",
      "岐阜県",
      "静岡県",
      "愛知県",
    ],
  },
  {
    region: "近畿",
    prefectures: [
      "三重県",
      "滋賀県",
      "京都府",
      "大阪府",
      "兵庫県",
      "奈良県",
      "和歌山県",
    ],
  },
  {
    region: "中国",
    prefectures: ["鳥取県", "島根県", "岡山県", "広島県", "山口県"],
  },
  {
    region: "四国",
    prefectures: ["徳島県", "香川県", "愛媛県", "高知県"],
  },
  {
    region: "九州・沖縄",
    prefectures: [
      "福岡県",
      "佐賀県",
      "長崎県",
      "熊本県",
      "大分県",
      "宮崎県",
      "鹿児島県",
      "沖縄県",
    ],
  },
];

// 都道府県名から、その県が属する地方ブロック名を調べる。
// 一覧画面で「関東 / 東京都」のように両方を表示するために使う。
export function getRegionByPrefecture(prefecture) {
  const group = AREA_GROUPS.find((g) => g.prefectures.includes(prefecture));
  return group ? group.region : null;
}

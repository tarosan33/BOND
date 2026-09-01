"use client";

// このファイルの役割:
// 活動エリア（都道府県）を選ぶプルダウン。
// 「関東」などの地方ブロックを見出しにして、その下に都道府県を並べる。
// プロフィール入力と募集投稿の両方から使うので、部品として切り出している。
//
// 使い方: <AreaSelect value={area} onChange={setArea} />
// 選ばれた値（例: "東京都"）が onChange に渡ってくる。

import { AREA_GROUPS } from "@/lib/constants";

export default function AreaSelect({ value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">選択してください</option>
      {AREA_GROUPS.map((group) => (
        // optgroup = プルダウンの中の「見出し付きのまとまり」
        <optgroup key={group.region} label={group.region}>
          {group.prefectures.map((prefecture) => (
            <option key={prefecture} value={prefecture}>
              {prefecture}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

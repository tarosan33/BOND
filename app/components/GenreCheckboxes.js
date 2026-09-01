"use client";

// このファイルの役割:
// 音楽ジャンルを「複数」選ぶためのチェックボックス一覧。
// プロフィール入力と募集投稿の両方から使うので、部品として切り出している。
//
// 使い方: <GenreCheckboxes value={genres} onChange={setGenres} />
// value には選択済みジャンルの配列（例: ["ロック", "パンク"]）を渡し、
// チェックが変わるたびに、新しい配列が onChange に渡ってくる。

import { GENRE_OPTIONS } from "@/lib/constants";

export default function GenreCheckboxes({ value, onChange, legend = "ジャンル（複数選択可）" }) {
  function toggleGenre(genre) {
    if (value.includes(genre)) {
      // すでに選ばれていたら、その1つだけ取り除く
      onChange(value.filter((item) => item !== genre));
    } else {
      // 選ばれていなければ、末尾に追加する
      onChange([...value, genre]);
    }
  }

  return (
    <fieldset className="checkbox-group">
      <legend>{legend}</legend>
      <div className="checkbox-list">
        {GENRE_OPTIONS.map((genre) => (
          <label key={genre} className="checkbox-item">
            <input
              type="checkbox"
              checked={value.includes(genre)}
              onChange={() => toggleGenre(genre)}
            />
            {genre}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

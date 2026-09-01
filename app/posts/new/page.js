"use client";

// このファイルの役割:
// メンバー募集の投稿フォーム（"/posts/new"）。
// タイトル・ジャンル・エリア・説明・参考YouTube URLに加えて、
// 募集したいパートを複数選び、それぞれ「募集中／決定済み」の状態を設定する。
// 保存すると recruit_posts に投稿を1件、recruit_post_parts に
// 選んだパートの数だけ状態の行を作る。

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { PART_OPTIONS } from "@/lib/constants";
import { getYoutubeEmbedUrl } from "@/lib/youtube";
import AreaSelect from "@/app/components/AreaSelect";
import GenreCheckboxes from "@/app/components/GenreCheckboxes";

export default function NewPostPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  // ジャンルは複数選べるので、文字列ではなく配列で持つ
  const [genres, setGenres] = useState([]);
  const [area, setArea] = useState("");
  const [description, setDescription] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  // 選んだパートだけをキーに持つ { パート名: "open" | "filled" }
  const [selectedParts, setSelectedParts] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const embedUrl = getYoutubeEmbedUrl(youtubeUrl);

  function togglePart(part) {
    setSelectedParts((prev) => {
      const next = { ...prev };
      if (part in next) {
        delete next[part];
      } else {
        next[part] = "open"; // 追加したときは「募集中」から始める
      }
      return next;
    });
  }

  function changePartStatus(part, status) {
    setSelectedParts((prev) => ({ ...prev, [part]: status }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");

    const partEntries = Object.entries(selectedParts);
    if (partEntries.length === 0) {
      setErrorMessage("募集するパートを1つ以上選んでください。");
      return;
    }

    setIsSubmitting(true);

    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user;

    if (!user) {
      setIsSubmitting(false);
      router.push("/login");
      return;
    }

    // まず投稿本体を作成し、作られた行（idを含む）を受け取る
    const { data: post, error: postError } = await supabase
      .from("recruit_posts")
      .insert({
        user_id: user.id,
        title,
        genres,
        area,
        description,
        youtube_url: youtubeUrl || null,
      })
      .select()
      .single();

    if (postError) {
      setIsSubmitting(false);
      setErrorMessage(`投稿の作成に失敗しました: ${postError.message}`);
      return;
    }

    // 選んだパートの数だけ、状態の行をまとめて作成する
    const partRows = partEntries.map(([part, status]) => ({
      post_id: post.id,
      part,
      status,
    }));

    const { error: partsError } = await supabase
      .from("recruit_post_parts")
      .insert(partRows);

    setIsSubmitting(false);

    if (partsError) {
      setErrorMessage(
        `投稿は作成されましたが、パート情報の保存に失敗しました: ${partsError.message}`
      );
      return;
    }

    router.push("/posts");
  }

  return (
    <div className="card">
      <h1>メンバー募集を投稿する</h1>
      <form onSubmit={handleSubmit} className="form">
        <label>
          タイトル
          <input
            type="text"
            required
            placeholder="例: ボーカル・ドラム募集！"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <GenreCheckboxes value={genres} onChange={setGenres} />
        <label>
          活動エリア
          <AreaSelect value={area} onChange={setArea} />
        </label>
        <label>
          詳細説明
          <textarea
            rows={4}
            placeholder="活動頻度、目指す方向性などを書いてください"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          参考音源のYouTube URL（任意）
          <input
            type="url"
            placeholder="https://www.youtube.com/watch?v=..."
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
          />
        </label>

        {/* URLを入力するたびに、埋め込みプレビューをその場で確認できる */}
        {youtubeUrl && !embedUrl && (
          <p className="error-text">
            このURLからは動画を認識できませんでした。YouTubeの通常のURLを入力してください。
          </p>
        )}
        {embedUrl && (
          <div className="youtube-embed">
            <iframe
              src={embedUrl}
              title="参考音源プレビュー"
              allowFullScreen
            />
          </div>
        )}

        <fieldset className="part-selector">
          <legend>募集するパートと状態</legend>
          {PART_OPTIONS.map((part) => (
            <div key={part} className="part-row">
              <label className="part-checkbox">
                <input
                  type="checkbox"
                  checked={part in selectedParts}
                  onChange={() => togglePart(part)}
                />
                {part}
              </label>
              {part in selectedParts && (
                <select
                  value={selectedParts[part]}
                  onChange={(e) => changePartStatus(part, e.target.value)}
                >
                  <option value="open">募集中</option>
                  <option value="filled">決定済み</option>
                </select>
              )}
            </div>
          ))}
        </fieldset>

        {errorMessage && <p className="error-text">{errorMessage}</p>}
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? "投稿中..." : "投稿する"}
        </button>
      </form>
    </div>
  );
}

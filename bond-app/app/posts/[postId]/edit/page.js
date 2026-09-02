"use client";

// このファイルの役割:
// メンバー募集の編集ページ（"/posts/[投稿ID]/edit"）。
// 投稿フォーム（/posts/new）と同じ入力欄に、いま保存されている内容を
// 読み込んで表示し、書き換えて保存できるようにする。
//
// 保存するときは、募集パートの増減も反映する必要がある。
//   ・チェックを外したパート → recruit_post_parts の行を削除
//   ・新しくチェックしたパート → 行を追加
//   ・状態（募集中／決定済み）だけ変えたパート → その行を更新
// この3つを、元の状態と今の状態を見比べて判断している。
//
// 自分の投稿以外は編集できないよう、ページを開いた時点で投稿者を確認する
// （データベース側でも許可設定で守っているが、画面側でも同じ確認をしておく）。

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { PART_OPTIONS } from "@/lib/constants";
import { getYoutubeEmbedUrl } from "@/lib/youtube";
import AreaSelect from "@/app/components/AreaSelect";
import GenreCheckboxes from "@/app/components/GenreCheckboxes";

export default function EditPostPage() {
  const router = useRouter();
  const { postId } = useParams();

  const [title, setTitle] = useState("");
  const [genres, setGenres] = useState([]);
  const [area, setArea] = useState("");
  const [description, setDescription] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  // 選んだパートだけをキーに持つ { パート名: "open" | "filled" }
  const [selectedParts, setSelectedParts] = useState({});
  // 読み込んだ時点のパート情報。保存時に「何が変わったか」を判断するために使う
  // { パート名: { id: 行のID, status: 状態 } }
  const [originalParts, setOriginalParts] = useState({});

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  // 自分の投稿でない・投稿が見つからない場合に true にする
  const [accessDenied, setAccessDenied] = useState(false);

  const embedUrl = getYoutubeEmbedUrl(youtubeUrl);

  useEffect(() => {
    async function loadPost() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.push("/login");
        return;
      }

      const { data: post, error: postError } = await supabase
        .from("recruit_posts")
        .select(
          "id, user_id, title, genres, area, youtube_url, description, recruit_post_parts(id, part, status)"
        )
        .eq("id", postId)
        .single();

      if (postError || !post) {
        setErrorMessage("募集が見つかりませんでした。");
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      if (post.user_id !== user.id) {
        setErrorMessage("この募集を編集する権限がありません。");
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      setTitle(post.title ?? "");
      setGenres(post.genres ?? []);
      setArea(post.area ?? "");
      setDescription(post.description ?? "");
      setYoutubeUrl(post.youtube_url ?? "");

      const partsByName = {};
      const selected = {};
      for (const partRow of post.recruit_post_parts ?? []) {
        partsByName[partRow.part] = { id: partRow.id, status: partRow.status };
        selected[partRow.part] = partRow.status;
      }
      setOriginalParts(partsByName);
      setSelectedParts(selected);

      setIsLoading(false);
    }

    loadPost();
  }, [postId, router]);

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

    // ----- 投稿本体を更新する -----
    const { error: postError } = await supabase
      .from("recruit_posts")
      .update({
        title,
        genres,
        area,
        description,
        youtube_url: youtubeUrl || null,
      })
      .eq("id", postId);

    if (postError) {
      setIsSubmitting(false);
      setErrorMessage(`保存に失敗しました: ${postError.message}`);
      return;
    }

    // ----- パートの変更を反映する -----
    // (1) チェックを外したパートの行を削除する
    const removedPartIds = Object.entries(originalParts)
      .filter(([part]) => !(part in selectedParts))
      .map(([, partRow]) => partRow.id);

    if (removedPartIds.length > 0) {
      const { error } = await supabase
        .from("recruit_post_parts")
        .delete()
        .in("id", removedPartIds);

      if (error) {
        setIsSubmitting(false);
        setErrorMessage(`パートの削除に失敗しました: ${error.message}`);
        return;
      }
    }

    // (2) 新しくチェックしたパートの行を追加する
    const addedPartRows = partEntries
      .filter(([part]) => !(part in originalParts))
      .map(([part, status]) => ({ post_id: postId, part, status }));

    if (addedPartRows.length > 0) {
      const { error } = await supabase
        .from("recruit_post_parts")
        .insert(addedPartRows);

      if (error) {
        setIsSubmitting(false);
        setErrorMessage(`パートの追加に失敗しました: ${error.message}`);
        return;
      }
    }

    // (3) もともとあって、状態だけ変わったパートの行を更新する
    const changedParts = partEntries.filter(
      ([part, status]) =>
        part in originalParts && originalParts[part].status !== status
    );

    for (const [part, status] of changedParts) {
      const { error } = await supabase
        .from("recruit_post_parts")
        .update({ status })
        .eq("id", originalParts[part].id);

      if (error) {
        setIsSubmitting(false);
        setErrorMessage(`パートの状態の保存に失敗しました: ${error.message}`);
        return;
      }
    }

    setIsSubmitting(false);
    router.push("/posts");
  }

  if (isLoading) {
    return (
      <div className="card">
        <p>読み込み中...</p>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="card">
        <p className="error-text">{errorMessage}</p>
      </div>
    );
  }

  return (
    <div className="card">
      <h1>募集を編集する</h1>
      <form onSubmit={handleSubmit} className="form">
        <label>
          タイトル
          <input
            type="text"
            required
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

        {youtubeUrl && !embedUrl && (
          <p className="error-text">
            このURLからは動画を認識できませんでした。YouTubeの通常のURLを入力してください。
          </p>
        )}
        {embedUrl && (
          <div className="youtube-embed">
            <iframe src={embedUrl} title="参考音源プレビュー" allowFullScreen />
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
        <div className="button-row">
          <button type="submit" className="button" disabled={isSubmitting}>
            {isSubmitting ? "保存中..." : "保存する"}
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => router.push("/posts")}
          >
            キャンセル
          </button>
        </div>
      </form>
    </div>
  );
}

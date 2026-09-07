"use client";

// このファイルの役割:
// メンバー募集の編集ページ（"/posts/[投稿ID]/edit"）。
// 投稿フォーム（/posts/new）と同じ入力欄に、いま保存されている内容を
// 読み込んで表示し、書き換えて保存できるようにする。
//
// 同じパートを複数人募集できるようにしているため、パートごとに
// 「人数」を選ぶ形にしている（内部では人数分の行を持っている）。
// 保存するときは、元の行数と見比べて、足りなければ追加し、多ければ削除する。
// 減らすときは「募集中」の行から先に消し、すでに決まったメンバーの行を残す。
//
// 募集中／決定済みの切り替えは、募集一覧（/posts）の自分の投稿から行う。
//
// 自分の投稿以外は編集できないよう、ページを開いた時点で投稿者を確認する
// （データベース側でも許可設定で守っているが、画面側でも同じ確認をしておく）。

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import {
  PART_OPTIONS,
  MAX_PART_COUNT,
  PURPOSE_OPTIONS,
  FREQUENCY_OPTIONS,
} from "@/lib/constants";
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
  const [purpose, setPurpose] = useState(PURPOSE_OPTIONS[0]);
  const [frequency, setFrequency] = useState(FREQUENCY_OPTIONS[0]);
  const [deadline, setDeadline] = useState("");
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
          "id, user_id, title, genres, area, youtube_url, description, purpose, frequency, deadline, recruit_post_parts(id, part, status)"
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
      setPurpose(post.purpose ?? PURPOSE_OPTIONS[0]);
      setFrequency(post.frequency ?? FREQUENCY_OPTIONS[0]);
      setDeadline(post.deadline ?? "");

      // 同じパートが人数分の行になっているので、パート名ごとにまとめる。
      // { パート名: [{ id, status }, ...] }
      const partsByName = {};
      const selected = {};
      for (const partRow of post.recruit_post_parts ?? []) {
        if (!partsByName[partRow.part]) partsByName[partRow.part] = [];
        partsByName[partRow.part].push({
          id: partRow.id,
          status: partRow.status,
        });
      }
      for (const [part, rows] of Object.entries(partsByName)) {
        selected[part] = rows.length; // 選択中のパートは「募集人数」を持つ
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
        next[part] = 1; // 追加したときは1人から
      }
      return next;
    });
  }

  function changePartCount(part, count) {
    setSelectedParts((prev) => ({ ...prev, [part]: Number(count) }));
  }

  // そのパートで、すでに決定済みになっている人数（表示用）
  function filledCountOf(part) {
    return (originalParts[part] ?? []).filter((row) => row.status === "filled")
      .length;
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
        purpose,
        frequency,
        deadline: deadline || null,
      })
      .eq("id", postId);

    if (postError) {
      setIsSubmitting(false);
      setErrorMessage(`保存に失敗しました: ${postError.message}`);
      return;
    }

    // ----- パートの変更を反映する -----
    // 同じパートが人数分の行になっているので、パートごとに
    // 「行が足りなければ足す・多ければ減らす」という考え方で合わせる。
    //
    // 減らすときは「募集中」の行から先に消す。
    // すでに決まったメンバー（決定済み）の行を消さないようにするため。
    const removedPartIds = [];
    const addedPartRows = [];

    for (const [part, rows] of Object.entries(originalParts)) {
      const wantedCount = selectedParts[part] ?? 0; // チェックを外したら0人
      if (wantedCount >= rows.length) continue;

      const sorted = [...rows].sort((a, b) => {
        if (a.status === b.status) return 0;
        return a.status === "open" ? -1 : 1; // 募集中を先頭に
      });
      removedPartIds.push(
        ...sorted.slice(0, rows.length - wantedCount).map((row) => row.id),
      );
    }

    for (const [part, wantedCount] of partEntries) {
      const currentCount = (originalParts[part] ?? []).length;
      for (let i = 0; i < wantedCount - currentCount; i += 1) {
        // 増やした分は「募集中」で作る
        addedPartRows.push({ post_id: postId, part, status: "open" });
      }
    }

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
          活動の目的
          <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            {PURPOSE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label>
          活動の頻度
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value)}
          >
            {FREQUENCY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label>
          募集の期限（任意）
          <input
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
          <span className="field-note">
            期限を過ぎると、一覧では「募集終了」として下の方に表示されます
          </span>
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
          <legend>募集するパートと人数</legend>
          <p className="field-note">
            募集中／決定済みの切り替えは、募集一覧の自分の投稿から行えます。
            人数を減らすときは「募集中」の枠から先に減ります。
          </p>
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
                <>
                  <select
                    value={selectedParts[part]}
                    onChange={(e) => changePartCount(part, e.target.value)}
                  >
                    {Array.from({ length: MAX_PART_COUNT }, (_, i) => i + 1).map(
                      (count) => (
                        <option key={count} value={count}>
                          {count}人
                        </option>
                      ),
                    )}
                  </select>
                  {filledCountOf(part) > 0 && (
                    <span className="field-note">
                      うち{filledCountOf(part)}人は決定済み
                    </span>
                  )}
                </>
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

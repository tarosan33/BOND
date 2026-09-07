"use client";

// このファイルの役割:
// メンバー募集の投稿フォーム（"/posts/new"）。
// タイトル・ジャンル・エリア・説明・参考YouTube URLに加えて、
// 募集したいパートを複数選び、それぞれ「人数」と「募集中／決定済み」を設定する。
// 保存すると recruit_posts に投稿を1件、recruit_post_parts に
// 「選んだパート × 人数」の数だけ状態の行を作る。
//
// 例: ギターを2人募集 → ギターの行を2つ作る。
// こうしておくと、1人決まった時点で1行だけ「決定済み」にでき、
// 「ギター: 残り1人」という状態を表せる。

import { useState } from "react";
import { useRouter } from "next/navigation";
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

export default function NewPostPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  // ジャンルは複数選べるので、文字列ではなく配列で持つ
  const [genres, setGenres] = useState([]);
  const [area, setArea] = useState("");
  const [description, setDescription] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  // 応募する前に「熱量」が分かるようにするための項目
  const [purpose, setPurpose] = useState(PURPOSE_OPTIONS[0]);
  const [frequency, setFrequency] = useState(FREQUENCY_OPTIONS[0]);
  // 募集の期限（任意）。過ぎたら一覧では募集終了として扱う
  const [deadline, setDeadline] = useState("");
  // 選んだパートだけをキーに持つ
  // { パート名: { count: 募集人数, status: "open" | "filled" } }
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
        // 追加したときは「1人・募集中」から始める
        next[part] = { count: 1, status: "open" };
      }
      return next;
    });
  }

  function changePartStatus(part, status) {
    setSelectedParts((prev) => ({
      ...prev,
      [part]: { ...prev[part], status },
    }));
  }

  function changePartCount(part, count) {
    setSelectedParts((prev) => ({
      ...prev,
      [part]: { ...prev[part], count: Number(count) },
    }));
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
        purpose,
        frequency,
        // 未入力なら null（期限なし）にする
        deadline: deadline || null,
      })
      .select()
      .single();

    if (postError) {
      setIsSubmitting(false);
      setErrorMessage(`投稿の作成に失敗しました: ${postError.message}`);
      return;
    }

    // 「パート × 人数」の数だけ、状態の行をまとめて作成する。
    // ギターを2人募集なら、ギターの行を2つ作る。
    const partRows = partEntries.flatMap(([part, { count, status }]) =>
      Array.from({ length: count }, () => ({
        post_id: post.id,
        part,
        status,
      })),
    );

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
          <span className="field-note">
            目的と頻度は、応募する人が「自分に合うか」を判断する材料になります
          </span>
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
          <legend>募集するパート・人数・状態</legend>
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
                  {/* 同じパートを複数人募集できる（例: ギター2人） */}
                  <select
                    value={selectedParts[part].count}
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
                  <select
                    value={selectedParts[part].status}
                    onChange={(e) => changePartStatus(part, e.target.value)}
                  >
                    <option value="open">募集中</option>
                    <option value="filled">決定済み</option>
                  </select>
                </>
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

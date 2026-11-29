"use client";

// このファイルの役割:
// プロフィール入力・編集ページ（"/profile"）。
// ログインしていない場合はログインページへ戻す。
// ログイン中のユーザー本人の情報を "profiles" テーブルから読み込み、
// フォームで編集して保存（upsert = 無ければ作成、あれば更新）する。

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { PART_OPTIONS, EXPERIENCE_OPTIONS } from "@/lib/constants";
import { getYoutubeEmbedUrl } from "@/lib/youtube";
import AreaSelect from "@/app/components/AreaSelect";
import GenreCheckboxes from "@/app/components/GenreCheckboxes";

export default function ProfilePage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [part, setPart] = useState(PART_OPTIONS[0]);
  // ジャンルは複数選べるので、文字列ではなく配列で持つ
  const [genres, setGenres] = useState([]);
  const [area, setArea] = useState("");
  const [bio, setBio] = useState("");
  const [favoriteBands, setFavoriteBands] = useState("");
  // 演奏を見てもらうための動画URL（YouTube）
  const [videoUrl, setVideoUrl] = useState("");
  const [experience, setExperience] = useState("");
  // サポート・掛け持ちでの参加も歓迎かどうか
  const [supportOk, setSupportOk] = useState(false);
  // 読み込んだ直後の内容。今の入力と見比べて「未保存の変更があるか」を判定する
  const [savedValues, setSavedValues] = useState(null);

  useEffect(() => {
    async function loadProfile() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;

      // 未ログインならログインページへ
      if (!user) {
        router.push("/login");
        return;
      }

      // 自分のプロフィール行を探す（まだ無ければ null が返る）
      const { data: profile } = await supabase
        .from("profiles")
        .select(
          "display_name, part, genres, area, bio, favorite_bands, video_url, experience, support_ok"
        )
        .eq("id", user.id)
        .maybeSingle();

      const loaded = {
        displayName: profile?.display_name ?? "",
        part: profile?.part ?? PART_OPTIONS[0],
        genres: profile?.genres ?? [],
        area: profile?.area ?? "",
        bio: profile?.bio ?? "",
        favoriteBands: profile?.favorite_bands ?? "",
        videoUrl: profile?.video_url ?? "",
        experience: profile?.experience ?? "",
        supportOk: profile?.support_ok ?? false,
      };

      setDisplayName(loaded.displayName);
      setPart(loaded.part);
      setGenres(loaded.genres);
      setArea(loaded.area);
      setBio(loaded.bio);
      setFavoriteBands(loaded.favoriteBands);
      setVideoUrl(loaded.videoUrl);
      setExperience(loaded.experience);
      setSupportOk(loaded.supportOk);
      setSavedValues(loaded);

      setIsLoading(false);
    }

    loadProfile();
  }, [router]);

  // 保存した内容と今の入力を見比べて、未保存の変更があるかを判定する。
  // 配列（ジャンル）は中身で比べる必要があるので、文字列にしてから比較する。
  const hasUnsavedChanges =
    savedValues !== null &&
    (displayName !== savedValues.displayName ||
      part !== savedValues.part ||
      genres.join(",") !== savedValues.genres.join(",") ||
      area !== savedValues.area ||
      bio !== savedValues.bio ||
      favoriteBands !== savedValues.favoriteBands ||
      videoUrl !== savedValues.videoUrl ||
      experience !== savedValues.experience ||
      supportOk !== savedValues.supportOk);

  // 未保存のままタブを閉じる・再読み込みしようとしたら、ブラウザに確認させる。
  // （表示される文言はブラウザが決めるため、こちらでは指定できない）
  useEffect(() => {
    if (!hasUnsavedChanges) return;

    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // アプリ内の別画面へ移動しようとしたときの確認。
  // ナビゲーションバーのリンクなどを押した瞬間に呼ばれる。
  useEffect(() => {
    if (!hasUnsavedChanges) return;

    function handleClickCapture(event) {
      const link = event.target.closest("a");
      if (!link) return;

      // 同じページ内へのリンクは確認しない
      const href = link.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      const isConfirmed = window.confirm(
        "プロフィールの変更を保存していません。\n" +
          "このまま移動すると、入力した内容は失われます。よろしいですか？",
      );
      if (!isConfirmed) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    document.addEventListener("click", handleClickCapture, true);
    return () =>
      document.removeEventListener("click", handleClickCapture, true);
  }, [hasUnsavedChanges]);

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    setStatusMessage("");

    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user;

    if (!user) {
      setIsSaving(false);
      router.push("/login");
      return;
    }

    // id が同じ行があれば更新、無ければ新規作成（= upsert）
    const { error } = await supabase.from("profiles").upsert({
      id: user.id,
      display_name: displayName,
      part,
      genres,
      area,
      bio,
      favorite_bands: favoriteBands,
      video_url: videoUrl || null,
      experience: experience || null,
      support_ok: supportOk,
      updated_at: new Date().toISOString(),
    });

    setIsSaving(false);

    if (error) {
      setStatusMessage(`保存に失敗しました: ${error.message}`);
      return;
    }

    // 保存できたので、「未保存の変更あり」の判定基準を今の内容に更新する
    setSavedValues({
      displayName,
      part,
      genres,
      area,
      bio,
      favoriteBands,
      videoUrl,
      experience,
      supportOk,
    });
    setStatusMessage("保存しました。");
  }

  if (isLoading) {
    return (
      <div className="card">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="card">
      <h1>プロフィール</h1>

      {/* 保存する前に、公開範囲と、登録内容が何に使われるかを知らせる */}
      <div className="notice">
        <p className="notice-title">保存する前に確認してください</p>
        <ul>
          <li>
            ここに書いた内容は、<strong>ログインしている全員に公開されます</strong>。
            本名・電話番号・住所・SNSのIDなどは書かないでください
            （連絡先の交換は、相手とやり取りしてからにしましょう）。
          </li>
          <li>
            <strong>パート</strong>は、募集一覧の「自分のパートを募集している投稿だけ」の
            絞り込みに使われます。
          </li>
          <li>
            <strong>表示名とパートを登録していないと</strong>、募集や応募のときに
            相手にあなたのことが伝わらず、バンドが組みにくくなります。
          </li>
        </ul>
      </div>

      <form onSubmit={handleSubmit} className="form">
        <label>
          表示名
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </label>
        <label>
          パート
          <select value={part} onChange={(e) => setPart(e.target.value)}>
            {PART_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <GenreCheckboxes
          value={genres}
          onChange={setGenres}
          legend="好きなジャンル（複数選択可）"
        />
        <label>
          活動エリア
          <AreaSelect value={area} onChange={setArea} />
        </label>
        <label>
          演奏の経験年数（任意）
          <select
            value={experience}
            onChange={(e) => setExperience(e.target.value)}
          >
            <option value="">未設定</option>
            {EXPERIENCE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={supportOk}
            onChange={(e) => setSupportOk(e.target.checked)}
          />
          サポート・掛け持ちでの参加も歓迎
        </label>
        <label>
          演奏動画のURL（任意・YouTube）
          <input
            type="url"
            placeholder="https://www.youtube.com/watch?v=..."
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
          />
          <span className="field-note">
            自分の演奏を見てもらえると、話が早く進みます
          </span>
        </label>

        {/* 入力したURLが正しいか、その場で確認できるようにする */}
        {videoUrl && !getYoutubeEmbedUrl(videoUrl) && (
          <p className="error-text">
            このURLからは動画を認識できませんでした。YouTubeの通常のURLを入力してください。
          </p>
        )}
        {getYoutubeEmbedUrl(videoUrl) && (
          <div className="youtube-embed">
            <iframe
              src={getYoutubeEmbedUrl(videoUrl)}
              title="演奏動画のプレビュー"
              allowFullScreen
            />
          </div>
        )}

        <label>
          好きなバンド（任意）
          <textarea
            rows={4}
            placeholder="1行に1組ずつ書いても、まとめて書いても構いません"
            value={favoriteBands}
            onChange={(e) => setFavoriteBands(e.target.value)}
          />
        </label>
        <label>
          自己紹介（任意）
          <textarea
            rows={4}
            placeholder="経験年数、活動の頻度、どんなバンドを組みたいかなど"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </label>
        {statusMessage && <p>{statusMessage}</p>}
        <button type="submit" className="button" disabled={isSaving}>
          {isSaving ? "保存中..." : "保存する"}
        </button>
      </form>
    </div>
  );
}

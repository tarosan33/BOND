"use client";

// このファイルの役割:
// 他の人のプロフィールを見るページ（"/users/[ユーザーID]"）。
// 募集一覧などから投稿者の名前を押すと、ここに来る。
//
// /profile が「自分の情報を編集する」ページなのに対して、
// こちらは「他の人の情報を読むだけ」のページ。
// 編集はできないので、フォームではなく文章として表示する。

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { getRegionByPrefecture } from "@/lib/constants";
import { getYoutubeEmbedUrl } from "@/lib/youtube";
import { blockUser, unblockUser, getMyBlockedUserIds } from "@/lib/blocks";
import Toast from "@/app/components/Toast";
import ReportForm from "@/app/components/ReportForm";

export default function UserProfilePage() {
  const router = useRouter();
  const { userId } = useParams();

  const [profile, setProfile] = useState(null);
  const [isMe, setIsMe] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  // この相手を自分がブロックしているかどうか
  const [isBlocked, setIsBlocked] = useState(false);
  const [isBlocking, setIsBlocking] = useState(false);

  useEffect(() => {
    async function loadProfile() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.push("/login");
        return;
      }

      setIsMe(user.id === userId);
      setCurrentUserId(user.id);

      // すでにブロックしている相手なら、解除ボタンを出すために調べておく
      const blockedIds = await getMyBlockedUserIds(user.id);
      setIsBlocked(blockedIds.includes(userId));

      const { data, error } = await supabase
        .from("profiles")
        .select(
          "display_name, part, genres, area, bio, favorite_bands, video_url, experience, support_ok",
        )
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        setErrorMessage(`プロフィールの取得に失敗しました: ${error.message}`);
        setIsLoading(false);
        return;
      }

      if (!data) {
        setErrorMessage("このユーザーのプロフィールは見つかりませんでした。");
        setIsLoading(false);
        return;
      }

      setProfile(data);
      setIsLoading(false);
    }

    loadProfile();
  }, [userId, router]);

  // 「ブロックする」を押したときの処理。
  // 影響が大きい操作なので、何が起きるかを説明したうえで確認する。
  async function handleBlock() {
    const isConfirmed = window.confirm(
      `${profile.display_name || "この人"} さんをブロックします。\n\n` +
        "・お互いの募集が一覧に表示されなくなります\n" +
        "・お互いに参加希望を送れなくなります\n" +
        "・お互いにメッセージを送れなくなります\n\n" +
        "ブロックしたことは相手に通知されません。\n" +
        "あとから「ブロックした人」のページで解除できます。",
    );
    if (!isConfirmed) return;

    setIsBlocking(true);
    const error = await blockUser(currentUserId, userId);
    setIsBlocking(false);

    if (error) {
      setErrorMessage(`ブロックに失敗しました: ${error.message}`);
      return;
    }

    setIsBlocked(true);
    setToastMessage("ブロックしました");
  }

  async function handleUnblock() {
    setIsBlocking(true);
    const error = await unblockUser(currentUserId, userId);
    setIsBlocking(false);

    if (error) {
      setErrorMessage(`ブロックの解除に失敗しました: ${error.message}`);
      return;
    }

    setIsBlocked(false);
    setToastMessage("ブロックを解除しました");
  }

  if (isLoading) {
    return (
      <div className="card">
        <p>読み込み中...</p>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="card">
        <p className="error-text">{errorMessage}</p>
      </div>
    );
  }

  const region = getRegionByPrefecture(profile.area);
  const videoEmbedUrl = getYoutubeEmbedUrl(profile.video_url);

  return (
    <div className="card">
      <Toast message={toastMessage} onDone={() => setToastMessage("")} />
      <h1>{profile.display_name || "名前未設定のユーザー"}</h1>

      {isBlocked && (
        <p className="alert-line">
          この人をブロックしています。お互いの募集やメッセージは表示されません。
        </p>
      )}

      <dl className="profile-view">
        <dt>パート</dt>
        <dd>
          {profile.part || "未設定"}
          {profile.experience && `（経験 ${profile.experience}）`}
          {profile.support_ok && (
            <span className="badge badge-open profile-support-badge">
              サポート・掛け持ち歓迎
            </span>
          )}
        </dd>

        <dt>好きなジャンル</dt>
        <dd>
          {profile.genres?.length > 0 ? profile.genres.join("・") : "未設定"}
        </dd>

        <dt>活動エリア</dt>
        <dd>
          {profile.area
            ? `${region ? `${region} ` : ""}${profile.area}`
            : "未設定"}
        </dd>

        {/* 好きなバンド・自己紹介は複数行で入力できるので、
            改行をそのまま表示する（CSSで white-space: pre-wrap を当てている） */}
        <dt>好きなバンド</dt>
        <dd className="profile-bio">{profile.favorite_bands || "未設定"}</dd>

        <dt>自己紹介</dt>
        <dd className="profile-bio">{profile.bio || "未設定"}</dd>
      </dl>

      {/* 演奏動画があれば埋め込んで表示する（腕が伝わるようにするため） */}
      {videoEmbedUrl && (
        <>
          <p className="post-meta">演奏動画</p>
          <div className="youtube-embed">
            <iframe
              src={videoEmbedUrl}
              title={`${profile.display_name || "このユーザー"} の演奏動画`}
              allowFullScreen
            />
          </div>
        </>
      )}

      <div className="button-row">
        {isMe ? (
          <Link href="/profile" className="button">
            プロフィールを編集する
          </Link>
        ) : (
          <>
            <Link href="/posts" className="button button-secondary">
              募集一覧に戻る
            </Link>
            {/* 自分以外のプロフィールにだけ、ブロックの操作を出す */}
            {isBlocked ? (
              <button
                type="button"
                className="button button-secondary"
                disabled={isBlocking}
                onClick={handleUnblock}
              >
                {isBlocking ? "解除中..." : "ブロックを解除する"}
              </button>
            ) : (
              <button
                type="button"
                className="button button-danger"
                disabled={isBlocking}
                onClick={handleBlock}
              >
                {isBlocking ? "処理中..." : "この人をブロックする"}
              </button>
            )}
          </>
        )}
      </div>

      {errorMessage && <p className="error-text">{errorMessage}</p>}

      {/* 自分以外のプロフィールにだけ、通報の入口を出す */}
      {!isMe && currentUserId && (
        <ReportForm
          reporterId={currentUserId}
          reportedUserId={userId}
          reportedName={profile.display_name || "この人"}
        />
      )}
    </div>
  );
}

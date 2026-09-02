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

export default function UserProfilePage() {
  const router = useRouter();
  const { userId } = useParams();

  const [profile, setProfile] = useState(null);
  const [isMe, setIsMe] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadProfile() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.push("/login");
        return;
      }

      setIsMe(user.id === userId);

      const { data, error } = await supabase
        .from("profiles")
        .select("display_name, part, genres, area, bio, favorite_bands")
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

  return (
    <div className="card">
      <h1>{profile.display_name || "名前未設定のユーザー"}</h1>

      <dl className="profile-view">
        <dt>パート</dt>
        <dd>{profile.part || "未設定"}</dd>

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

      <div className="button-row">
        {isMe ? (
          <Link href="/profile" className="button">
            プロフィールを編集する
          </Link>
        ) : (
          <Link href="/posts" className="button button-secondary">
            募集一覧に戻る
          </Link>
        )}
      </div>
    </div>
  );
}

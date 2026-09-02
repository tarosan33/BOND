"use client";

// このファイルの役割:
// プロフィール入力・編集ページ（"/profile"）。
// ログインしていない場合はログインページへ戻す。
// ログイン中のユーザー本人の情報を "profiles" テーブルから読み込み、
// フォームで編集して保存（upsert = 無ければ作成、あれば更新）する。

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { PART_OPTIONS } from "@/lib/constants";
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
        .select("display_name, part, genres, area, bio, favorite_bands")
        .eq("id", user.id)
        .maybeSingle();

      if (profile) {
        setDisplayName(profile.display_name ?? "");
        setPart(profile.part ?? PART_OPTIONS[0]);
        setGenres(profile.genres ?? []);
        setArea(profile.area ?? "");
        setBio(profile.bio ?? "");
        setFavoriteBands(profile.favorite_bands ?? "");
      }

      setIsLoading(false);
    }

    loadProfile();
  }, [router]);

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
      updated_at: new Date().toISOString(),
    });

    setIsSaving(false);

    if (error) {
      setStatusMessage(`保存に失敗しました: ${error.message}`);
      return;
    }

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

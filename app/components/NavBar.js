"use client";

// このファイルの役割:
// 画面上部に常に表示されるナビゲーションバー。
// ログイン状態を監視して、「未ログイン用のリンク」と
// 「ログイン中用のリンク（プロフィール・ログアウト）」を出し分ける。

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export default function NavBar() {
  // 現在ログイン中のユーザー情報（未ログインなら null）
  const [user, setUser] = useState(null);

  useEffect(() => {
    // ページを開いたときに、今のログイン状態を取得する
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
    });

    // ログイン／ログアウトが起きたら自動でこのコンポーネントを更新する
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
      }
    );

    // コンポーネントが消えるときに監視を止める（後片付け）
    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    await supabase.auth.signOut();
  }

  return (
    <nav className="navbar">
      <Link href="/" className="navbar-brand">
        BOND
      </Link>
      <div className="navbar-links">
        {user ? (
          <>
            <span className="navbar-email">{user.email}</span>
            <Link href="/profile">プロフィール</Link>
            <Link href="/posts">募集一覧</Link>
            <Link href="/applications">参加希望</Link>
            <button onClick={handleLogout}>ログアウト</button>
          </>
        ) : (
          <>
            <Link href="/login">ログイン</Link>
            <Link href="/signup">新規登録</Link>
          </>
        )}
      </div>
    </nav>
  );
}

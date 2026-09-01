"use client";

// このファイルの役割:
// 画面上部に常に表示されるナビゲーションバー。
// ログイン状態を監視して、「未ログイン用のリンク」と
// 「ログイン中用のリンク（プロフィール・ログアウト）」を出し分ける。
//
// ログイン中は、未読のチャットがある件数と、自分の募集に届いた新着の
// 参加希望件数を数秒おきに取得し、「参加希望」リンクの横に
// （合計の）件数バッジとして表示する。
// 未読チャットの件数が増えたとき（＝新着メッセージが届いたとき）は、
// 今どの画面を見ていても気づけるように、ここから通知（トースト）も出す。

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { getMyApplicationIds, getUnreadApplicationIds } from "@/lib/chat";
import {
  getApplicationsLastReadAt,
  getNewApplicationCount,
} from "@/lib/applications";
import Toast from "@/app/components/Toast";

export default function NavBar() {
  // 現在ログイン中のユーザー情報（未ログインなら null）
  const [user, setUser] = useState(null);
  // 未読のチャットがある参加希望の件数
  const [unreadCount, setUnreadCount] = useState(0);
  // 自分の募集に届いた、まだ確認していない参加希望の件数
  const [newApplicationCount, setNewApplicationCount] = useState(0);
  const [toastMessage, setToastMessage] = useState("");
  // 直前に確認した未読件数を覚えておき、「増えたとき」だけ通知を出すために使う
  // （null は「まだ一度も確認していない」の意味。ページを開いた直後に
  // 前から未読だった分をすべて通知してしまわないようにするため）
  const previousUnreadCountRef = useRef(null);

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

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setNewApplicationCount(0);
      previousUnreadCountRef.current = null;
      return;
    }

    let isCancelled = false;

    async function checkUnread() {
      const applicationIds = await getMyApplicationIds(user.id);
      const unreadIds = await getUnreadApplicationIds(user.id, applicationIds);

      const lastReadAt = await getApplicationsLastReadAt(user.id);
      const newCount = await getNewApplicationCount(user.id, lastReadAt);

      if (!isCancelled) {
        // 直前に確認した件数より増えていたら、新着メッセージの通知を出す
        if (
          previousUnreadCountRef.current !== null &&
          unreadIds.size > previousUnreadCountRef.current
        ) {
          setToastMessage("新着メッセージが届きました");
        }
        previousUnreadCountRef.current = unreadIds.size;

        setUnreadCount(unreadIds.size);
        setNewApplicationCount(newCount);
      }
    }

    checkUnread();
    const intervalId = setInterval(checkUnread, 5000);

    return () => {
      isCancelled = true;
      clearInterval(intervalId);
    };
  }, [user]);

  // ナビバーのバッジに出す合計件数
  // （未読チャットがある参加希望の件数 + まだ確認していない新着の参加希望の件数）
  const totalCount = unreadCount + newApplicationCount;

  async function handleLogout() {
    await supabase.auth.signOut();
  }

  return (
    <nav className="navbar">
      <Toast message={toastMessage} onDone={() => setToastMessage("")} />
      <Link href="/" className="navbar-brand">
        BOND
      </Link>
      <div className="navbar-links">
        {user ? (
          <>
            <span className="navbar-email">{user.email}</span>
            <Link href="/profile">プロフィール</Link>
            <Link href="/posts">募集一覧</Link>
            <Link href="/applications">
              参加希望{totalCount > 0 && ` (${totalCount})`}
            </Link>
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

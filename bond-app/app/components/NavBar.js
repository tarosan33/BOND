"use client";

// このファイルの役割:
// 画面上部に常に表示されるナビゲーションバー。
// ログイン状態を監視して、「未ログイン用のリンク」と
// 「ログイン中用のリンク（プロフィール・ログアウト）」を出し分ける。
//
// ログイン中は、未読チャットの件数と新着の参加希望の件数を数秒おきに取得し、
// その合計を「参加希望」リンクの横に件数バッジとして表示する。
// また、今どの画面を見ていても気づけるように、次の3つが起きたときは
// ここから通知（トースト）を出す。
//   ・新着メッセージが届いた（未読チャットの件数が増えた）
//   ・自分の募集に新しい参加希望が届いた
//   ・自分が送った参加希望に返事（承諾／お断り）が来た

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { getMyApplicationIds, getUnreadApplicationIds } from "@/lib/chat";
import {
  getApplicationsLastReadAt,
  getNewApplicationCount,
  getMySentApplicationStatuses,
  getLatestNewApplication,
} from "@/lib/applications";
import { getBlockedUserIds } from "@/lib/blocks";
import Toast from "@/app/components/Toast";

export default function NavBar() {
  // 現在ログイン中のユーザー情報（未ログインなら null）
  const [user, setUser] = useState(null);
  // 未読のチャットがある参加希望の件数
  const [unreadCount, setUnreadCount] = useState(0);
  // 自分の募集に届いた、まだ確認していない参加希望の件数
  const [newApplicationCount, setNewApplicationCount] = useState(0);
  const [toastMessage, setToastMessage] = useState("");
  // 直前に確認した内容を覚えておき、「変化したとき」だけ通知を出すために使う。
  // null は「まだ一度も確認していない」の意味（ページを開いた直後に、
  // 前からあった分をすべて通知してしまわないようにするため）。
  const previousUnreadCountRef = useRef(null);
  const previousNewApplicationCountRef = useRef(null);
  // 自分が送った参加希望の状態 { 参加希望ID: 状態 }
  const previousSentStatusesRef = useRef(null);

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
      previousNewApplicationCountRef.current = null;
      previousSentStatusesRef.current = null;
      return;
    }

    let isCancelled = false;

    async function checkUnread() {
      const blockedIds = await getBlockedUserIds(user.id);
      const applicationIds = await getMyApplicationIds(user.id);
      const unreadIds = await getUnreadApplicationIds(user.id, applicationIds, blockedIds);

      const lastReadAt = await getApplicationsLastReadAt(user.id);
      const newCount = await getNewApplicationCount(user.id, lastReadAt, blockedIds);
      const sentStatuses = await getMySentApplicationStatuses(user.id, blockedIds);

      if (!isCancelled) {
        // 前回と見比べて、変化があったものだけ通知する。
        // 同時に複数起きた場合は、より重要な「返事が来た」を優先する。
        let message = "";

        if (
          previousUnreadCountRef.current !== null &&
          unreadIds.size > previousUnreadCountRef.current
        ) {
          message = "新着メッセージが届きました";
        }

        if (
          previousNewApplicationCountRef.current !== null &&
          newCount > previousNewApplicationCountRef.current
        ) {
          // 「誰から・どの募集に」届いたのかまで出す。
          // 件数だけだと、何が起きたのか分からないため。
          const latest = await getLatestNewApplication(user.id, lastReadAt, blockedIds);
          message = latest
            ? `${latest.applicantName}さん${
                latest.applicantPart ? `（${latest.applicantPart}）` : ""
              }から「${latest.postTitle}」に参加希望が届きました`
            : "新しい参加希望が届きました";
        }

        // 自分が送った参加希望が「返事待ち」から変わっていたら、その結果を伝える
        const previousStatuses = previousSentStatusesRef.current;
        if (previousStatuses) {
          for (const [applicationId, status] of sentStatuses) {
            const previousStatus = previousStatuses.get(applicationId);
            if (previousStatus === "pending" && status !== "pending") {
              message =
                status === "accepted"
                  ? "参加希望が承諾されました"
                  : "参加希望がお断りされました";
            }
          }
        }

        if (message) setToastMessage(message);

        previousUnreadCountRef.current = unreadIds.size;
        previousNewApplicationCountRef.current = newCount;
        previousSentStatusesRef.current = sentStatuses;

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
      {/* 通知を押すと、確認すべき参加希望のページへ移動できる */}
      <Toast
        message={toastMessage}
        onDone={() => setToastMessage("")}
        href="/applications"
      />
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
              参加希望
              {totalCount > 0 && <span className="nav-badge">{totalCount}</span>}
            </Link>
            <Link href="/blocks">ブロック</Link>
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

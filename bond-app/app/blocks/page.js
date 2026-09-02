"use client";

// このファイルの役割:
// ブロックした人の一覧ページ（"/blocks"）。
// 自分がブロックした相手を確認し、その場で解除できる。
//
// ブロックの操作自体は相手のプロフィール（/users/[ユーザーID]）から行うが、
// ブロックすると相手の募集が一覧に出なくなるため、
// プロフィールにたどり着けなくなる。解除できる場所として、このページが必要。

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { getMyBlockedUserIds, unblockUser } from "@/lib/blocks";
import Toast from "@/app/components/Toast";

export default function BlocksPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [unblockingId, setUnblockingId] = useState(null);

  useEffect(() => {
    async function loadBlocks() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.push("/login");
        return;
      }
      setCurrentUserId(user.id);

      const blockedIds = await getMyBlockedUserIds(user.id);

      if (blockedIds.length === 0) {
        setBlockedUsers([]);
        setIsLoading(false);
        return;
      }

      // 名前を出すために、ブロックした相手のプロフィールをまとめて取得する
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, display_name, part")
        .in("id", blockedIds);

      setBlockedUsers(
        blockedIds.map((id) => {
          const profile = (profiles ?? []).find((row) => row.id === id);
          return {
            id,
            displayName: profile?.display_name || "名前未設定のユーザー",
            part: profile?.part ?? "",
          };
        }),
      );

      setIsLoading(false);
    }

    loadBlocks();
  }, [router]);

  async function handleUnblock(targetUserId, displayName) {
    const isConfirmed = window.confirm(
      `${displayName} さんのブロックを解除します。\n\n` +
        "解除すると、お互いの募集が一覧に表示されるようになり、\n" +
        "参加希望やメッセージのやり取りもできるようになります。",
    );
    if (!isConfirmed) return;

    setErrorMessage("");
    setUnblockingId(targetUserId);

    const error = await unblockUser(currentUserId, targetUserId);

    setUnblockingId(null);

    if (error) {
      setErrorMessage(`ブロックの解除に失敗しました: ${error.message}`);
      return;
    }

    setBlockedUsers((prev) => prev.filter((row) => row.id !== targetUserId));
    setToastMessage("ブロックを解除しました");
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
      <Toast message={toastMessage} onDone={() => setToastMessage("")} />
      <h1>ブロックした人</h1>

      <p className="post-meta">
        ブロックしている間は、お互いの募集が一覧に表示されず、
        参加希望もメッセージも送れません。ブロックしたことは相手に通知されません。
      </p>

      {errorMessage && <p className="error-text">{errorMessage}</p>}

      {blockedUsers.length === 0 ? (
        <p>ブロックしている人はいません。</p>
      ) : (
        <div className="post-list">
          {blockedUsers.map((blockedUser) => (
            <article key={blockedUser.id} className="post-card">
              <p>
                {blockedUser.displayName}
                {blockedUser.part && `（${blockedUser.part}）`}
              </p>
              <div className="button-row">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={unblockingId === blockedUser.id}
                  onClick={() =>
                    handleUnblock(blockedUser.id, blockedUser.displayName)
                  }
                >
                  {unblockingId === blockedUser.id
                    ? "解除中..."
                    : "ブロックを解除する"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="button-row">
        <Link href="/posts" className="button button-secondary">
          募集一覧に戻る
        </Link>
      </div>
    </div>
  );
}

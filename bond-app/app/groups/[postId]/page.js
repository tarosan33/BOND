"use client";

// このファイルの役割:
// グループチャットのページ（"/groups/[募集ID]"）。
// 募集1件につき1つのグループで、ホストと「承諾された応募者」全員が
// まとめてやり取りできる。
//
// 1対1チャット（/chat/[参加希望ID]）とほぼ同じ作りだが、
// 参加者が3人以上になりうるので、相手の吹き出しに発言者の名前を出している。
// 新着メッセージは3秒おきに自動で取得する。

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { getGroupMemberIds } from "@/lib/group";
import { getBlockedUserIds } from "@/lib/blocks";
import Toast from "@/app/components/Toast";

export default function GroupChatPage() {
  const router = useRouter();
  const { postId } = useParams();

  const [currentUserId, setCurrentUserId] = useState(null);
  const [postTitle, setPostTitle] = useState("");
  const [memberNames, setMemberNames] = useState([]);
  // { ユーザーID: 表示名 } … 吹き出しに発言者名を出すために使う
  const [nameById, setNameById] = useState(new Map());
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  // 参加者でない・グループがまだ作られていない場合に true にする
  const [accessDenied, setAccessDenied] = useState(false);
  // 参加者が自分ひとりだけの場合に true にする
  const [isAlone, setIsAlone] = useState(false);

  const bottomRef = useRef(null);

  async function fetchMessages() {
    const { data, error } = await supabase
      .from("group_messages")
      .select("id, sender_id, body, created_at")
      .eq("post_id", postId)
      .order("created_at", { ascending: true });

    if (error) {
      setErrorMessage(`メッセージの取得に失敗しました: ${error.message}`);
      return;
    }

    setMessages(data ?? []);
  }

  useEffect(() => {
    let intervalId;

    async function setup() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.push("/login");
        return;
      }
      setCurrentUserId(user.id);

      const { data: post, error: postError } = await supabase
        .from("recruit_posts")
        .select("id, title, user_id, group_chat_created_at")
        .eq("id", postId)
        .single();

      if (postError || !post) {
        setErrorMessage("募集が見つかりませんでした。");
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      if (!post.group_chat_created_at) {
        setErrorMessage("この募集のグループチャットは、まだ作られていません。");
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      // 参加できる人（ホスト＋承諾された応募者。ブロック相手は除く）を調べ、
      // 自分が含まれるか確認する
      const memberIds = await getGroupMemberIds(postId, post.user_id);
      if (!memberIds.includes(user.id)) {
        // ブロックが理由の場合は、その旨が分かるようにする
        const blockedIds = await getBlockedUserIds(user.id);
        setErrorMessage(
          blockedIds.includes(post.user_id)
            ? "ブロックしているため、このグループチャットには参加できません。（ブロックした人のページから解除できます）"
            : "このグループチャットに参加する権限がありません。",
        );
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      // 参加者が自分ひとりだけ（＝相手が全員ブロック中、または承諾者がいない）
      // の場合は、送っても誰にも届かないので送信欄を出さない
      setIsAlone(memberIds.length <= 1);

      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", memberIds);

      const names = new Map(
        (profiles ?? []).map((profile) => [
          profile.id,
          profile.display_name || "名前未設定のユーザー",
        ])
      );

      setPostTitle(post.title);
      setNameById(names);
      setMemberNames(memberIds.map((id) => names.get(id) ?? "名前未設定のユーザー"));

      await fetchMessages();
      setIsLoading(false);

      intervalId = setInterval(fetchMessages, 3000);
    }

    setup();

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSend(e) {
    e.preventDefault();
    const body = newMessage.trim();
    if (!body || !currentUserId) return;

    setIsSending(true);
    setErrorMessage("");

    const { error } = await supabase.from("group_messages").insert({
      post_id: postId,
      sender_id: currentUserId,
      body,
    });

    setIsSending(false);

    if (error) {
      setErrorMessage(`送信に失敗しました: ${error.message}`);
      return;
    }

    setNewMessage("");
    setToastMessage("送信しました");
    await fetchMessages();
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
        <div className="button-row">
          <Link href="/posts" className="button button-secondary">
            募集一覧に戻る
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <Toast message={toastMessage} onDone={() => setToastMessage("")} />
      <h1>{`「${postTitle}」のグループ`}</h1>
      <p className="post-meta">参加者: {memberNames.join("、")}</p>

      {errorMessage && <p className="error-text">{errorMessage}</p>}

      <div className="chat-messages">
        {messages.length === 0 && <p>まだメッセージがありません。</p>}
        {messages.map((message) => {
          const isMine = message.sender_id === currentUserId;
          return (
            <div
              key={message.id}
              className={`chat-bubble ${
                isMine ? "chat-bubble-own" : "chat-bubble-other"
              }`}
            >
              {/* 3人以上いるので、自分以外の発言には名前を出す */}
              {!isMine && (
                <span className="chat-bubble-name">
                  {nameById.get(message.sender_id) ?? "名前未設定のユーザー"}
                </span>
              )}
              <p>{message.body}</p>
              <span className="chat-bubble-time">
                {new Date(message.created_at).toLocaleString("ja-JP")}
              </span>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {isAlone ? (
        <p className="alert-line">
          このグループには、まだあなた以外の参加者がいません。
          （ブロック中の人は参加者に含まれません）
          参加希望を承諾すると、その人がここに加わります。
        </p>
      ) : (
        <form className="chat-input-row" onSubmit={handleSend}>
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="メッセージを入力"
          />
          <button type="submit" className="button" disabled={isSending}>
            {isSending ? "送信中..." : "送信"}
          </button>
        </form>
      )}
    </div>
  );
}

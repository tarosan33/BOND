"use client";

// このファイルの役割:
// 1対1チャットのページ（"/chat/[参加希望のID]"）。
// 参加希望(applications)1件につき、応募者とホスト（募集の投稿者）の
// 2人だけがやり取りできるチャットになる。
//
// 新着メッセージは3秒おきに自動で取得しにいく（Supabaseのリアルタイム機能は
// 使わず、まずはシンプルな仕組みにしている）。
// チャットを開いている間は、新着メッセージを取得するたびに「今読んだ」
// 時刻を記録し、未読バッジがすぐ消えるようにしている。
//
// 参加希望がお断りされている場合は「読むだけ」の状態にする。
// これまでの会話履歴はそのまま表示し、送信欄だけを出さない。

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { markApplicationAsRead } from "@/lib/chat";
import Toast from "@/app/components/Toast";
import { getBlockedUserIds } from "@/lib/blocks";
import ReportForm from "@/app/components/ReportForm";

export default function ChatPage() {
  const router = useRouter();
  const { applicationId } = useParams();

  const [currentUserId, setCurrentUserId] = useState(null);
  const [partnerName, setPartnerName] = useState("");
  // 通報するときに相手を指定するため、相手のIDも覚えておく
  const [partnerId, setPartnerId] = useState(null);
  const [postTitle, setPostTitle] = useState("");
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  // 参加希望が見つからない・自分に関係ないチャットだった場合に true にする
  const [accessDenied, setAccessDenied] = useState(false);
  // お断り済みで、読むだけの状態になっている場合に true にする
  const [isClosed, setIsClosed] = useState(false);

  // 一番下までスクロールするための目印
  const bottomRef = useRef(null);

  // 新着メッセージを取得して、既読時刻を更新する処理。
  // 初回読み込みと、3秒おきのポーリングの両方から呼ぶ。
  async function fetchMessages(userId) {
    const { data, error } = await supabase
      .from("messages")
      .select("id, sender_id, body, created_at")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: true });

    if (error) {
      setErrorMessage(`メッセージの取得に失敗しました: ${error.message}`);
      return;
    }

    setMessages(data ?? []);
    await markApplicationAsRead(userId, applicationId);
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

      // この参加希望が自分に関係あるものか確認する
      const { data: application, error: applicationError } = await supabase
        .from("applications")
        .select("id, post_id, applicant_id, status")
        .eq("id", applicationId)
        .single();

      if (applicationError || !application) {
        setErrorMessage("参加希望が見つかりませんでした。");
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      // お断りされた参加希望は「読むだけ」にする。
      // これまでの会話履歴は残したまま、送信欄だけを出さない。
      setIsClosed(application.status === "rejected");

      const { data: post } = await supabase
        .from("recruit_posts")
        .select("id, title, user_id")
        .eq("id", application.post_id)
        .single();

      const hostId = post?.user_id;
      const isApplicant = application.applicant_id === user.id;
      const isHost = hostId === user.id;

      if (!isApplicant && !isHost) {
        setErrorMessage("このチャットを見る権限がありません。");
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      setPostTitle(post?.title ?? "");

      // 相手（自分が応募者ならホスト、自分がホストなら応募者）
      const partnerUserId = isApplicant ? hostId : application.applicant_id;

      // ブロック関係にある相手のチャットは開けない。
      // どちらがブロックしたかは区別せず、同じ表示にする
      // （「あなたがブロックされています」と伝わらないようにするため）。
      const blockedIds = await getBlockedUserIds(user.id);
      if (blockedIds.includes(partnerUserId)) {
        setErrorMessage(
          "ブロックしているため、この相手とはやり取りできません。（ブロックした人のページから解除できます）",
        );
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }

      const { data: partnerProfile } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", partnerUserId)
        .single();

      setPartnerName(partnerProfile?.display_name || "名前未設定のユーザー");
      setPartnerId(partnerUserId);

      await fetchMessages(user.id);
      setIsLoading(false);

      intervalId = setInterval(() => fetchMessages(user.id), 3000);
    }

    setup();

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId, router]);

  // メッセージが増えたら一番下までスクロールする
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSend(e) {
    e.preventDefault();
    const body = newMessage.trim();
    if (!body || !currentUserId) return;

    setIsSending(true);
    setErrorMessage("");

    const { error } = await supabase.from("messages").insert({
      application_id: applicationId,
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
    await fetchMessages(currentUserId);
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
      </div>
    );
  }

  return (
    <div className="card">
      <Toast message={toastMessage} onDone={() => setToastMessage("")} />
      <h1>{postTitle ? `「${postTitle}」のチャット` : "チャット"}</h1>
      <p className="post-meta">相手: {partnerName}</p>

      {errorMessage && <p className="error-text">{errorMessage}</p>}

      <div className="chat-messages">
        {messages.length === 0 && <p>まだメッセージがありません。</p>}
        {messages.map((message) => (
          <div
            key={message.id}
            className={`chat-bubble ${
              message.sender_id === currentUserId
                ? "chat-bubble-own"
                : "chat-bubble-other"
            }`}
          >
            <p>{message.body}</p>
            <span className="chat-bubble-time">
              {new Date(message.created_at).toLocaleString("ja-JP")}
            </span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {isClosed ? (
        <p className="post-meta">
          この参加希望はお断りされたため、新しいメッセージは送れません。
          これまでの会話は、そのまま残っています。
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

      {/* 困ったときのために、チャットからも通報できるようにしておく */}
      {partnerId && currentUserId && (
        <ReportForm
          reporterId={currentUserId}
          reportedUserId={partnerId}
          reportedName={partnerName}
        />
      )}
    </div>
  );
}

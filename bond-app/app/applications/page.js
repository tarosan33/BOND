"use client";

// このファイルの役割:
// 参加希望の一覧ページ（"/applications"）。
// 「自分が参加希望を送った募集」と「自分の募集に来た参加希望者」の
// 2つのリストを表示する。各行から、その相手との1対1チャットに移動できる。
// 相手からの新着メッセージを自分がまだ読んでいない場合は「未読」バッジを出す。
// 自分の募集に届いた参加希望のうち、前回このページを開いた後に届いたものには
// 「新着」バッジを出す（このページを開くと、その時点で確認済みになる）。
//
// 届いた参加希望には「承諾する」「お断りする」ボタンを出し、ホストが返事を
// できるようにする。送った側には、その結果を状態バッジとして表示する。
//
// 一覧の並び順は「未読があるもの → やり取りが新しいもの」の順にして、
// 対応が必要なチャットが上に来るようにしている。

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { getUnreadApplicationIds, getLastMessageTimes } from "@/lib/chat";
import {
  getApplicationsLastReadAt,
  markApplicationsPageAsRead,
  respondToApplication,
  APPLICATION_STATUS_LABELS,
} from "@/lib/applications";
import Toast from "@/app/components/Toast";

// 一覧の並び順を決める関数。
// ①未読があるものを一番上に
// ②その次は、最後にメッセージがあった時刻が新しい順
// ③まだメッセージが1件もないものは、参加希望が届いた時刻を代わりに使う
// （時刻は "2026-09-02T04:00:00Z" のような文字列なので、文字列の比較で
//   そのまま新しい順に並べられる）
function sortByRecentActivity(rows) {
  return [...rows].sort((a, b) => {
    if (a.unread !== b.unread) return a.unread ? -1 : 1;

    const aTime = a.lastMessageAt ?? a.createdAt;
    const bTime = b.lastMessageAt ?? b.createdAt;
    return bTime.localeCompare(aTime);
  });
}

export default function ApplicationsPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  // 自分が送った参加希望（相手の募集タイトル・投稿者名つき）
  const [sentApplications, setSentApplications] = useState([]);
  // 自分の募集に届いた参加希望（応募者の表示名つき）
  const [receivedApplications, setReceivedApplications] = useState([]);
  const [toastMessage, setToastMessage] = useState("");
  // 返事のボタンを押してから応答が返るまでのあいだ、二重で押せないようにする
  const [respondingId, setRespondingId] = useState(null);

  useEffect(() => {
    async function loadApplications() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.push("/login");
        return;
      }

      // ----- 自分が送った参加希望 -----
      const { data: sentRows, error: sentError } = await supabase
        .from("applications")
        .select("id, created_at, post_id, status")
        .eq("applicant_id", user.id)
        .order("created_at", { ascending: false });

      if (sentError) {
        setErrorMessage(`参加希望の取得に失敗しました: ${sentError.message}`);
        setIsLoading(false);
        return;
      }

      const sentPostIds = [...new Set(sentRows.map((row) => row.post_id))];
      const { data: sentPosts } = sentPostIds.length
        ? await supabase
            .from("recruit_posts")
            .select("id, title, user_id, group_chat_created_at")
            .in("id", sentPostIds)
        : { data: [] };

      const hostIds = [
        ...new Set((sentPosts ?? []).map((post) => post.user_id)),
      ];
      const { data: hostProfiles } = hostIds.length
        ? await supabase
            .from("profiles")
            .select("id, display_name")
            .in("id", hostIds)
        : { data: [] };

      const postById = new Map((sentPosts ?? []).map((post) => [post.id, post]));
      const hostNameById = new Map(
        (hostProfiles ?? []).map((profile) => [profile.id, profile.display_name])
      );

      // ----- 自分の募集に届いた参加希望 -----
      const { data: myPosts } = await supabase
        .from("recruit_posts")
        .select("id, title")
        .eq("user_id", user.id);

      const myPostIds = (myPosts ?? []).map((post) => post.id);

      const { data: receivedRows } = myPostIds.length
        ? await supabase
            .from("applications")
            .select("id, created_at, post_id, applicant_id, status")
            .in("post_id", myPostIds)
            .order("created_at", { ascending: false })
        : { data: [] };

      const applicantIds = [
        ...new Set((receivedRows ?? []).map((row) => row.applicant_id)),
      ];
      const { data: applicantProfiles } = applicantIds.length
        ? await supabase
            .from("profiles")
            .select("id, display_name")
            .in("id", applicantIds)
        : { data: [] };

      const myPostTitleById = new Map(
        (myPosts ?? []).map((post) => [post.id, post.title])
      );
      const applicantNameById = new Map(
        (applicantProfiles ?? []).map((profile) => [
          profile.id,
          profile.display_name,
        ])
      );

      // ----- 未読チャットの判定 -----
      const allApplicationIds = [
        ...sentRows.map((row) => row.id),
        ...(receivedRows ?? []).map((row) => row.id),
      ];
      const unreadIds = await getUnreadApplicationIds(user.id, allApplicationIds);

      // 並び替えに使う「最後にメッセージがあった時刻」をまとめて取得する
      const lastMessageTimes = await getLastMessageTimes(allApplicationIds);

      // ----- 新着の参加希望の判定 -----
      // 「前回このページを開いた時刻」より後に届いた参加希望を新着として扱う。
      // 判定に使ったら、この時点で「今開いた」ことを記録しておく
      // （そうしないと、この後で作る isNew の判定基準がずれてしまう）。
      const lastReadAt = await getApplicationsLastReadAt(user.id);
      await markApplicationsPageAsRead(user.id);

      setSentApplications(
        sortByRecentActivity(
          sentRows.map((row) => {
            const post = postById.get(row.post_id);
            return {
              id: row.id,
              createdAt: row.created_at,
              postTitle: post?.title ?? "(削除された募集)",
              hostName: post
                ? hostNameById.get(post.user_id) || "名前未設定のユーザー"
                : "-",
              hostId: post?.user_id ?? null,
              postId: row.post_id,
              // 承諾されていて、かつホストがグループを作っていれば入口を出す
              hasGroupChat: Boolean(post?.group_chat_created_at),
              unread: unreadIds.has(row.id),
              status: row.status ?? "pending",
              lastMessageAt: lastMessageTimes.get(row.id) ?? null,
            };
          })
        )
      );

      setReceivedApplications(
        sortByRecentActivity(
          (receivedRows ?? []).map((row) => ({
            id: row.id,
            createdAt: row.created_at,
            postTitle: myPostTitleById.get(row.post_id) ?? "(削除された募集)",
            applicantName:
              applicantNameById.get(row.applicant_id) || "名前未設定のユーザー",
            applicantId: row.applicant_id,
            unread: unreadIds.has(row.id),
            isNew: !lastReadAt || row.created_at > lastReadAt,
            status: row.status ?? "pending",
            lastMessageAt: lastMessageTimes.get(row.id) ?? null,
          }))
        )
      );

      setIsLoading(false);
    }

    loadApplications();
  }, [router]);

  // 「承諾する」「お断りする」を押したときの処理。
  // データベースの状態を更新し、成功したら画面の表示も書き換える。
  //
  // お断りすると、そのチャットは「読むだけ」の状態になる
  // （これまでの会話履歴は残るが、新しいメッセージは送れなくなる）。
  // 取り消せない操作なので、実行前に必ず確認ダイアログを出す。
  async function handleRespond(applicationId, status, applicantName) {
    if (status === "rejected") {
      const isConfirmed = window.confirm(
        `${applicantName} さんの参加希望をお断りします。\n\n` +
          "お断りすると、お互いに新しいメッセージを送れなくなります。\n" +
          "（これまでの会話履歴は残り、読み返すことはできます）\n" +
          "元に戻すことはできません。よろしいですか？"
      );
      if (!isConfirmed) return;
    }

    setErrorMessage("");
    setRespondingId(applicationId);

    const error = await respondToApplication(applicationId, status);

    setRespondingId(null);

    if (error) {
      setErrorMessage(`返事の保存に失敗しました: ${error.message}`);
      return;
    }

    setReceivedApplications((prev) =>
      prev.map((application) =>
        application.id === applicationId
          ? { ...application, status }
          : application
      )
    );
    setToastMessage(
      status === "accepted" ? "参加希望を承諾しました" : "参加希望をお断りしました"
    );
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
      <h1>参加希望</h1>
      {errorMessage && <p className="error-text">{errorMessage}</p>}

      <h2>自分が送った参加希望</h2>
      {sentApplications.length === 0 ? (
        <p>まだ参加希望を送っていません。</p>
      ) : (
        <div className="post-list">
          {sentApplications.map((application) => (
            <article key={application.id} className="post-card">
              <p>{application.postTitle}</p>
              <p className="post-meta">
                投稿者:{" "}
                {application.hostId ? (
                  <Link href={`/users/${application.hostId}`}>
                    {application.hostName}
                  </Link>
                ) : (
                  application.hostName
                )}
              </p>
              <div className="button-row">
                {/* お断り後も、これまでの会話は読み返せる（送信だけできない） */}
                <Link href={`/chat/${application.id}`} className="button">
                  {application.status === "rejected"
                    ? "チャット履歴"
                    : "チャット"}
                </Link>
                {/* 承諾され、ホストがグループを作っていればそこにも入れる */}
                {application.status === "accepted" &&
                  application.hasGroupChat && (
                    <Link
                      href={`/groups/${application.postId}`}
                      className="button button-secondary"
                    >
                      グループチャット
                    </Link>
                  )}
                <span className={`badge badge-${application.status}`}>
                  {APPLICATION_STATUS_LABELS[application.status]}
                </span>
                {application.unread && application.status !== "rejected" && (
                  <span className="badge badge-open">未読</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <h2>自分の募集に届いた参加希望</h2>
      {receivedApplications.length === 0 ? (
        <p>まだ参加希望は届いていません。</p>
      ) : (
        <div className="post-list">
          {receivedApplications.map((application) => (
            <article key={application.id} className="post-card">
              <p>{application.postTitle}</p>
              <p className="post-meta">
                応募者:{" "}
                <Link href={`/users/${application.applicantId}`}>
                  {application.applicantName}
                </Link>
              </p>
              <div className="button-row">
                {/* お断り後も、これまでの会話は読み返せる（送信だけできない） */}
                <Link href={`/chat/${application.id}`} className="button">
                  {application.status === "rejected"
                    ? "チャット履歴"
                    : "チャット"}
                </Link>
                {application.isNew && (
                  <span className="badge badge-open">新着</span>
                )}
                {application.unread && application.status !== "rejected" && (
                  <span className="badge badge-open">未読</span>
                )}
              </div>

              {/* まだ返事をしていない場合だけボタンを出し、返事後は結果を表示する */}
              {application.status === "pending" ? (
                <div className="button-row">
                  <button
                    type="button"
                    className="button"
                    disabled={respondingId === application.id}
                    onClick={() => handleRespond(application.id, "accepted")}
                  >
                    承諾する
                  </button>
                  <button
                    type="button"
                    className="button button-danger"
                    disabled={respondingId === application.id}
                    onClick={() =>
                      handleRespond(
                        application.id,
                        "rejected",
                        application.applicantName
                      )
                    }
                  >
                    お断りする
                  </button>
                </div>
              ) : (
                <div className="button-row">
                  <span className={`badge badge-${application.status}`}>
                    {APPLICATION_STATUS_LABELS[application.status]}
                  </span>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

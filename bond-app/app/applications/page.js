"use client";

// このファイルの役割:
// 参加希望の一覧ページ（"/applications"）。
// 「自分が参加希望を送った募集」と「自分の募集に来た参加希望者」を、
// [届いた] [送った] のラベルを付けて1つのリストにまとめて表示する
// （2つに分けて上下に並べると、下のリストを見るのにスクロールが必要なため）。
// 各行から、その相手との1対1チャットに移動できる。
// 相手からの新着メッセージを自分がまだ読んでいない場合は「未読」バッジを出す。
// 自分の募集に届いた参加希望のうち、前回このページを開いた後に届いたものには
// 「新着」バッジを出す（このページを開くと、その時点で確認済みになる）。
//
// 届いた参加希望には「承諾する」「お断りする」ボタンを出し、ホストが返事を
// できるようにする。送った側には、その結果を状態バッジとして表示する。
//
// 一覧は、対応が必要なものが上に来るように並べている。
//   ・届いた参加希望: 返事待ち → 未読 → やり取りが新しい順
//   ・送った参加希望: 未読 → やり取りが新しい順

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { getUnreadApplicationIds, getLastMessageTimes } from "@/lib/chat";
import {
  getApplicationsLastReadAt,
  markApplicationsPageAsRead,
  respondToApplication,
  markPartFilled,
  APPLICATION_STATUS_LABELS,
} from "@/lib/applications";
import Toast from "@/app/components/Toast";
import { getBlockedUserIds } from "@/lib/blocks";

// 一覧の並び順を決める関数。届いた分・送った分の両方でこれを使う。
// ①返事がまだ（pending）のものを最優先で一番上に
//   （届いた分は自分が返事をすべきもの、送った分は相手の返事を待っているもの）
// ②その次は、未読メッセージがあるもの
// ③最後に、やり取りが新しい順
//   （時刻は "2026-09-02T04:00:00Z" のような文字列なので、文字列の比較で
//     そのまま新しい順に並べられる）
function sortPendingFirst(rows) {
  return [...rows].sort((a, b) => {
    const aPending = a.status === "pending";
    const bPending = b.status === "pending";
    if (aPending !== bPending) return aPending ? -1 : 1;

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

      // ブロック関係にある相手とのやり取りは、この一覧に出さない
      const blockedIds = await getBlockedUserIds(user.id);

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

      const postById = new Map(
        (sentPosts ?? []).map((post) => [post.id, post]),
      );
      const hostNameById = new Map(
        (hostProfiles ?? []).map((profile) => [
          profile.id,
          profile.display_name,
        ]),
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
      // 承諾したときにパートを「決定済み」にするため、応募者のパートも取得する
      const { data: applicantProfiles } = applicantIds.length
        ? await supabase
            .from("profiles")
            .select("id, display_name, part")
            .in("id", applicantIds)
        : { data: [] };

      const myPostTitleById = new Map(
        (myPosts ?? []).map((post) => [post.id, post.title]),
      );
      const applicantNameById = new Map(
        (applicantProfiles ?? []).map((profile) => [
          profile.id,
          profile.display_name,
        ]),
      );
      const applicantPartById = new Map(
        (applicantProfiles ?? []).map((profile) => [profile.id, profile.part]),
      );

      // ----- 未読チャットの判定 -----
      const allApplicationIds = [
        ...sentRows.map((row) => row.id),
        ...(receivedRows ?? []).map((row) => row.id),
      ];
      const unreadIds = await getUnreadApplicationIds(
        user.id,
        allApplicationIds,
      );

      // 並び替えに使う「最後にメッセージがあった時刻」をまとめて取得する
      const lastMessageTimes = await getLastMessageTimes(allApplicationIds);

      // ----- 新着の参加希望の判定 -----
      // 「前回このページを開いた時刻」より後に届いた参加希望を新着として扱う。
      // 判定に使ったら、この時点で「今開いた」ことを記録しておく
      // （そうしないと、この後で作る isNew の判定基準がずれてしまう）。
      const lastReadAt = await getApplicationsLastReadAt(user.id);
      await markApplicationsPageAsRead(user.id);

      // 相手がブロック関係にある行を取り除いてから画面に渡す
      const isBlockedPartner = (partnerId) =>
        partnerId && blockedIds.includes(partnerId);

      setSentApplications(
        sortPendingFirst(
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
          }),
        ).filter((application) => !isBlockedPartner(application.hostId)),
      );

      setReceivedApplications(
        sortPendingFirst(
          (receivedRows ?? [])
            .filter((row) => !isBlockedPartner(row.applicant_id))
            .map((row) => ({
              id: row.id,
              createdAt: row.created_at,
              postTitle: myPostTitleById.get(row.post_id) ?? "(削除された募集)",
              applicantName:
                applicantNameById.get(row.applicant_id) ||
                "名前未設定のユーザー",
              applicantId: row.applicant_id,
              applicantPart: applicantPartById.get(row.applicant_id) ?? "",
              postId: row.post_id,
              unread: unreadIds.has(row.id),
              isNew: !lastReadAt || row.created_at > lastReadAt,
              status: row.status ?? "pending",
              lastMessageAt: lastMessageTimes.get(row.id) ?? null,
            })),
        ),
      );

      setIsLoading(false);
    }

    loadApplications();
  }, [router]);

  // 「承諾する」「お断りする」を押したときの処理。
  // データベースの状態を更新し、成功したら画面の表示も書き換える。
  //
  // 承諾すると、その人のパートを募集の「決定済み」に自動で切り替える
  // （ドラムの人を承諾したら、募集の「ドラム: 募集中」が「決定済み」になる）。
  //
  // お断りすると、そのチャットは「読むだけ」の状態になる
  // （これまでの会話履歴は残るが、新しいメッセージは送れなくなる）。
  // 取り消せない操作なので、実行前に必ず確認ダイアログを出す。
  async function handleRespond(
    applicationId,
    status,
    applicantName,
    applicantPart,
    postId,
  ) {
    if (status === "rejected") {
      const isConfirmed = window.confirm(
        `${applicantName} さんの参加希望をお断りします。\n\n` +
          "お断りすると、お互いに新しいメッセージを送れなくなります。\n" +
          "（これまでの会話履歴は残り、読み返すことはできます）\n" +
          "元に戻すことはできません。よろしいですか？",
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

    // 返事をしたので、その行は「返事待ち」ではなくなる。
    // 並べ替え直して、まだ返事をしていないものが上に来るようにする。
    setReceivedApplications((prev) =>
      sortPendingFirst(
        prev.map((application) =>
          application.id === applicationId
            ? { ...application, status }
            : application,
        ),
      ),
    );

    if (status !== "accepted") {
      setToastMessage("参加希望をお断りしました");
      return;
    }

    // 承諾したので、その人のパートを「決定済み」にする。
    // 募集していないパートや、すでに決まっているパートの場合は 0 件になる。
    const filledCount = await markPartFilled(postId, applicantPart);
    setToastMessage(
      filledCount > 0
        ? `参加希望を承諾し、${applicantPart}を決定済みにしました`
        : "参加希望を承諾しました",
    );
  }

  // 「送った分」と「届いた分」を1つのリストにまとめて、対応が必要な順に並べる。
  // どちらのリストかは各行の [届いた] [送った] ラベルで見分ける。
  // 2つに分けて上下に並べると、下のリストを見るのにスクロールが必要なため。
  const allApplications = sortPendingFirst([
    ...receivedApplications.map((application) => ({
      ...application,
      kind: "received",
    })),
    ...sentApplications.map((application) => ({
      ...application,
      kind: "sent",
    })),
  ]);

  // 上部に出すサマリー（何件対応が必要かを最初に伝える）
  const pendingReceivedCount = receivedApplications.filter(
    (application) => application.status === "pending",
  ).length;
  const unreadCount = allApplications.filter(
    (application) => application.unread,
  ).length;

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

      {/* 何件対応が必要かを、リストを読む前に伝える */}
      <p className="summary-line">
        {allApplications.length === 0
          ? "参加希望はまだありません。"
          : `全${allApplications.length}件` +
            (pendingReceivedCount > 0
              ? ` ／ あなたの返事待ち ${pendingReceivedCount}件`
              : "") +
            (unreadCount > 0 ? ` ／ 未読 ${unreadCount}件` : "")}
      </p>

      {allApplications.length === 0 ? (
        <p>
          募集一覧から参加希望を送るか、自分の募集に応募が来るとここに表示されます。
        </p>
      ) : (
        <div className="post-list">
          {allApplications.map((application) => {
            const isReceived = application.kind === "received";
            const isPending = application.status === "pending";

            return (
              <article
                key={application.id}
                // 返事がまだのものは、対応が必要なので枠を目立たせる
                className={`post-card ${isPending ? "post-card-pending" : ""}`}
              >
                <div className="application-head">
                  {/* どちらの立場の参加希望かを、一目で分かるようにする */}
                  <span
                    className={`kind-tag ${
                      isReceived ? "kind-received" : "kind-sent"
                    }`}
                  >
                    {isReceived ? "届いた" : "送った"}
                  </span>
                  <span className="application-title">
                    {application.postTitle}
                  </span>
                </div>

                {isPending && (
                  <p className="alert-line">
                    {isReceived
                      ? "返事をお待たせしています"
                      : "相手の返事を待っています"}
                  </p>
                )}

                <p className="post-meta">
                  {isReceived ? (
                    <>
                      応募者:{" "}
                      <Link href={`/users/${application.applicantId}`}>
                        {application.applicantName}
                      </Link>
                      {application.applicantPart &&
                        `（${application.applicantPart}）`}
                    </>
                  ) : (
                    <>
                      投稿者:{" "}
                      {application.hostId ? (
                        <Link href={`/users/${application.hostId}`}>
                          {application.hostName}
                        </Link>
                      ) : (
                        application.hostName
                      )}
                    </>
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
                  {!isReceived &&
                    application.status === "accepted" &&
                    application.hasGroupChat && (
                      <Link
                        href={`/groups/${application.postId}`}
                        className="button button-secondary"
                      >
                        グループチャット
                      </Link>
                    )}

                  {/* 届いた分は、返事がまだなら承諾・お断りのボタンを出す */}
                  {isReceived && isPending && (
                    <>
                      <button
                        type="button"
                        className="button"
                        disabled={respondingId === application.id}
                        onClick={() =>
                          handleRespond(
                            application.id,
                            "accepted",
                            application.applicantName,
                            application.applicantPart,
                            application.postId,
                          )
                        }
                      >
                        承諾する
                        {application.applicantPart &&
                          `（${application.applicantPart}）`}
                      </button>
                      <button
                        type="button"
                        className="button button-danger"
                        disabled={respondingId === application.id}
                        onClick={() =>
                          handleRespond(
                            application.id,
                            "rejected",
                            application.applicantName,
                          )
                        }
                      >
                        お断りする
                      </button>
                    </>
                  )}

                  {/* 返事が済んでいれば、その結果を出す */}
                  {!isPending && (
                    <span className={`badge badge-${application.status}`}>
                      {APPLICATION_STATUS_LABELS[application.status]}
                    </span>
                  )}

                  {isReceived && application.isNew && (
                    <span className="badge badge-alert">新着</span>
                  )}
                  {application.unread && application.status !== "rejected" && (
                    <span className="badge badge-alert">未読</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

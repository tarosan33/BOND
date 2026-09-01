"use client";

// このファイルの役割:
// 参加希望の一覧ページ（"/applications"）。
// 「自分が参加希望を送った募集」と「自分の募集に来た参加希望者」の
// 2つのリストを表示する。チャット機能はまだ無いので、今のところは
// 一覧の確認のみ。

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

export default function ApplicationsPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  // 自分が送った参加希望（相手の募集タイトル・投稿者名つき）
  const [sentApplications, setSentApplications] = useState([]);
  // 自分の募集に届いた参加希望（応募者の表示名つき）
  const [receivedApplications, setReceivedApplications] = useState([]);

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
        .select("id, created_at, post_id")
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
            .select("id, title, user_id")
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

      setSentApplications(
        sentRows.map((row) => {
          const post = postById.get(row.post_id);
          return {
            id: row.id,
            createdAt: row.created_at,
            postTitle: post?.title ?? "(削除された募集)",
            hostName: post
              ? hostNameById.get(post.user_id) || "名前未設定のユーザー"
              : "-",
          };
        })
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
            .select("id, created_at, post_id, applicant_id")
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

      setReceivedApplications(
        (receivedRows ?? []).map((row) => ({
          id: row.id,
          createdAt: row.created_at,
          postTitle: myPostTitleById.get(row.post_id) ?? "(削除された募集)",
          applicantName:
            applicantNameById.get(row.applicant_id) || "名前未設定のユーザー",
        }))
      );

      setIsLoading(false);
    }

    loadApplications();
  }, [router]);

  if (isLoading) {
    return (
      <div className="card">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="card">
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
              <p className="post-meta">投稿者: {application.hostName}</p>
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
              <p className="post-meta">応募者: {application.applicantName}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

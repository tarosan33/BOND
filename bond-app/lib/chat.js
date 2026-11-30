// このファイルの役割:
// チャットの未読判定に使う共通処理をまとめる。
// ナビゲーションバー（全体の未読件数）と /applications（チャットごとの
// 未読バッジ）の両方から同じロジックを使うので、ここに1箇所だけ置く。

import { supabase } from "@/lib/supabaseClient";

// ログイン中のユーザーが当事者になっている参加希望(applications)のIDを、
// 「自分が送った分」「自分の募集に届いた分」の両方からまとめて取得する。
export async function getMyApplicationIds(userId) {
  const { data: sentRows } = await supabase
    .from("applications")
    .select("id")
    .eq("applicant_id", userId);

  const { data: myPosts } = await supabase
    .from("recruit_posts")
    .select("id")
    .eq("user_id", userId);

  const myPostIds = (myPosts ?? []).map((post) => post.id);

  const { data: receivedRows } = myPostIds.length
    ? await supabase.from("applications").select("id").in("post_id", myPostIds)
    : { data: [] };

  const ids = new Set([
    ...(sentRows ?? []).map((row) => row.id),
    ...(receivedRows ?? []).map((row) => row.id),
  ]);

  return [...ids];
}

// 渡された参加希望IDのうち、未読（相手からのメッセージで、まだ自分の
// 既読時刻（chat_reads.last_read_at）より後に届いているもの）が
// あるものだけをSetにして返す。
export async function getUnreadApplicationIds(userId, applicationIds, blockedIds = []) {
  if (applicationIds.length === 0) return new Set();

  const { data: readRows } = await supabase
    .from("chat_reads")
    .select("application_id, last_read_at")
    .eq("user_id", userId)
    .in("application_id", applicationIds);

  const lastReadAtById = new Map(
    (readRows ?? []).map((row) => [row.application_id, row.last_read_at])
  );

  const { data: messageRows } = await supabase
    .from("messages")
    .select("application_id, created_at, sender_id")
    .in("application_id", applicationIds)
    .neq("sender_id", userId);

  const unread = new Set();
  for (const message of messageRows ?? []) {
    if (blockedIds.includes(message.sender_id)) continue;
    const lastReadAt = lastReadAtById.get(message.application_id);
    if (!lastReadAt || message.created_at > lastReadAt) {
      unread.add(message.application_id);
    }
  }
  return unread;
}

// 渡された参加希望IDごとに、「最後にメッセージが送られた時刻」を
// { 参加希望ID: 時刻 } の形で返す。送り主は問わない（自分の送信も含む）。
// /applications の並び替え（やり取りが新しいものを上に出す）に使う。
export async function getLastMessageTimes(applicationIds) {
  if (applicationIds.length === 0) return new Map();

  const { data } = await supabase
    .from("messages")
    .select("application_id, created_at")
    .in("application_id", applicationIds);

  const lastTimeById = new Map();
  for (const message of data ?? []) {
    const current = lastTimeById.get(message.application_id);
    if (!current || message.created_at > current) {
      lastTimeById.set(message.application_id, message.created_at);
    }
  }
  return lastTimeById;
}

// 「今、自分がこのチャットを読んだ」ことを記録する。
// すでに記録があれば上書き（upsert）する。
export async function markApplicationAsRead(userId, applicationId) {
  await supabase
    .from("chat_reads")
    .upsert(
      { application_id: applicationId, user_id: userId, last_read_at: new Date().toISOString() },
      { onConflict: "application_id,user_id" }
    );
}

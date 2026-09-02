// このファイルの役割:
// 「自分の募集に新しい参加希望が届いたか」の判定に使う共通処理をまとめる。
// ナビゲーションバー（全体の件数バッジ）と /applications（新着バッジ）の
// 両方から同じロジックを使うので、ここに1箇所だけ置く。
// 考え方は lib/chat.js の未読判定（chat_reads）と同じで、
// 「最後に /applications を開いた時刻」を application_reads に記録しておき、
// それより後に届いた参加希望を「新着」とみなす。

import { supabase } from "@/lib/supabaseClient";

// 参加希望の状態。データベースの status 列にこの値が入る。
// pending  = まだホストが返事をしていない
// accepted = ホストが承諾した
// rejected = ホストがお断りした
export const APPLICATION_STATUS_LABELS = {
  pending: "返事待ち",
  accepted: "承諾済み",
  rejected: "お断り",
};

// ホスト（募集の投稿者）が参加希望に返事をする。
// status には "accepted"（承諾）か "rejected"（お断り）を渡す。
export async function respondToApplication(applicationId, status) {
  const { error } = await supabase
    .from("applications")
    .update({ status })
    .eq("id", applicationId);

  return error;
}

// ログイン中のユーザーが最後に "/applications" を開いて確認した時刻を返す。
// 一度も開いたことがなければ null を返す。
export async function getApplicationsLastReadAt(userId) {
  const { data } = await supabase
    .from("application_reads")
    .select("last_read_at")
    .eq("user_id", userId)
    .maybeSingle();

  return data?.last_read_at ?? null;
}

// 自分の募集に届いた参加希望のうち、lastReadAt より後に届いたものの件数を返す。
// lastReadAt が null（まだ一度も確認したことがない）の場合は、
// これまで届いた分すべてを「新着」として扱う。
export async function getNewApplicationCount(userId, lastReadAt) {
  const { data: myPosts } = await supabase
    .from("recruit_posts")
    .select("id")
    .eq("user_id", userId);

  const myPostIds = (myPosts ?? []).map((post) => post.id);
  if (myPostIds.length === 0) return 0;

  let query = supabase.from("applications").select("id").in("post_id", myPostIds);
  if (lastReadAt) {
    query = query.gt("created_at", lastReadAt);
  }

  const { data: newRows } = await query;
  return (newRows ?? []).length;
}

// 「今、自分が /applications を開いて確認した」ことを記録する。
// すでに記録があれば上書き（upsert）する。
export async function markApplicationsPageAsRead(userId) {
  await supabase
    .from("application_reads")
    .upsert(
      { user_id: userId, last_read_at: new Date().toISOString() },
      { onConflict: "user_id" }
    );
}

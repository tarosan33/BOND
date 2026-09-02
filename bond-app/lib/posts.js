// このファイルの役割:
// 「前回 /posts を見た後に、新しい募集が投稿されたか」の判定に使う
// 共通処理をまとめる。ナビゲーションバー（件数バッジ）と /posts（新着バッジ）の
// 両方から同じロジックを使うので、ここに1箇所だけ置く。
//
// 考え方は lib/applications.js の新着判定と同じで、
// 「最後に /posts を開いた時刻」を post_reads に記録しておき、
// それより後に投稿された募集を「新着」とみなす。
// 自分の投稿は、自分で書いたものなので新着に数えない。

import { supabase } from "@/lib/supabaseClient";

// ログイン中のユーザーが最後に "/posts" を開いて確認した時刻を返す。
// 一度も開いたことがなければ null を返す。
export async function getPostsLastReadAt(userId) {
  const { data } = await supabase
    .from("post_reads")
    .select("last_read_at")
    .eq("user_id", userId)
    .maybeSingle();

  return data?.last_read_at ?? null;
}

// lastReadAt より後に投稿された、他の人の募集の件数を返す。
// lastReadAt が null（まだ一度も見たことがない）の場合は、
// これまでの他の人の募集をすべて「新着」として扱う。
export async function getNewPostCount(userId, lastReadAt) {
  let query = supabase
    .from("recruit_posts")
    .select("id")
    .neq("user_id", userId);

  if (lastReadAt) {
    query = query.gt("created_at", lastReadAt);
  }

  const { data } = await query;
  return (data ?? []).length;
}

// 「今、自分が /posts を開いて確認した」ことを記録する。
// すでに記録があれば上書き（upsert）する。
export async function markPostsPageAsRead(userId) {
  await supabase
    .from("post_reads")
    .upsert(
      { user_id: userId, last_read_at: new Date().toISOString() },
      { onConflict: "user_id" }
    );
}

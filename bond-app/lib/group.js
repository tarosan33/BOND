// このファイルの役割:
// グループチャットに関する共通処理をまとめる。
//
// グループチャットは「募集1件につき1つ」で、参加者は
//   ・その募集を出したホスト
//   ・その募集で「承諾」された応募者全員
// になる。参加者の一覧は applications（承諾済み）から自動的に決まるので、
// メンバー管理用のテーブルは作っていない。
//
// グループを「作る」操作は、recruit_posts の group_chat_created_at に
// 作成時刻を入れることで表している（この列が空なら、まだ作られていない）。

import { supabase } from "@/lib/supabaseClient";

// ホストがグループチャットを作る（作成時刻を記録する）。
export async function createGroupChat(postId) {
  const { error } = await supabase
    .from("recruit_posts")
    .update({ group_chat_created_at: new Date().toISOString() })
    .eq("id", postId);

  return error;
}

// その募集のグループチャットに参加できる人のID一覧を返す。
// （ホスト1人 ＋ 承諾された応募者たち）
export async function getGroupMemberIds(postId, hostId) {
  const { data } = await supabase
    .from("applications")
    .select("applicant_id")
    .eq("post_id", postId)
    .eq("status", "accepted");

  const ids = new Set([hostId, ...(data ?? []).map((row) => row.applicant_id)]);
  return [...ids];
}

// その募集で「承諾済み」の参加希望が何件あるかを返す。
// 1件以上あれば、ホストの画面に「グループチャットを作る」ボタンを出す。
export async function getAcceptedCount(postId) {
  const { data } = await supabase
    .from("applications")
    .select("id")
    .eq("post_id", postId)
    .eq("status", "accepted");

  return (data ?? []).length;
}

// このファイルの役割:
// ブロック機能の共通処理をまとめる。
//
// ブロックは「自分が相手をブロックした」という片方向の記録だが、
// 効果は双方向にする（自分から相手が見えなくなり、相手からも自分が見えなくなる）。
// 片方向だと「ブロックしたのに相手からは見える」状態になり、
// 安全のための機能として意味がなくなるため。
//
// 使う側は getBlockedUserIds() で「関わりを断つべき相手のID一覧」を取り、
// 募集一覧などから除外する。

import { supabase } from "@/lib/supabaseClient";

// 自分に関係するブロックを両方向ぶんまとめて、相手のIDの配列で返す。
//   ・自分がブロックした相手
//   ・自分をブロックした相手
export async function getBlockedUserIds(userId) {
  const { data: iBlocked } = await supabase
    .from("blocks")
    .select("blocked_id")
    .eq("blocker_id", userId);

  const { data: blockedMe } = await supabase
    .from("blocks")
    .select("blocker_id")
    .eq("blocked_id", userId);

  const ids = new Set([
    ...(iBlocked ?? []).map((row) => row.blocked_id),
    ...(blockedMe ?? []).map((row) => row.blocker_id),
  ]);

  return [...ids];
}

// 自分がブロックした相手だけを返す（ブロック解除の一覧に使う）。
export async function getMyBlockedUserIds(userId) {
  const { data } = await supabase
    .from("blocks")
    .select("blocked_id")
    .eq("blocker_id", userId);

  return (data ?? []).map((row) => row.blocked_id);
}

// 相手をブロックする。
export async function blockUser(userId, targetUserId) {
  const { error } = await supabase
    .from("blocks")
    .insert({ blocker_id: userId, blocked_id: targetUserId });

  return error;
}

// ブロックを解除する。
export async function unblockUser(userId, targetUserId) {
  const { error } = await supabase
    .from("blocks")
    .delete()
    .eq("blocker_id", userId)
    .eq("blocked_id", targetUserId);

  return error;
}

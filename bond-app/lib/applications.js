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

// 参加希望を承諾したときに、その人のパートの枠を1つだけ「決定済み」にする。
// 例: ギターを2人募集していて1人を承諾したら、2枠のうち1枠だけが決定済みになる。
//
// 「募集中の行を1つ選んでから、そのIDだけを更新する」という2段階にしている。
// 条件（パート名と状態）でまとめて更新すると、募集中の枠が
// すべて決定済みになってしまうため。
//
// 更新した件数（0か1）を返すので、呼び出し側で結果が分かる。
export async function markPartFilled(postId, part) {
  if (!part) return 0;

  // まず「募集中」の枠を1つだけ探す
  const { data: openRows } = await supabase
    .from("recruit_post_parts")
    .select("id")
    .eq("post_id", postId)
    .eq("part", part)
    .eq("status", "open")
    .limit(1);

  // その人のパートを募集していない、またはすでに全枠が埋まっている
  if (!openRows || openRows.length === 0) return 0;

  const { data } = await supabase
    .from("recruit_post_parts")
    .update({ status: "filled" })
    .eq("id", openRows[0].id)
    .select("id");

  return (data ?? []).length;
}

// 自分の募集に届いた「いちばん新しい参加希望」の内容を返す。
// 通知に「誰から・どの募集に」届いたのかを出すために使う。
// 対象がなければ null を返す。
export async function getLatestNewApplication(userId, lastReadAt, blockedIds = []) {
  const { data: myPosts } = await supabase
    .from("recruit_posts")
    .select("id, title")
    .eq("user_id", userId);

  const myPostIds = (myPosts ?? []).map((post) => post.id);
  if (myPostIds.length === 0) return null;

  let query = supabase
    .from("applications")
    .select("id, post_id, applicant_id, created_at")
    .in("post_id", myPostIds)
    .order("created_at", { ascending: false })
    .limit(1);

  if (blockedIds.length) {
    query = query.not("applicant_id", "in", `(${blockedIds.join(",")})`);
  }
  if (lastReadAt) {
    query = query.gt("created_at", lastReadAt);
  }

  const { data: rows } = await query;
  if (!rows || rows.length === 0) return null;

  const application = rows[0];

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, part")
    .eq("id", application.applicant_id)
    .maybeSingle();

  const postTitle =
    (myPosts ?? []).find((post) => post.id === application.post_id)?.title ?? "";

  return {
    applicantName: profile?.display_name || "名前未設定のユーザー",
    applicantPart: profile?.part ?? "",
    postTitle,
  };
}

// 自分が送った参加希望の「今の状態」を { 参加希望ID: 状態 } の形で返す。
// ナビゲーションバーがこれを数秒おきに取得し、前回と見比べて
// 「返事が来た」ことに気づくために使う。
export async function getMySentApplicationStatuses(userId, blockedIds = []) {
  const { data } = await supabase
    .from("applications")
    .select("id, status, recruit_posts(user_id)")
    .eq("applicant_id", userId);

  const visible = (data ?? []).filter((row) => !blockedIds.includes(row.recruit_posts?.user_id));
  return new Map(visible.map((row) => [row.id, row.status ?? "pending"]));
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
export async function getNewApplicationCount(userId, lastReadAt, blockedIds = []) {
  const { data: myPosts } = await supabase
    .from("recruit_posts")
    .select("id")
    .eq("user_id", userId);

  const myPostIds = (myPosts ?? []).map((post) => post.id);
  if (myPostIds.length === 0) return 0;

  let query = supabase.from("applications").select("id").in("post_id", myPostIds);
  if (blockedIds.length) {
    query = query.not("applicant_id", "in", `(${blockedIds.join(",")})`);
  }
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

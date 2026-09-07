// このファイルの役割:
// 通報機能の共通処理をまとめる。
//
// 通報は「運営（＝アプリの管理者）に知らせる」ためのもので、
// データベースに記録するだけ。相手には一切通知されない。
// 記録の確認は、SupabaseのTable Editorで reports テーブルを開いて行う。
//
// ブロック（自分で相手を遮断する）とは目的が違うので、別の機能にしている。
// 迷惑な相手には「通報」と「ブロック」の両方をしてもらうのが望ましい。

import { supabase } from "@/lib/supabaseClient";

// 通報の理由の選択肢。データベースにはこの文字列がそのまま入る。
export const REPORT_REASONS = [
  "迷惑な行為・しつこい連絡",
  "なりすまし・虚偽のプロフィール",
  "不適切な発言・攻撃的な内容",
  "業者・勧誘・宣伝",
  "その他",
];

// 通報を送る。
// reportedUserId: 通報される人 / reason: 上の選択肢 / detail: 補足（任意）
export async function reportUser(reporterId, reportedUserId, reason, detail) {
  const { error } = await supabase.from("reports").insert({
    reporter_id: reporterId,
    reported_id: reportedUserId,
    reason,
    detail: detail || null,
  });

  return error;
}

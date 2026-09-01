// このファイルの役割:
// Supabase（認証・データベース）に接続するための「窓口」を1つだけ作るファイル。
// 他のページはこのファイルから supabase をインポートして使う。
// こうすることで、接続設定を1箇所にまとめられる。

import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// .env.local が正しく設定されていない場合に、原因がすぐわかるようにする
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Supabaseの接続情報が見つかりません。.env.local に NEXT_PUBLIC_SUPABASE_URL と NEXT_PUBLIC_SUPABASE_ANON_KEY を設定してください。README.md を参照。"
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

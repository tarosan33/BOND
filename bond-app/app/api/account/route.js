import { createClient } from "@supabase/supabase-js";

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const reply = (message, status) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

export async function DELETE(request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply("ログインし直してください。", 401);
  const body = await request.json().catch(() => null);
  if (body?.confirm !== true || typeof body.password !== "string" || !body.password) {
    return reply("削除の確認とパスワードが必要です。", 400);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !adminKey) return reply("現在、退会処理を利用できません。", 503);

  try {
    const auth = createClient(url, anonKey, options).auth;
    const { data: { user }, error } = await auth.getUser(token);
    if (error || !user?.email) return reply("ログインし直してください。", 401);
    const verified = await auth.signInWithPassword({ email: user.email, password: body.password });
    if (verified.error?.status === 429) return reply("時間をおいてお試しください。", 429);
    if (verified.error || verified.data.user?.id !== user.id) return reply("パスワードを確認してください。", 403);
    const admin = createClient(url, adminKey, options);
    const { error: deletionError } = await admin.auth.admin.deleteUser(user.id);
    if (deletionError) return reply("退会を完了できませんでした。時間をおいて再度お試しください。", 503);
    return reply("退会しました。", 200);
  } catch {
    return reply("通信を確認して再度お試しください。", 503);
  }
}

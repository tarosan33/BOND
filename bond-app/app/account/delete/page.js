"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export default function DeleteAccountPage() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setError("退会するアカウントでログインしてください。"); return; }
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ password, confirm: true }),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.message); return; }
      setDone(true);
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      if (!done) setError("処理結果を確認できませんでした。通信状態を確認してください。");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }
  if (done) return <section className="card"><h1>退会しました</h1><Link href="/">トップに戻る</Link></section>;
  return <section className="card">
    <h1>BONDを退会する</h1>
    <p>プロフィール・募集・参加希望・自分の投稿したメッセージを削除します。自分の募集や参加希望にひもづくチャットは、相手の画面からも消えます。削除後は復元できません。</p>
    <form className="form" onSubmit={submit}>
      <label>現在のパスワード<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
      <label><input type="checkbox" required />削除される内容を確認しました</label>
      {error && <p role="alert" className="error-text">{error}</p>}
      <button className="button" disabled={busy}>{busy ? "削除中…" : "アカウントを削除して退会する"}</button>
      <Link href="/profile">プロフィールに戻る</Link>
    </form>
  </section>;
}

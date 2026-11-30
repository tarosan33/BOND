"use client";

// このファイルの役割:
// 新規登録ページ（"/signup"）。
// メールアドレスとパスワードを入力してもらい、Supabaseにアカウントを作成する。
// 登録に成功したら、プロフィール入力ページへ移動する。

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";

export default function SignupForm({ published }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [awaitingEmail, setAwaitingEmail] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    const { data, error } = await supabase.auth.signUp({ email, password });

    setIsSubmitting(false);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    if (!data.session) {
      setPassword("");
      setAwaitingEmail(true);
      return;
    }
    router.push("/profile");
  }

  if (awaitingEmail) return (
    <section className="card" role="status">
      <h1>確認メールをご確認ください</h1>
      <p>登録手続きを進めるには、届いたメールの確認リンクを開いてください。届かないときは迷惑メールフォルダも確認してください。</p>
      <Link href="/login">ログインへ</Link>
    </section>
  );

  return (
    <div className="card">
      <h1>新規登録</h1>
      <form onSubmit={handleSubmit} className="form">
        <label>
          メールアドレス
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          パスワード（6文字以上）
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {published && <label><input type="checkbox" required /> <Link href="/terms" target="_blank">利用規約</Link>に同意し、<Link href="/privacy" target="_blank">プライバシーポリシー</Link>を確認しました。</label>}
        {errorMessage && <p className="error-text">{errorMessage}</p>}
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? "登録中..." : "登録する"}
        </button>
      </form>
      <p>
        すでにアカウントをお持ちの方は <Link href="/login">こちら</Link>
      </p>
    </div>
  );
}

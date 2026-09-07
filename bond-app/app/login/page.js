"use client";

// このファイルの役割:
// ログインページ（"/login"）。
// 登録済みのメールアドレスとパスワードでログインする。
// ログインに成功したら、プロフィールページへ移動する。

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    setIsSubmitting(false);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    router.push("/profile");
  }

  return (
    <div className="card">
      <h1>ログイン</h1>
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
          パスワード
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {errorMessage && <p className="error-text">{errorMessage}</p>}
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? "ログイン中..." : "ログインする"}
        </button>
      </form>
      <p>
        <Link href="/forgot-password">パスワードをお忘れの方</Link>
      </p>
      <p>
        アカウントをお持ちでない方は <Link href="/signup">こちら</Link>
      </p>
    </div>
  );
}

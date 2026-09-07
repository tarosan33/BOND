"use client";

// このファイルの役割:
// 新しいパスワードを設定するページ（"/reset-password"）。
// パスワード再設定メールのリンクを押すと、この画面が開く。
//
// 仕組み: メールのリンクを踏むと、Supabaseが自動的に一時的なログイン状態を作る。
// その状態で updateUser({ password }) を呼ぶと、パスワードを変更できる。
// つまり「リンクを踏んだ人＝メールを受け取れた本人」として扱われる。
//
// リンクを踏まずに直接このURLを開いた場合は、その一時的なログイン状態がないので、
// やり直してもらう案内を出す。

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [passwordAgain, setPasswordAgain] = useState("");
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    // メールのリンクから来た場合、ここでログイン状態になっている
    async function checkSession() {
      const { data } = await supabase.auth.getSession();
      setIsReady(Boolean(data.session));
      setIsLoading(false);
    }

    checkSession();

    // リンクを踏んだ直後は、セッションの準備が少し遅れることがある。
    // 状態が変わったら受け取れるように、変化も監視しておく。
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session) setIsReady(true);
      },
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");

    if (password !== passwordAgain) {
      setErrorMessage("2つのパスワードが一致しません。");
      return;
    }

    setIsSubmitting(true);

    const { error } = await supabase.auth.updateUser({ password });

    setIsSubmitting(false);

    if (error) {
      setErrorMessage(`パスワードの変更に失敗しました: ${error.message}`);
      return;
    }

    setIsDone(true);
  }

  if (isLoading) {
    return (
      <div className="card">
        <p>読み込み中...</p>
      </div>
    );
  }

  if (isDone) {
    return (
      <div className="card">
        <h1>パスワードを変更しました</h1>
        <p>新しいパスワードでログインできます。</p>
        <div className="button-row">
          <button
            type="button"
            className="button"
            onClick={async () => {
              // 一時的なログイン状態を解除してから、ログイン画面へ移動する
              await supabase.auth.signOut();
              router.push("/login");
            }}
          >
            ログイン画面へ
          </button>
        </div>
      </div>
    );
  }

  // メールのリンクを踏まずに直接開いた場合
  if (!isReady) {
    return (
      <div className="card">
        <h1>リンクの有効期限が切れています</h1>
        <p>
          パスワード再設定のリンクが無効か、有効期限が切れています。
          お手数ですが、もう一度やり直してください。
        </p>
        <div className="button-row">
          <Link href="/forgot-password" className="button">
            再設定メールを送り直す
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h1>新しいパスワードを設定</h1>
      <p>新しいパスワードを2回入力してください。</p>

      <form onSubmit={handleSubmit} className="form">
        <label>
          新しいパスワード（6文字以上）
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label>
          もう一度入力
          <input
            type="password"
            required
            minLength={6}
            value={passwordAgain}
            onChange={(e) => setPasswordAgain(e.target.value)}
          />
        </label>
        {errorMessage && <p className="error-text">{errorMessage}</p>}
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? "変更中..." : "パスワードを変更する"}
        </button>
      </form>
    </div>
  );
}

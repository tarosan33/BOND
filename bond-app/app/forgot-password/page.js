"use client";

// このファイルの役割:
// パスワードを忘れたときの入り口（"/forgot-password"）。
// メールアドレスを入力すると、Supabaseから「パスワード再設定用のメール」が届く。
// そのメールのリンクを押すと /reset-password が開き、新しいパスワードを決められる。
//
// 注意: 登録されていないメールアドレスを入れても「送信しました」と表示する。
// 「そのアドレスは登録されている／されていない」が分かってしまうと、
// 誰が使っているかを外部から調べられてしまうため。

import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    // メールのリンクを押したあと、どの画面に戻すかを指定する。
    // window.location.origin は、今開いているアドレス（例: http://35.77.35.244:3000）。
    // この戻り先は、Supabaseの設定にも登録しておく必要がある。
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    setIsSubmitting(false);

    if (error) {
      setErrorMessage(`メールの送信に失敗しました: ${error.message}`);
      return;
    }

    setIsSent(true);
  }

  if (isSent) {
    return (
      <div className="card">
        <h1>パスワード再設定のメールを送りました</h1>
        <p>
          {email} 宛に、パスワードを再設定するためのメールを送りました。
          メール内のリンクを押して、新しいパスワードを設定してください。
        </p>
        <div className="notice">
          <p className="notice-title">メールが届かないときは</p>
          <ul>
            <li>迷惑メールフォルダに入っていないか確認してください。</li>
            <li>
              短時間に何度も送ると、送信の上限に達してしばらく送れなくなります。
              1通目が届くまで、しばらく待ってください。
            </li>
            <li>
              入力したメールアドレスで登録していない場合、メールは届きません。
            </li>
          </ul>
        </div>
        <div className="button-row">
          <Link href="/login" className="button">
            ログイン画面に戻る
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h1>パスワードをお忘れの方</h1>
      <p>
        登録したメールアドレスを入力してください。
        パスワードを再設定するためのリンクをメールでお送りします。
      </p>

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
        {errorMessage && <p className="error-text">{errorMessage}</p>}
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? "送信中..." : "再設定メールを送る"}
        </button>
      </form>

      <p>
        <Link href="/login">ログイン画面に戻る</Link>
      </p>
    </div>
  );
}

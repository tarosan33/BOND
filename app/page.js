// このファイルの役割:
// トップページ（"/"）。アプリの説明と、新規登録・ログインへの導線を出すだけの
// シンプルなページ。ログイン状態のチェックはしていない。

import Link from "next/link";

export default function Home() {
  return (
    <div className="card">
      <h1>BOND</h1>
      <p>バンドマン専用マッチングアプリ（開発中のMVP）</p>
      <p>
        まずはプロフィールを登録して、バンドメンバー探しの準備をしましょう。
      </p>
      <div className="button-row">
        <Link href="/signup" className="button">
          新規登録
        </Link>
        <Link href="/login" className="button button-secondary">
          ログイン
        </Link>
      </div>
    </div>
  );
}

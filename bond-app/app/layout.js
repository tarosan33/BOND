// このファイルの役割:
// すべてのページに共通する土台（HTMLの外枠）。
// ここに置いたもの（NavBar・globals.css）は、どのページを開いても必ず表示される。

import "./globals.css";
import Link from "next/link";
import NavBar from "./components/NavBar";

export const metadata = {
  title: "BOND - バンドマン専用マッチングアプリ",
  description: "バンドメンバーを見つけるためのアプリ（開発中のMVP）",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ja">
      <body>
        <NavBar />
        <main className="page-container">{children}</main>
        <footer className="page-container"><nav aria-label="サービスについて">
          <Link href="/terms">利用規約</Link>　<Link href="/privacy">プライバシーポリシー</Link>　<Link href="/account/delete">退会手続き</Link>
        </nav></footer>
      </body>
    </html>
  );
}

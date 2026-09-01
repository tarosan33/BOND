// このファイルの役割:
// すべてのページに共通する土台（HTMLの外枠）。
// ここに置いたもの（NavBar・globals.css）は、どのページを開いても必ず表示される。

import "./globals.css";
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
      </body>
    </html>
  );
}

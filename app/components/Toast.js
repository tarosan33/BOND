"use client";

// このファイルの役割:
// 「参加希望を送りました」のような、画面下に数秒だけ表示される
// 小さな通知（トースト）を出す共通の部品。
// message が渡されたら表示し、3秒後に自動で onDone を呼んで消える。

import { useEffect } from "react";

export default function Toast({ message, onDone }) {
  useEffect(() => {
    if (!message) return;
    const timerId = setTimeout(onDone, 3000);
    return () => clearTimeout(timerId);
  }, [message, onDone]);

  if (!message) return null;

  return <div className="toast">{message}</div>;
}

"use client";

// このファイルの役割:
// 「参加希望を送りました」のような、画面下に数秒だけ表示される
// 通知（トースト）を出す共通の部品。
// message が渡されたら表示し、4.5秒後に自動で onDone を呼んで消える。
//
// 見落とされないよう、下からせり上がる動きを付けている。
// （動きを減らす設定にしている人には、CSS側で動きを出さないようにしている）

import { useEffect, useRef } from "react";
import Link from "next/link";

export default function Toast({ message, onDone, href }) {
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!message) return;
    const timerId = setTimeout(() => onDoneRef.current(), 4500);
    return () => clearTimeout(timerId);
  }, [message]);

  if (!message) return null;

  const content = (
    <>
      <span className="toast-mark" aria-hidden="true">
        !
      </span>
      <span className="toast-body">{message}</span>
      {href && <span className="toast-action">見る →</span>}
    </>
  );

  // href が渡されたときは、押すとその画面に移動できる通知にする
  // （「届きました」と言われても、どこを見ればよいか分からないのを防ぐため）
  if (href) {
    return (
      <Link className="toast toast-link" role="status" href={href} onClick={onDone}>
        {content}
      </Link>
    );
  }

  // role="status" を付けると、画面読み上げソフトにも通知として伝わる
  return (
    <div className="toast" role="status">
      {content}
    </div>
  );
}

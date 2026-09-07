"use client";

// このファイルの役割:
// 相手を通報するためのフォーム。プロフィールページやチャット画面など、
// 複数の場所から同じ形で使えるように部品にしている。
//
// 「通報する」ボタンを押すと入力欄が開き、理由を選んで送信する。
// 送信した内容は reports テーブルに記録されるだけで、相手には通知されない。

import { useState } from "react";
import { REPORT_REASONS, reportUser } from "@/lib/reports";

export default function ReportForm({
  reporterId,
  reportedUserId,
  reportedName,
  onReported,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [detail, setDetail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  // 送信済みかどうか（同じ画面で何度も送らせないため）
  const [isSent, setIsSent] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");
    setIsSending(true);

    const error = await reportUser(reporterId, reportedUserId, reason, detail);

    setIsSending(false);

    if (error) {
      setErrorMessage(`通報の送信に失敗しました: ${error.message}`);
      return;
    }

    setIsSent(true);
    setIsOpen(false);
    setDetail("");
    onReported?.();
  }

  if (isSent) {
    return (
      <p className="post-meta">
        通報を受け付けました。内容を確認します。相手には通知されていません。
      </p>
    );
  }

  if (!isOpen) {
    return (
      <div className="button-row">
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setIsOpen(true)}
        >
          通報する
        </button>
      </div>
    );
  }

  return (
    <div className="report-form">
      <p className="notice-title">
        {reportedName ? `${reportedName} さんを通報する` : "通報する"}
      </p>
      <p className="post-meta">
        送信した内容は運営だけが確認します。相手には通知されません。
        やり取りを止めたい場合は、あわせて「ブロック」もご利用ください。
      </p>

      <form onSubmit={handleSubmit} className="form">
        <label>
          理由
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            {REPORT_REASONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label>
          詳しい状況（任意）
          <textarea
            rows={3}
            placeholder="いつ・どんなことがあったかを書いていただけると、確認しやすくなります"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
          />
        </label>

        {errorMessage && <p className="error-text">{errorMessage}</p>}

        <div className="button-row">
          <button type="submit" className="button" disabled={isSending}>
            {isSending ? "送信中..." : "通報を送信する"}
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setIsOpen(false)}
          >
            やめる
          </button>
        </div>
      </form>
    </div>
  );
}

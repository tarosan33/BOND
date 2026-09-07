"use client";

// このファイルの役割:
// メンバー募集の一覧ページ（"/posts"）。
// 全員の募集投稿を新しい順に表示する。各投稿には投稿者の表示名、
// 参考音源（YouTube URLがあれば埋め込み表示）、パートごとの募集状況を出す。
//
// 自分が投稿したものだけは、パートごとの状態（募集中／決定済み）を
// その場のプルダウンで変更できる。メンバーが決まっていく様子を
// 投稿後も更新していけるようにするため。
//
// 他の人の投稿には「参加希望」ボタンを表示し、押すと applications
// テーブルに応募の記録を1件作る。すでに応募済みの投稿には
// ボタンの代わりに「応募済み」と表示する。
//
// 自分の投稿には「編集」「削除」ボタンも表示する。
// 「編集」は /posts/[投稿ID]/edit に移動する。
// 「削除」は、その募集に届いた参加希望やチャットも一緒に消えるため、
// 押したときに確認ダイアログでその点を知らせる。
//
// パート・ジャンル・エリアで一覧を絞り込む機能もここにある。
// 投稿はいったん全件取得しておき、絞り込みはブラウザ側（この画面のJavaScript）
// で行う。件数が少ないうちはこの方が仕組みがシンプルなため。

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { getYoutubeEmbedUrl } from "@/lib/youtube";
import {
  PART_OPTIONS,
  getRegionByPrefecture,
  summarizeParts,
  PURPOSE_OPTIONS,
  FREQUENCY_OPTIONS,
} from "@/lib/constants";
import AreaSelect from "@/app/components/AreaSelect";
import GenreCheckboxes from "@/app/components/GenreCheckboxes";
import Toast from "@/app/components/Toast";
import { getPostsLastReadAt, markPostsPageAsRead } from "@/lib/posts";
import { createGroupChat } from "@/lib/group";
import { getBlockedUserIds } from "@/lib/blocks";

// 募集の期限を過ぎているかどうか。
// deadline は "2026-09-30" のような日付。その日の終わりまでは有効とする
// （当日中はまだ応募できるようにするため）。
function isPastDeadline(post) {
  if (!post.deadline) return false;

  const today = new Date();
  const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  return post.deadline < todayText;
}

// 次のどちらかに当てはまったら、その募集は終了とみなす。
//   ・募集しているパートが「すべて決定済み」になった
//   ・募集の期限を過ぎた
// どちらも応募できない状態なので、一覧では下部に送り、
// 参加希望ボタンも出さない。
function isPostClosed(post) {
  const parts = post.recruit_post_parts ?? [];
  const allFilled =
    parts.length > 0 && parts.every((partRow) => partRow.status === "filled");

  return allFilled || isPastDeadline(post);
}

// 同じパートが複数ある場合に、「1人目」「2人目」の目印を付ける。
// 1人しか募集していないパートには、番号を付けない（かえって分かりにくいため）。
function numberSamePartRows(partRows) {
  const totalByPart = new Map();
  for (const partRow of partRows ?? []) {
    totalByPart.set(partRow.part, (totalByPart.get(partRow.part) ?? 0) + 1);
  }

  const seenByPart = new Map();
  return (partRows ?? []).map((partRow) => {
    const seen = (seenByPart.get(partRow.part) ?? 0) + 1;
    seenByPart.set(partRow.part, seen);

    const total = totalByPart.get(partRow.part);
    return { ...partRow, label: total > 1 ? ` ${seen}人目` : "" };
  });
}

// 募集中の投稿を先に、終了した投稿を後ろに並べ替える。
// （JavaScriptの並べ替えは同じ値の順序を保つので、その中では新しい順のまま）
function sortClosedLast(list) {
  return [...list].sort(
    (a, b) => Number(isPostClosed(a)) - Number(isPostClosed(b)),
  );
}

export default function PostsPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [posts, setPosts] = useState([]);
  // 「自分の投稿かどうか」を判定するために、ログイン中のユーザーIDを覚えておく
  const [currentUserId, setCurrentUserId] = useState(null);
  // すでに参加希望を送った投稿のIDの集合（ボタンの出し分けに使う）
  const [appliedPostIds, setAppliedPostIds] = useState(new Set());
  // 参加希望ボタンを押してから応答が返るまでのあいだ、二重送信を防ぐ
  const [applyingPostId, setApplyingPostId] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  // 削除ボタンを押してから応答が返るまでのあいだ、二重で押せないようにする
  const [deletingPostId, setDeletingPostId] = useState(null);
  // グループチャット作成中の投稿ID（同じく二重押し防止）
  const [creatingGroupPostId, setCreatingGroupPostId] = useState(null);

  // 絞り込み条件。パート・エリアは「未選択=すべて」、ジャンルは複数選択可。
  const [filterPart, setFilterPart] = useState("");
  const [filterGenres, setFilterGenres] = useState([]);
  const [filterArea, setFilterArea] = useState("");
  // 目的・頻度での絞り込み（未選択=すべて）
  const [filterPurpose, setFilterPurpose] = useState("");
  const [filterFrequency, setFilterFrequency] = useState("");
  // 自分のプロフィールに登録したパート（絞り込みの目印に使う）
  const [myPart, setMyPart] = useState("");
  // 「自分のパートを募集している投稿だけ」に絞るかどうか
  const [onlyMyPart, setOnlyMyPart] = useState(false);

  useEffect(() => {
    async function loadPosts() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        router.push("/login");
        return;
      }
      setCurrentUserId(user.id);

      // 自分のパートを取得しておく（「自分のパートの募集だけ」を出す絞り込みに使う）
      const { data: myProfile } = await supabase
        .from("profiles")
        .select("part")
        .eq("id", user.id)
        .maybeSingle();

      setMyPart(myProfile?.part ?? "");

      // ブロックしている相手・自分をブロックしている相手の投稿は一覧に出さない
      const blockedIds = await getBlockedUserIds(user.id);

      // 投稿本体と、それに紐づくパートの募集状況を一緒に取得する
      const { data: postRows, error: postsError } = await supabase
        .from("recruit_posts")
        .select(
          "id, title, genres, area, youtube_url, description, user_id, created_at, group_chat_created_at, purpose, frequency, deadline, recruit_post_parts(id, part, status)",
        )
        .order("created_at", { ascending: false });

      if (postsError) {
        setErrorMessage(`投稿の取得に失敗しました: ${postsError.message}`);
        setIsLoading(false);
        return;
      }

      // ブロック関係にある相手の投稿を、ここで取り除く
      const visiblePosts = postRows.filter(
        (post) => !blockedIds.includes(post.user_id),
      );

      // 投稿が1件もないときは、投稿者名を引く必要がないのでここで終わる
      if (visiblePosts.length === 0) {
        setPosts([]);
        setIsLoading(false);
        return;
      }

      // 投稿者の表示名を出すため、投稿者のIDをまとめて profiles から引く
      const userIds = [...new Set(visiblePosts.map((post) => post.user_id))];
      const { data: profileRows } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", userIds);

      const displayNameById = new Map(
        (profileRows ?? []).map((profile) => [
          profile.id,
          profile.display_name,
        ]),
      );

      // 前回このページを見た時刻より後に投稿された、他の人の募集を「新着」とする。
      // 判定に使ったら、この時点で「今見た」ことを記録しておく。
      const lastReadAt = await getPostsLastReadAt(user.id);
      await markPostsPageAsRead(user.id);

      // 自分の投稿について、「承諾済み」の応募者が何人いるかを数える。
      // 1人以上いれば「グループチャットを作る」ボタンを出す。
      const myPostIds = visiblePosts
        .filter((post) => post.user_id === user.id)
        .map((post) => post.id);

      const { data: acceptedRows } = myPostIds.length
        ? await supabase
            .from("applications")
            .select("post_id, applicant_id")
            .in("post_id", myPostIds)
            .eq("status", "accepted")
        : { data: [] };

      // ブロック中の人はグループに入れないので、人数に数えない。
      // （数えてしまうと、自分ひとりだけのグループを作れてしまう）
      const acceptedCountByPostId = new Map();
      for (const row of acceptedRows ?? []) {
        if (blockedIds.includes(row.applicant_id)) continue;
        acceptedCountByPostId.set(
          row.post_id,
          (acceptedCountByPostId.get(row.post_id) ?? 0) + 1,
        );
      }

      const merged = visiblePosts.map((post) => ({
        ...post,
        hostName: displayNameById.get(post.user_id) || "名前未設定のユーザー",
        isNew:
          post.user_id !== user.id &&
          (!lastReadAt || post.created_at > lastReadAt),
        acceptedCount: acceptedCountByPostId.get(post.id) ?? 0,
      }));

      setPosts(merged);

      // 自分がすでに参加希望を送った投稿のIDを取得しておく
      const { data: applicationRows } = await supabase
        .from("applications")
        .select("post_id")
        .eq("applicant_id", user.id);

      setAppliedPostIds(
        new Set((applicationRows ?? []).map((row) => row.post_id)),
      );

      setIsLoading(false);
    }

    loadPosts();
  }, [router]);

  // 「参加希望」ボタンを押したときの処理。applications テーブルに1行作る。
  async function handleApply(postId) {
    setErrorMessage("");
    setApplyingPostId(postId);

    const { error } = await supabase
      .from("applications")
      .insert({ post_id: postId, applicant_id: currentUserId });

    setApplyingPostId(null);

    if (error) {
      setErrorMessage(`参加希望の送信に失敗しました: ${error.message}`);
      return;
    }

    setAppliedPostIds((prev) => new Set(prev).add(postId));
    setToastMessage("参加希望を送りました");
  }

  // 「グループチャットを作る」を押したときの処理。
  // 作成後は、ホストと承諾された応募者がグループチャットを使えるようになる。
  async function handleCreateGroup(postId) {
    setErrorMessage("");
    setCreatingGroupPostId(postId);

    const error = await createGroupChat(postId);

    setCreatingGroupPostId(null);

    if (error) {
      setErrorMessage(`グループチャットの作成に失敗しました: ${error.message}`);
      return;
    }

    setPosts((prevPosts) =>
      prevPosts.map((post) =>
        post.id === postId
          ? { ...post, group_chat_created_at: new Date().toISOString() }
          : post,
      ),
    );
    setToastMessage("グループチャットを作成しました");
  }

  // 「削除」ボタンを押したときの処理。
  // 削除すると、この募集に届いた参加希望やチャットも一緒に消えるため
  // （データベース側が連鎖して削除する設定になっている）、
  // 実行前に必ず確認ダイアログを出す。
  async function handleDelete(postId, postTitle) {
    const isConfirmed = window.confirm(
      `募集「${postTitle}」を削除します。\n\n` +
        "この募集に届いた参加希望と、チャットのやり取りもすべて消えます。\n" +
        "元に戻すことはできません。削除してよろしいですか？",
    );
    if (!isConfirmed) return;

    setErrorMessage("");
    setDeletingPostId(postId);

    const { error } = await supabase
      .from("recruit_posts")
      .delete()
      .eq("id", postId);

    setDeletingPostId(null);

    if (error) {
      setErrorMessage(`削除に失敗しました: ${error.message}`);
      return;
    }

    // 画面からもすぐ消す（再読み込みしなくてよいようにするため）
    setPosts((prevPosts) => prevPosts.filter((post) => post.id !== postId));
    setToastMessage("募集を削除しました");
  }

  // 自分の投稿のパート状態を変更したときの処理。
  // データベースを更新し、成功したら画面の表示も書き換える。
  async function handleStatusChange(postId, partRowId, newStatus) {
    setErrorMessage("");

    const { error } = await supabase
      .from("recruit_post_parts")
      .update({ status: newStatus })
      .eq("id", partRowId);

    if (error) {
      setErrorMessage(`状態の変更に失敗しました: ${error.message}`);
      return;
    }

    setPosts((prevPosts) =>
      prevPosts.map((post) =>
        post.id !== postId
          ? post
          : {
              ...post,
              recruit_post_parts: post.recruit_post_parts.map((partRow) =>
                partRow.id === partRowId
                  ? { ...partRow, status: newStatus }
                  : partRow,
              ),
            },
      ),
    );
  }

  // 絞り込み条件に合う投稿だけを残す。
  // パート: 選んだパートを「募集中」で探している投稿だけ。
  //   すでに「決定済み」のパートは、応募しても入れないので対象から外す。
  // ジャンル: 選んだジャンルのうち、どれか1つでも含む投稿（複数選んだ場合はOR条件）
  // エリア: 選んだ都道府県と一致する投稿だけ
  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      const matchesPart =
        !filterPart ||
        post.recruit_post_parts.some(
          (partRow) => partRow.part === filterPart && partRow.status === "open",
        );

      const matchesGenres =
        filterGenres.length === 0 ||
        filterGenres.some((genre) => post.genres?.includes(genre));

      const matchesArea = !filterArea || post.area === filterArea;

      // 「自分のパートの募集だけ」がオンのときは、自分のパートを
      // 「募集中」で探している投稿だけを残す
      const matchesMyPart =
        !onlyMyPart ||
        !myPart ||
        post.recruit_post_parts.some(
          (partRow) => partRow.part === myPart && partRow.status === "open",
        );

      const matchesPurpose = !filterPurpose || post.purpose === filterPurpose;
      const matchesFrequency =
        !filterFrequency || post.frequency === filterFrequency;

      return (
        matchesPart &&
        matchesGenres &&
        matchesArea &&
        matchesMyPart &&
        matchesPurpose &&
        matchesFrequency
      );
    });
  }, [
    posts,
    filterPart,
    filterGenres,
    filterArea,
    onlyMyPart,
    myPart,
    filterPurpose,
    filterFrequency,
  ]);

  // 絞り込んだ結果を「自分の募集」と「他の人の募集」に分ける。
  // 自分の投稿は管理するもの、他の人の投稿は応募先を探すもので目的が違うため、
  // 画面上でも別の見出しに分けて表示する。
  const myPosts = useMemo(
    () =>
      sortClosedLast(
        filteredPosts.filter((post) => post.user_id === currentUserId),
      ),
    [filteredPosts, currentUserId],
  );

  const otherPosts = useMemo(
    () =>
      sortClosedLast(
        filteredPosts.filter((post) => post.user_id !== currentUserId),
      ),
    [filteredPosts, currentUserId],
  );

  function handleResetFilters() {
    setFilterPart("");
    setFilterGenres([]);
    setFilterArea("");
    setOnlyMyPart(false);
    setFilterPurpose("");
    setFilterFrequency("");
  }

  if (isLoading) {
    return (
      <div className="card">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="card">
      <Toast message={toastMessage} onDone={() => setToastMessage("")} />
      <h1>メンバー募集一覧</h1>
      <div className="button-row">
        <Link href="/posts/new" className="button">
          募集を投稿する
        </Link>
      </div>

      {errorMessage && <p className="error-text">{errorMessage}</p>}

      <div className="form filter-form">
        {/* プロフィールにパートを登録していれば、自分向けの募集をすぐ探せる */}
        {myPart && (
          <label className="filter-mypart">
            <input
              type="checkbox"
              checked={onlyMyPart}
              onChange={(e) => setOnlyMyPart(e.target.checked)}
            />
            自分のパート（{myPart}）を募集している投稿だけ
          </label>
        )}

        <label>
          パート
          <select
            value={filterPart}
            onChange={(e) => setFilterPart(e.target.value)}
          >
            <option value="">すべて</option>
            {/* 選んだパートを「募集中」で探している投稿だけが残る */}
            {PART_OPTIONS.map((part) => (
              <option key={part} value={part}>
                {part}
              </option>
            ))}
          </select>
          <span className="field-note">
            そのパートを「募集中」の投稿だけが表示されます（決定済みは除く）
          </span>
        </label>

        <GenreCheckboxes
          value={filterGenres}
          onChange={setFilterGenres}
          legend="ジャンルで絞り込み（複数選択可）"
        />

        <label>
          エリア
          <AreaSelect value={filterArea} onChange={setFilterArea} />
        </label>

        <label>
          活動の目的
          <select
            value={filterPurpose}
            onChange={(e) => setFilterPurpose(e.target.value)}
          >
            <option value="">すべて</option>
            {PURPOSE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label>
          活動の頻度
          <select
            value={filterFrequency}
            onChange={(e) => setFilterFrequency(e.target.value)}
          >
            <option value="">すべて</option>
            {FREQUENCY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <div className="button-row">
          <button
            type="button"
            className="button button-secondary"
            onClick={handleResetFilters}
          >
            絞り込みをリセット
          </button>
        </div>
      </div>

      {posts.length === 0 && !errorMessage && <p>まだ募集投稿がありません。</p>}

      {/* 自分の募集と、他の人の募集を別の見出しに分けて表示する。
          自分の投稿は「管理するもの」、他の人の投稿は「応募先を探すもの」で
          目的が違うため、混ざらないようにしている。 */}
      <h2 className="section-heading">自分の募集</h2>
      {myPosts.length === 0 ? (
        <p className="post-meta">
          まだ自分の募集はありません（絞り込み条件に合うものがない場合も含みます）。
        </p>
      ) : (
        <div className="post-list">{myPosts.map(renderPostCard)}</div>
      )}

      <h2 className="section-heading">みんなの募集</h2>
      {otherPosts.length === 0 ? (
        <p className="post-meta">条件に合う他の人の募集はありません。</p>
      ) : (
        <div className="post-list">{otherPosts.map(renderPostCard)}</div>
      )}
    </div>
  );

  function renderPostCard(post) {
    const embedUrl = getYoutubeEmbedUrl(post.youtube_url);
    const region = getRegionByPrefecture(post.area);
    const isMyPost = post.user_id === currentUserId;
    const closed = isPostClosed(post);

    return (
      <article
        key={post.id}
        className={`post-card ${isMyPost ? "post-card-mine" : ""} ${
          closed ? "post-card-closed" : ""
        }`}
      >
        <h2>
          {post.title}
          {closed && (
            <span className="badge badge-filled post-new-badge">募集終了</span>
          )}
          {post.isNew && !closed && (
            <span className="badge badge-open post-new-badge">新着</span>
          )}
        </h2>
        <p className="post-meta">
          投稿者: <Link href={`/users/${post.user_id}`}>{post.hostName}</Link>
          {post.genres?.length > 0 && ` ／ ジャンル: ${post.genres.join("・")}`}
          {post.area && ` ／ エリア: ${region ? `${region} ` : ""}${post.area}`}
        </p>

        {/* 応募する前に「自分に合うか」を判断できるようにする情報 */}
        {(post.purpose || post.frequency || post.deadline) && (
          <p className="post-meta">
            {post.purpose && `目的: ${post.purpose}`}
            {post.frequency && ` ／ 頻度: ${post.frequency}`}
            {post.deadline &&
              ` ／ 募集期限: ${post.deadline}${
                isPastDeadline(post) ? "（期限切れ）" : ""
              }`}
          </p>
        )}
        {post.description && <p>{post.description}</p>}

        {embedUrl && (
          <div className="youtube-embed">
            <iframe
              src={embedUrl}
              title={`${post.title} の参考音源`}
              allowFullScreen
            />
          </div>
        )}

        {isMyPost ? (
          // 自分の投稿: パートごとに状態を変更できる
          <div className="part-status-editor">
            <p className="post-meta">
              自分の投稿です。メンバーが決まったら状態を変更できます。
            </p>
            {/* 同じパートを複数人募集している場合は「ギター 1人目 / 2人目」と
                並ぶので、何人目かが分かるように番号を添える */}
            {numberSamePartRows(post.recruit_post_parts).map((partRow) => (
              <div key={partRow.id} className="part-row">
                <span>
                  {partRow.part}
                  {partRow.label}
                </span>
                <select
                  value={partRow.status}
                  onChange={(e) =>
                    handleStatusChange(post.id, partRow.id, e.target.value)
                  }
                >
                  <option value="open">募集中</option>
                  <option value="filled">決定済み</option>
                </select>
              </div>
            ))}

            {/* 承諾した応募者がいれば、グループチャットを始められる */}
            {post.acceptedCount > 0 && (
              <div className="button-row">
                {post.group_chat_created_at ? (
                  <Link href={`/groups/${post.id}`} className="button">
                    グループチャット（{post.acceptedCount + 1}人）
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="button"
                    disabled={creatingGroupPostId === post.id}
                    onClick={() => handleCreateGroup(post.id)}
                  >
                    {creatingGroupPostId === post.id
                      ? "作成中..."
                      : `グループチャットを作る（承諾済み ${post.acceptedCount}人）`}
                  </button>
                )}
              </div>
            )}

            <div className="button-row">
              <Link
                href={`/posts/${post.id}/edit`}
                className="button button-secondary"
              >
                編集
              </Link>
              <button
                type="button"
                className="button button-danger"
                disabled={deletingPostId === post.id}
                onClick={() => handleDelete(post.id, post.title)}
              >
                {deletingPostId === post.id ? "削除中..." : "削除"}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 他の人の投稿: 状態を見るだけ。
                同じパートを複数人募集している場合は「残り○人」とまとめて出す */}
            <div className="part-badges">
              {summarizeParts(post.recruit_post_parts).map((summary) => (
                <span
                  key={summary.part}
                  className={`badge ${
                    summary.openCount === 0 ? "badge-filled" : "badge-open"
                  }`}
                >
                  {summary.part}:{" "}
                  {summary.openCount === 0
                    ? "決定済み"
                    : summary.total > 1
                      ? `募集中（あと${summary.openCount}人／${summary.total}人）`
                      : "募集中"}
                </span>
              ))}
            </div>

            <div className="button-row">
              {/* 全パートが決まった募集には、応募しても入れないので出さない */}
              {closed ? (
                <span className="post-meta">
                  {isPastDeadline(post)
                    ? "この募集は、募集期限を過ぎました"
                    : "この募集は、すべてのパートが決まりました"}
                </span>
              ) : appliedPostIds.has(post.id) ? (
                <span className="badge badge-filled">応募済み</span>
              ) : (
                <button
                  className="button"
                  disabled={applyingPostId === post.id}
                  onClick={() => handleApply(post.id)}
                >
                  {applyingPostId === post.id ? "送信中..." : "参加希望"}
                </button>
              )}
              {/* 応募する前に、どんな人が募集しているか確認できるようにする */}
              <Link
                href={`/users/${post.user_id}`}
                className="button button-secondary"
              >
                投稿者のプロフィール
              </Link>
            </div>
          </>
        )}
      </article>
    );
  }
}

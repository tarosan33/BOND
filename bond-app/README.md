# BOND — バンドマン専用マッチングアプリ

**公開URL: https://bond-app-nu.vercel.app**（Vercelにデプロイ済み）

`main` ブランチに push すると、Vercelが自動でビルドして公開します。
開発中のEC2サーバー（`http://35.77.35.244:3000`）も、動作確認用にそのまま使えます。

---

## もとの説明（機能① ユーザー登録・ログイン・プロフィール作成）

バンドマン専用マッチングアプリ「BOND」のMVP最初の一歩です。
このバージョンでは、以下だけができます。

- メールアドレス・パスワードでの新規登録
- ログイン／ログアウト
- 自分のプロフィール（表示名・パート・ジャンル・活動エリア）の登録・編集

プロジェクト全体の要件は `../requirements.md` を参照してください。

---

## 1. 事前準備: Supabaseプロジェクトを作る（無料）

1. https://supabase.com にアクセスし、無料アカウントを作成する。
2. 「New Project」から新しいプロジェクトを作成する（データベースのパスワードは自分で控えておく）。
3. プロジェクト作成後、左メニューの **Project Settings → API** を開く。
   - `Project URL` をコピー → 後で `NEXT_PUBLIC_SUPABASE_URL` に使う
   - `anon public` キーをコピー → 後で `NEXT_PUBLIC_SUPABASE_ANON_KEY` に使う

## 2. Supabaseにプロフィール用のテーブルを作る

Supabaseの画面左メニューから **SQL Editor** を開き、以下のSQLを貼り付けて実行する。

> 注: この機能①のSQLは、機能②で一部変更します（`genre` 列を複数選択できる `genres` に変更し、
> プロフィールの閲覧範囲を広げます）。変更用のSQLは「7.1」にまとめてあるので、
> ここはそのまま実行して構いません。

```sql
-- プロフィール情報を保存するテーブル
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  part text,
  genre text,
  area text,
  updated_at timestamptz default now()
);

-- 行単位のアクセス制御を有効にする（他人のデータを勝手に読み書きさせないため）
alter table profiles enable row level security;

-- 自分のプロフィールだけ読める
create policy "profiles are viewable by owner"
  on profiles for select
  using (auth.uid() = id);

-- 自分のプロフィールだけ作成できる
create policy "profiles are insertable by owner"
  on profiles for insert
  with check (auth.uid() = id);

-- 自分のプロフィールだけ更新できる
create policy "profiles are updatable by owner"
  on profiles for update
  using (auth.uid() = id);
```

> 補足: 「メンバー募集の一覧」など今後の機能では他人のプロフィールも見えるようにする必要があるが、
> それは機能②以降で改めて設計・変更する。現時点では「本人のみ読み書き可能」が最も安全な設定。

Supabaseの認証設定で、デフォルトではメール確認（確認メールのクリック）が必要です。
開発中に確認メールを省略したい場合は、**Authentication → Providers → Email** で
「Confirm email」をオフにしてください（本番運用では有効にすることを推奨します）。

## 3. アプリ側の環境変数を設定する

このフォルダ（`bond-app`）で以下を実行する。

```bash
cp .env.local.example .env.local
```

`.env.local` を開いて、手順1でコピーした値に書き換える。

```
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=あなたのanonキー
```

## 4. 依存パッケージのインストール（初回のみ）

```bash
npm install
```

## 5. 開発サーバーを起動する

```bash
npm run dev
```

ブラウザで http://localhost:3000 を開く。

## 6. 動作確認の手順（機能①）

1. トップページ（`/`）で「新規登録」を押す。
2. メールアドレスとパスワード（6文字以上）を入力して登録する。
   - Supabaseの「Confirm email」をオンのままにしている場合は、届いた確認メールのリンクを踏むまでログインできない。
3. 登録できると自動的に `/profile` に移動するので、表示名・パート・ジャンル・活動エリアを入力して「保存する」を押す。
4. 画面右上のナビゲーションから一度ログアウトし、「ログイン」から同じメールアドレス・パスワードで再ログインする。
5. `/profile` を開き直し、さきほど保存した内容がそのまま表示されれば成功。

---

## 7. 機能②（前半）: メンバー募集の投稿・一覧・YouTube埋め込み・パート募集状態

機能①に加えて、以下ができるようになります。

- メンバー募集の投稿（タイトル・ジャンル（複数選択）・エリア・詳細・参考YouTube URL）
- 募集したいパートを複数選び、それぞれ「募集中／決定済み」の状態を設定
- 全員の募集投稿の一覧表示（YouTube埋め込み・パートの状態バッジ付き）
- **自分の投稿だけ**、後からパートの状態を「募集中 ⇄ 決定済み」に変更できる

参加希望やホストとのチャット機能は、次の段階（機能②後半）で追加します。

### 7.1 Supabaseにテーブルを追加・変更する

**Supabaseの SQL Editor** で、以下のSQLをまとめて実行してください。

> このSQLは、**まだ機能②のSQLを実行していない場合でも、以前の版をすでに実行してしまった場合でも**、
> どちらでもそのまま実行できるように書いてあります（古いテーブルがあれば作り直します）。
> `recruit_posts` に入っているのは動作確認用のデータだけなので、作り直しても問題ありません。
> ユーザーアカウントとプロフィールは消えません。

```sql
-- ===== 機能②: メンバー募集投稿 =====
-- 以前の版を実行済みの場合にそなえて、いったん作り直す。
-- （parts が posts を参照しているので、parts から先に消す）
drop table if exists recruit_post_parts;
drop table if exists recruit_posts;

-- 募集投稿の本体
create table recruit_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  genres text[] not null default '{}',  -- ジャンルは複数選べるので配列で持つ
  area text,                            -- 都道府県名を1つ（例: 東京都）
  youtube_url text,
  description text,
  created_at timestamptz default now()
);

alter table recruit_posts enable row level security;

-- ログインしていれば誰でも一覧を見られる
-- （"to authenticated" が「ログイン済みの人だけ」を表すSupabase推奨の書き方）
create policy "recruit_posts are viewable by authenticated users"
  on recruit_posts for select
  to authenticated
  using (true);

-- 自分の投稿だけ作成できる
create policy "recruit_posts are insertable by owner"
  on recruit_posts for insert
  to authenticated
  with check (auth.uid() = user_id);

-- 募集パートごとの状態（1つの投稿に対して複数行できる）
create table recruit_post_parts (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references recruit_posts (id) on delete cascade,
  part text not null,
  status text not null default 'open' check (status in ('open', 'filled'))
);

alter table recruit_post_parts enable row level security;

-- ログインしていれば誰でもパートの状態を見られる
create policy "recruit_post_parts are viewable by authenticated users"
  on recruit_post_parts for select
  to authenticated
  using (true);

-- 自分の投稿に対してだけパートの行を追加できる
create policy "recruit_post_parts are insertable by post owner"
  on recruit_post_parts for insert
  to authenticated
  with check (
    exists (
      select 1 from recruit_posts
      where recruit_posts.id = recruit_post_parts.post_id
      and recruit_posts.user_id = auth.uid()
    )
  );

-- 自分の投稿に対してだけ、あとから状態（募集中／決定済み）を変更できる
-- using   = 「どの行を変更してよいか」
-- with check = 「変更した結果の行が条件を満たしているか」
create policy "recruit_post_parts are updatable by post owner"
  on recruit_post_parts for update
  to authenticated
  using (
    exists (
      select 1 from recruit_posts
      where recruit_posts.id = recruit_post_parts.post_id
      and recruit_posts.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from recruit_posts
      where recruit_posts.id = recruit_post_parts.post_id
      and recruit_posts.user_id = auth.uid()
    )
  );

-- 検索を速くするための索引（投稿が増えたときの備え）
create index if not exists recruit_post_parts_post_id_idx
  on recruit_post_parts (post_id);
create index if not exists recruit_posts_created_at_idx
  on recruit_posts (created_at desc);
create index if not exists recruit_posts_genres_idx
  on recruit_posts using gin (genres);

-- ===== プロフィール側の変更 =====
-- (1) ジャンルを複数選べるようにするため、genre（1つ）を genres（複数）に置き換える
alter table profiles add column if not exists genres text[] not null default '{}';
alter table profiles drop column if exists genre;

-- (2) 募集一覧に投稿者の表示名を出すため、閲覧範囲を「本人のみ」から
--     「ログインしていれば誰でも」に変更する
drop policy if exists "profiles are viewable by owner" on profiles;
drop policy if exists "profiles are viewable by authenticated users" on profiles;

create policy "profiles are viewable by authenticated users"
  on profiles for select
  to authenticated
  using (true);
```

### 7.2 動作確認の手順

1. `/profile` を開き、表示名・パート・ジャンル（複数選択）・活動エリア（都道府県）を保存する。
   - ジャンルはチェックボックス、エリアは「関東」などの見出し付きプルダウンになっていること。
2. ナビゲーションの「募集一覧」→「募集を投稿する」から `/posts/new` を開く。
3. タイトル・ジャンル・エリア・詳細を入力する。
4. 参考音源のYouTube URL（例: `https://www.youtube.com/watch?v=...`）を入力し、フォーム内にプレビューが表示されることを確認する。
5. 募集したいパートにチェックを入れ、「募集中」または「決定済み」を選ぶ（最低1つ選ぶ）。
6. 「投稿する」を押すと `/posts` に移動する。
7. 一覧に自分の投稿が、投稿者名・ジャンル・「関東 東京都」のようなエリア表示・YouTube埋め込み付きで表示されれば成功。
8. 自分の投稿ではパートごとにプルダウンが出るので、「募集中」→「決定済み」に変更し、
   ページを再読み込みしても変更が残っていることを確認する。

---

## 7.3 機能③: 募集一覧の検索・絞り込み

`/posts` の上部に絞り込みフォームが追加されました。以下ができます。

- パート（1つ選択、「すべて」も可）
  - そのパートを**「募集中」で探している投稿だけ**が残る。
    すでに「決定済み」のパートは、応募しても入れないので対象から外している。
- ジャンル（複数選択可。選んだジャンルのうち、どれか1つでも一致する投稿を表示）
- エリア（都道府県を1つ選択）

条件を変えるとページの再読み込みなしにその場で一覧が絞り込まれます。
「絞り込みをリセット」を押すと、すべての条件がクリアされます。

Supabaseのテーブル構成は変更していないため、追加のSQLは不要です。

### 動作確認の手順

1. ジャンルやエリアが異なる募集投稿を2〜3件作っておく。
2. `/posts` を開き、パートのプルダウンで特定のパートを選び、そのパートを募集している投稿だけが表示されることを確認する。
   - そのパートを「決定済み」にした投稿は、表示されないことも確認する。
3. ジャンルのチェックボックスを1つ選び、そのジャンルを含む投稿だけが表示されることを確認する。複数チェックすると、いずれかのジャンルに一致する投稿が表示される（OR条件）。
4. エリアを選び、該当する都道府県の投稿だけが表示されることを確認する。
5. パート・ジャンル・エリアを組み合わせて選び、すべての条件に一致する投稿だけが表示されることを確認する（絞り込み条件どうしはAND、ジャンル内はOR）。
6. 「絞り込みをリセット」を押すと、全件表示に戻ることを確認する。

---

## 8. 機能②（後半・その1）: 参加希望ボタン

機能①・②（前半）に加えて、以下ができるようになります。

- 他の人の募集投稿に「参加希望」ボタンを表示し、押すと参加希望を送れる
  （同じ投稿に二重で送ることはできない）
- 「参加希望」ページ（`/applications`）で、自分が送った参加希望の一覧と、
  自分の募集に届いた参加希望の一覧を確認できる

ホストと応募者がやり取りできるチャット機能は、次の「9. 1対1チャット」で追加します。

### 8.1 Supabaseにテーブルを追加する

**Supabaseの SQL Editor** で、以下のSQLを実行してください。

```sql
-- ===== 機能②後半・その1: 参加希望 =====
create table applications (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references recruit_posts (id) on delete cascade,
  applicant_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz default now(),
  -- 同じ人が同じ投稿に二重で参加希望を送れないようにする
  unique (post_id, applicant_id)
);

alter table applications enable row level security;

-- 参加希望を見られるのは「送った本人」か「募集の投稿者（ホスト）」だけ
create policy "applications are viewable by applicant or post owner"
  on applications for select
  to authenticated
  using (
    auth.uid() = applicant_id
    or exists (
      select 1 from recruit_posts
      where recruit_posts.id = applications.post_id
      and recruit_posts.user_id = auth.uid()
    )
  );

-- 参加希望を作れるのは、ログイン中の本人が「自分として」送るときだけ
create policy "applications are insertable by applicant"
  on applications for insert
  to authenticated
  with check (auth.uid() = applicant_id);

create index if not exists applications_post_id_idx on applications (post_id);
create index if not exists applications_applicant_id_idx
  on applications (applicant_id);
```

### 8.2 動作確認の手順

1. 2つの異なるアカウントでそれぞれ新規登録し、プロフィールを保存しておく（同じブラウザなら、片方はシークレットウィンドウを使うと便利）。
2. アカウントAで募集を投稿する（`/posts/new`）。
3. アカウントBで `/posts` を開き、アカウントAの投稿に表示された「参加希望」ボタンを押す。
   - ボタンが「応募済み」の表示に変わり、もう一度押せないことを確認する。
4. アカウントBで `/applications` を開き、「自分が送った参加希望」に今の投稿が表示されることを確認する。
5. アカウントAで `/applications` を開き、「自分の募集に届いた参加希望」にアカウントBの表示名が出ることを確認する。

---

## 9. 機能②（後半・その2）: 1対1チャット

参加希望を送った人（応募者）と、募集を出した人（ホスト）が、
**参加希望1件につき1つのチャットルーム**でやり取りできるようになります。

- `/applications` の各行に「チャット」ボタンが出る
- 押すと `/chat/[参加希望のID]` が開き、2人だけのチャットになる
- 相手の新着メッセージがあると、行に「未読」バッジが出る。
  ナビゲーションバーの「参加希望」にも件数が出る（例: `参加希望 (2)`）
- チャットを開くと「今読んだ」時刻が記録され、未読バッジが消える

> **補足: なぜテーブルが2つ必要なのか**
> `messages` はメッセージそのものを保存します。ただしそれだけでは
> 「どこまで読んだか」が分からず、未読バッジが作れません。
> そこで `chat_reads` に「自分が最後にこのチャットを読んだ時刻」を持たせ、
> それより後に届いた相手のメッセージを「未読」と判定しています。

### 9.1 Supabaseにテーブルを追加する

**Supabaseの SQL Editor** で、以下のSQLを実行してください。
（`applications` テーブルを先に作っておく必要があるので、まだの場合は 8.1 を先に実行してください）

```sql
-- ===== 機能②後半・その2: 1対1チャット =====

-- メッセージ本体
create table messages (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz default now()
);

alter table messages enable row level security;

-- 読めるのは、そのチャットの当事者2人（応募者本人 と 募集の投稿者）だけ
create policy "messages are viewable by chat participants"
  on messages for select
  to authenticated
  using (
    exists (
      select 1
      from applications
      join recruit_posts on recruit_posts.id = applications.post_id
      where applications.id = messages.application_id
        and (
          applications.applicant_id = auth.uid()
          or recruit_posts.user_id = auth.uid()
        )
    )
  );

-- 送れるのも当事者2人だけ。さらに sender_id は必ず自分自身であること
create policy "messages are insertable by chat participants"
  on messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and exists (
      select 1
      from applications
      join recruit_posts on recruit_posts.id = applications.post_id
      where applications.id = messages.application_id
        and (
          applications.applicant_id = auth.uid()
          or recruit_posts.user_id = auth.uid()
        )
    )
  );

create index if not exists messages_application_id_created_at_idx
  on messages (application_id, created_at);


-- 「どのチャットを、いつまで読んだか」の記録（未読バッジのために使う）
create table chat_reads (
  application_id uuid not null references applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  -- この2列の組み合わせを主キーにしておくことで、アプリ側の upsert
  -- （記録が無ければ作る・あれば上書きする）が動くようになる
  primary key (application_id, user_id)
);

alter table chat_reads enable row level security;

-- 既読の記録は、自分の分だけ読み書きできる
create policy "chat_reads are viewable by owner"
  on chat_reads for select
  to authenticated
  using (auth.uid() = user_id);

create policy "chat_reads are insertable by owner"
  on chat_reads for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "chat_reads are updatable by owner"
  on chat_reads for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
```

### 9.2 動作確認の手順

8.2 の手順で、アカウントBからアカウントAの募集に参加希望を送った状態から始めます。

1. アカウントBで `/applications` を開き、「自分が送った参加希望」の行にある
   **「チャット」ボタン**を押す。
2. チャット画面が開き、上部に「〜のチャット」と相手の名前が出ることを確認する。
3. メッセージを入力して「送信」を押す。**右側の吹き出し**として表示されることを確認する。
4. アカウントA（シークレットウィンドウ側）に切り替える。
   - ナビゲーションバーの「参加希望」が **`参加希望 (1)`** になることを確認する
     （5秒おきに確認しているので、少し待つ）。
   - `/applications` を開くと、その行に **「未読」バッジ**が出ていることを確認する。
5. アカウントAで「チャット」ボタンを押してチャットを開く。
   - アカウントBのメッセージが**左側の吹き出し**で表示されることを確認する。
   - 返信を送る。
6. アカウントAで `/applications` に戻り、「未読」バッジとナビの件数が
   **消えている**ことを確認する（開いた時点で既読になるため）。
7. アカウントB側の画面を開いたままにしておくと、**3秒以内**にアカウントAの返信が
   自動で表示されることを確認する（画面を再読み込みしなくてよい）。

> **うまくいかないときは**
> - 「メッセージの取得に失敗しました」と出る → SQL（9.1）がまだ実行されていない可能性があります。
> - メッセージが送れない → RLSポリシーが作られているか、Supabaseの
>   Table Editor で `messages` テーブルを確認してください。

---

## 9.3 自分の募集に新しい参加希望が届いたときの通知

自分の募集に新しい参加希望が届くと、（チャットの未読とあわせて）
ナビゲーションバーの「参加希望」に件数バッジが出るようになります。

- ナビゲーションバーの「参加希望」の件数は、
  「未読チャットがある参加希望の件数」＋「まだ確認していない新着の参加希望の件数」の合計
- `/applications` を開くと、届いたばかりの参加希望の行に **「新着」バッジ**が出る
  （このページを開いた時点で確認済みになり、次に開いたときはバッジが消える）

> **補足**: 「前回 `/applications` を開いた時刻」を `application_reads` に記録しておき、
> それより後に届いた参加希望を「新着」と判定しています。チャットの未読判定
> （`chat_reads`、9章参照）と同じ考え方です。

### 9.3.1 Supabaseにテーブルを追加する

**Supabaseの SQL Editor** で、以下のSQLを実行してください。

```sql
-- ===== 9.3: 新しい参加希望の通知 =====
create table application_reads (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now()
);

alter table application_reads enable row level security;

-- 自分がいつ /applications を確認したかの記録は、自分の分だけ読み書きできる
create policy "application_reads are viewable by owner"
  on application_reads for select
  to authenticated
  using (auth.uid() = user_id);

create policy "application_reads are insertable by owner"
  on application_reads for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "application_reads are updatable by owner"
  on application_reads for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
```

### 9.3.2 動作確認の手順

1. アカウントAで一度 `/applications` を開いておく（初回確認済みの状態にする）。
2. アカウントBで、アカウントAの募集に新しく参加希望を送る。
3. アカウントAのナビゲーションバーの「参加希望」に件数が付くことを確認する
   （5秒おきに確認しているので、少し待つ）。
4. アカウントAで `/applications` を開き、届いた参加希望の行に
   **「新着」バッジ**が出ていることを確認する。
5. そのままページを再読み込みする。件数バッジと「新着」バッジが
   **消えている**ことを確認する（開いた時点で確認済みになったため）。

---

## 9.4 送信・受信の通知（トースト）

操作した結果が分かりやすいように、画面下に数秒だけ出る小さな通知
（トースト）を3箇所に追加しました。追加のSupabase設定は不要です。

- `/posts` で「参加希望」ボタンを押すと「参加希望を送りました」と出る
- チャット画面でメッセージを送信すると「送信しました」と出る
- 相手からの新着メッセージが届くと、どの画面を見ていても
  「新着メッセージが届きました」と出る
  （ナビバーが5秒おきに未読件数を確認しており、件数が増えたときに表示する）
- 自分の募集に新しい参加希望が届くと「新しい参加希望が届きました」と出る
- 自分が送った参加希望に返事が来ると
  「参加希望が承諾されました」「参加希望がお断りされました」と出る

> どの通知も、ナビバーが5秒おきに状態を確認し、**前回と変わったときだけ**
> 表示する仕組みです。ページを開いた直後に、前からあった分をまとめて
> 通知してしまわないようにしています。

### 動作確認の手順

1. `/posts` で参加希望を送り、画面下に「参加希望を送りました」が
   一瞬出ることを確認する。
2. チャットでメッセージを送り、画面下に「送信しました」が一瞬出ることを確認する。
3. 相手側のアカウントで、チャット画面以外（例: `/posts`）を開いた状態にしておき、
   もう片方のアカウントからメッセージを送る。5秒以内に画面下へ
   「新着メッセージが届きました」と出ることを確認する。
4. アカウントAで `/applications` をいったん開いて確認済みにしてから、
   別の画面（例: `/posts`）を開いた状態にしておく。アカウントBから
   アカウントAの募集に参加希望を送ると、5秒以内にアカウントAの画面下へ
   「新しい参加希望が届きました」と出ることを確認する。
5. アカウントBで画面を開いたままにし、アカウントAでその参加希望を承諾する。
   5秒以内にアカウントBの画面下へ「参加希望が承諾されました」と
   出ることを確認する（お断りの場合は「参加希望がお断りされました」）。

---

## 9.5 募集投稿の削除

`/posts` の**自分の投稿**にだけ「削除」ボタンが出るようになりました。

- 押すと確認ダイアログが出て、OKすると削除される
- 削除すると、その募集に届いた**参加希望とチャットのやり取りも一緒に消える**
  （データベース側が連鎖して削除する設定になっているため）。
  この点は確認ダイアログにも表示される

### 9.5.1 Supabaseに削除の許可設定を追加する

これまで `recruit_posts` には「見る」「作る」の許可しかなく、削除はデータベースに
拒否されていました。**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.5: 募集投稿の削除 =====
-- 自分が投稿した募集だけ削除できる
create policy "recruit_posts are deletable by owner"
  on recruit_posts for delete
  to authenticated
  using (auth.uid() = user_id);
```

> 補足: `recruit_post_parts`（パートの状態）や `applications`（参加希望）、
> `messages`（チャット）は、テーブルを作るときに `on delete cascade` を
> 指定しているため、募集を消せば自動で一緒に消えます。個別の設定は不要です。

### 9.5.2 動作確認の手順

1. アカウントAで募集を投稿する（消してよいテスト用のもの）。
2. アカウントBでその募集に参加希望を送り、チャットも1通送っておく。
3. アカウントAで `/posts` を開き、自分の投稿に**赤い「削除」ボタン**が出ていることを確認する。
   - 他の人の投稿には出ないことも確認する。
4. 「削除」を押すと確認ダイアログが出ることを確認し、いったん**キャンセル**する。
   一覧から消えていないことを確認する。
5. もう一度「削除」を押し、**OK**する。一覧からその投稿が消え、
   画面下に「募集を削除しました」と出ることを確認する。
6. ページを再読み込みしても、その投稿が復活しないことを確認する。
7. アカウントBで `/applications` を開き、削除された募集への参加希望も
   消えていることを確認する。

---

## 9.6 募集投稿の編集

`/posts` の**自分の投稿**に「編集」ボタンが出るようになりました。
押すと `/posts/[投稿ID]/edit` が開き、投稿時と同じ入力欄に今の内容が
読み込まれた状態で表示されます。書き換えて「保存する」を押すと上書きされます。

募集パートは、次のように自動で判断して保存されます。

- チェックを外したパート → その行を削除する
- 新しくチェックしたパート → 行を追加する（状態は「募集中」から始まる）
- 状態（募集中／決定済み）だけ変えたパート → その行を更新する

### 9.6.1 Supabaseに更新の許可設定を追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.6: 募集投稿の編集 =====
-- 自分が投稿した募集だけ書き換えられる
-- using     = 「どの行を変更してよいか」
-- with check = 「変更した結果の行が条件を満たしているか」
create policy "recruit_posts are updatable by owner"
  on recruit_posts for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 編集でパートのチェックを外したときに行を消せるようにする
create policy "recruit_post_parts are deletable by post owner"
  on recruit_post_parts for delete
  to authenticated
  using (
    exists (
      select 1 from recruit_posts
      where recruit_posts.id = recruit_post_parts.post_id
      and recruit_posts.user_id = auth.uid()
    )
  );
```

### 9.6.2 動作確認の手順

1. アカウントAで `/posts` を開き、自分の投稿に「編集」ボタンが出ていることを確認する
   （他の人の投稿には出ないことも確認する）。
2. 「編集」を押し、タイトル・ジャンル・エリア・詳細・YouTube URLが
   **今の内容で埋まった状態**で表示されることを確認する。
3. タイトルを書き換えて「保存する」を押す。`/posts` に戻り、
   一覧の表示が新しいタイトルになっていることを確認する。
4. もう一度「編集」を開き、募集パートの**チェックを1つ外して**保存する。
   一覧からそのパートのバッジが消えていることを確認する。
5. 同じく編集画面で、**新しいパートにチェック**を入れて保存する。
   一覧にそのパートが「募集中」で追加されていることを確認する。
6. 「キャンセル」を押すと、保存せずに `/posts` に戻ることを確認する。
7. 他の人の投稿のURL（例: `/posts/他人の投稿ID/edit`）を直接開くと、
   「この募集を編集する権限がありません。」と表示されることを確認する。

---

## 9.7 参加希望の「承諾／お断り」

これまで参加希望は「送るだけ」で、ホスト（募集の投稿者）が返事をする手段が
ありませんでした。`/applications` で返事ができるようになります。

- **届いた参加希望**（ホスト側）: 「承諾する」「お断りする」ボタンが出る。
  返事をすると、ボタンが結果のバッジ（承諾済み／お断り）に変わる
- **送った参加希望**（応募者側）: 結果が状態バッジで表示される
  （返事待ち／承諾済み／お断り）

### お断りしたときの動き

お断りすると、そのチャットは**「読むだけ」の状態**になります。
**これまでの会話履歴はそのまま残り**、あとから読み返せます。

- 「お断りする」を押すと、その旨を書いた確認ダイアログが出る
- OKすると、状態が「お断り」になる
- 双方の `/applications` では、ボタンの表示が「チャット」から
  **「チャット履歴」**に変わる（押せば会話は読める）
- チャット画面を開くと、送信欄の代わりに
  「新しいメッセージは送れません。これまでの会話は、そのまま残っています。」と表示される
- 画面側だけでなくデータベース側でも、お断り後の送信を拒否する設定にしている

> 参加希望の記録そのもの（`applications`）も「お断り」の状態で残ります。
> そうしないと、応募者側に結果が伝わらず、また同じ募集に応募できてしまうためです。

### 9.7.1 Supabaseにテーブルの変更を加える

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.7: 参加希望の承諾／お断り =====
-- 参加希望に「状態」を持たせる。
-- pending  = まだ返事をしていない（初期値）
-- accepted = 承諾した
-- rejected = お断りした
alter table applications
  add column if not exists status text not null default 'pending'
  check (status in ('pending', 'accepted', 'rejected'));

-- ホスト（募集の投稿者）だけが返事（状態の変更）をできるようにする
create policy "applications are updatable by post owner"
  on applications for update
  to authenticated
  using (
    exists (
      select 1 from recruit_posts
      where recruit_posts.id = applications.post_id
      and recruit_posts.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from recruit_posts
      where recruit_posts.id = applications.post_id
      and recruit_posts.user_id = auth.uid()
    )
  );
```

続けて、**お断り後は送信できないようにする**設定も実行してください。

```sql
-- ===== 9.7: お断り後はメッセージを送れないようにする =====
-- （会話履歴は残すので、削除の許可設定は作らない）

-- お断りされた参加希望には、もうメッセージを送れないようにする。
-- （画面側でも防いでいるが、データベース側でも二重に守る）
drop policy if exists "messages are insertable by chat participants" on messages;

create policy "messages are insertable by chat participants"
  on messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and exists (
      select 1
      from applications
      join recruit_posts on recruit_posts.id = applications.post_id
      where applications.id = messages.application_id
        and applications.status <> 'rejected'
        and (
          applications.applicant_id = auth.uid()
          or recruit_posts.user_id = auth.uid()
        )
    )
  );
```

> 補足: すでに届いている参加希望は、すべて `pending`（返事待ち）になります。

### 9.7.2 動作確認の手順

1. アカウントBから、アカウントAの募集に参加希望を送る。
2. アカウントBで `/applications` を開き、「自分が送った参加希望」に
   **「返事待ち」バッジ**が出ていることを確認する。
3. アカウントAで `/applications` を開き、「自分の募集に届いた参加希望」に
   **「承諾する」「お断りする」ボタン**が出ていることを確認する。
4. 「承諾する」を押す。画面下に「参加希望を承諾しました」と出て、
   ボタンが**「承諾済み」バッジ**に変わることを確認する。
5. ページを再読み込みしても「承諾済み」のままであることを確認する。
6. アカウントBで `/applications` を開き直し、状態が
   **「承諾済み」**に変わっていることを確認する。
7. 別の参加希望で、先にチャットを何通かやり取りしておく。
8. アカウントAで「お断りする」を押す。
   **「新しいメッセージを送れなくなります（会話履歴は残ります）」という
   確認ダイアログ**が出ることを確認し、いったん**キャンセル**する
   （何も変わらないことを確認）。
9. もう一度「お断りする」を押して**OK**する。
   - 状態が「お断り」になり、ボタンの表示が**「チャット履歴」**に
     変わることを確認する。
10. 「チャット履歴」を押してチャット画面を開く。
    - **これまでの会話がそのまま残っている**ことを確認する。
    - 送信欄が無くなり、「新しいメッセージは送れません。」という
      案内が出ていることを確認する。
11. アカウントBで `/applications` を開き直す。同じく「お断り」になり、
    「チャット履歴」から会話を読み返せるが、送信できないことを確認する。

---

## 9.8 募集一覧の「新着」バッジ

`/posts` の一覧で、**前回一覧を見た後に投稿された、他の人の募集**には
タイトル横に「新着」バッジが出ます（自分の投稿には付きません）。

- `/posts` を開くとその時点で確認済みになり、次に開いたときは消える

> ナビゲーションバーの「募集一覧」に件数バッジを出す案もありましたが、
> 常に数字が出て煩わしいため、一覧内の「新着」バッジだけにしています。

参加希望と同じ考え方で、「最後に一覧を見た時刻」を `post_reads` に記録し、
それより後の投稿を新着として判定しています。

### 9.8.1 Supabaseにテーブルを追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.8: 募集一覧の新着件数 =====
create table post_reads (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now()
);

alter table post_reads enable row level security;

-- いつ一覧を見たかの記録は、自分の分だけ読み書きできる
create policy "post_reads are viewable by owner"
  on post_reads for select
  to authenticated
  using (auth.uid() = user_id);

create policy "post_reads are insertable by owner"
  on post_reads for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "post_reads are updatable by owner"
  on post_reads for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
```

### 9.8.2 動作確認の手順

1. アカウントAで `/posts` を開いておく（確認済みの状態にする）。
2. アカウントBで新しい募集を投稿する。
3. アカウントAで `/posts` を開き直す。その投稿のタイトル横に
   **「新着」バッジ**が出ていることを確認する。
4. ページを再読み込みすると「新着」バッジが消えることを確認する
   （開いた時点で確認済みになるため）。
5. 自分で募集を投稿しても、自分の投稿には「新着」が付かないことを確認する。

---

## 9.9 参加希望一覧の並び順

`/applications` の2つのリスト（送った分・届いた分）が、
**対応が必要なものほど上に来る**ように並ぶようになりました。
追加のSupabase設定は不要です。

並び順のルールは次のとおりです。

1. **未読があるもの**を一番上にする
2. その次は、**最後にメッセージがあった時刻が新しい順**（自分の送信も含む）
3. まだメッセージが1件もないものは、参加希望が届いた時刻を代わりに使う

### 動作確認の手順

1. 参加希望を3件以上作り、それぞれチャットのやり取りの有無・時刻を変えておく。
2. `/applications` を開き、**未読バッジが付いているものが一番上**に
   来ていることを確認する。
3. 未読を読んでから再度 `/applications` を開き、
   **最後にやり取りした時刻が新しい順**に並んでいることを確認する。
4. 一番下に近いチャットで新しくメッセージを送り、`/applications` に戻る。
   そのチャットが**上に移動している**ことを確認する。

---

## 9.10 プロフィール項目の追加と、他の人のプロフィール表示

プロフィールに**「好きなバンド」**と**「自己紹介」**を追加し、
さらに**他の人のプロフィールを見られる**ようになりました。

- `/profile`（自分用）に、好きなバンド・自己紹介の入力欄が増える
  （どちらも任意。複数行で書け、改行はそのまま表示される）
- `/users/[ユーザーID]` で、他の人のプロフィールを読める
- `/posts` の「投稿者: ○○」、`/applications` の「投稿者/応募者: ○○」の
  名前を押すと、そのページに移動する

### 9.10.1 Supabaseに列を追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.10: プロフィール項目の追加 =====
alter table profiles add column if not exists bio text;
alter table profiles add column if not exists favorite_bands text;
```

> 閲覧の許可設定は、7.1で「ログインしていれば誰でもプロフィールを見られる」
> ように変更済みなので、追加の設定は不要です。

### 9.10.2 動作確認の手順

1. アカウントAで `/profile` を開き、「好きなバンド」「自己紹介」を入力して保存する。
2. ページを再読み込みし、入力した内容が残っていることを確認する。
3. アカウントBで `/posts` を開き、アカウントAの投稿の
   **「投稿者: ○○」の名前を押す**。
4. アカウントAのプロフィール（パート・ジャンル・エリア・好きなバンド・自己紹介）が
   表示されることを確認する。
5. 自己紹介を複数行で入力した場合、**改行がそのまま表示される**ことを確認する。
6. 自分の名前を押した場合は、「プロフィールを編集する」ボタンが出ることを確認する。
7. `/applications` の「投稿者」「応募者」の名前からも同じように移動できることを確認する。

---

## 9.11 グループチャット

メンバーが集まったら、**募集1件につき1つのグループチャット**でまとめて
やり取りできるようになりました。

- 参加者は「ホスト（募集の投稿者）」＋「その募集で**承諾された**応募者全員」
- ホストが `/posts` の自分の投稿にある
  **「グループチャットを作る」ボタン**を押すと始まる
  （承諾した応募者が1人以上いるときだけボタンが出る）
- 作成後は、ホストは `/posts` から、承諾された応募者は `/applications` から
  「グループチャット」ボタンで入れる
- 3人以上になるので、相手の吹き出しには**発言者の名前**が出る

> **参加者リスト用のテーブルは作っていません。**
> 「ホスト＋承諾済みの応募者」という条件から自動的に決まるので、
> あとから承諾した人も、そのままグループに入れます。

### 9.11.1 Supabaseにテーブルと列を追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.11: グループチャット =====
-- 「グループを作ったかどうか」を募集に持たせる（空ならまだ作られていない）
alter table recruit_posts
  add column if not exists group_chat_created_at timestamptz;

-- グループチャットのメッセージ
create table group_messages (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references recruit_posts (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz default now()
);

alter table group_messages enable row level security;

-- 読めるのは、その募集のホストか、承諾された応募者だけ
create policy "group_messages are viewable by group members"
  on group_messages for select
  to authenticated
  using (
    exists (
      select 1 from recruit_posts
      where recruit_posts.id = group_messages.post_id
      and recruit_posts.user_id = auth.uid()
    )
    or exists (
      select 1 from applications
      where applications.post_id = group_messages.post_id
      and applications.applicant_id = auth.uid()
      and applications.status = 'accepted'
    )
  );

-- 送れるのも同じメンバーだけ。さらに sender_id は必ず自分自身であること
create policy "group_messages are insertable by group members"
  on group_messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and (
      exists (
        select 1 from recruit_posts
        where recruit_posts.id = group_messages.post_id
        and recruit_posts.user_id = auth.uid()
      )
      or exists (
        select 1 from applications
        where applications.post_id = group_messages.post_id
        and applications.applicant_id = auth.uid()
        and applications.status = 'accepted'
      )
    )
  );

create index if not exists group_messages_post_id_created_at_idx
  on group_messages (post_id, created_at);
```

> `applications` の閲覧許可は「応募者本人かホストだけ」ですが、
> グループの参加者一覧を出すために、ホストは承諾済みの応募者を読めます。
> 応募者側の画面では自分の分だけが見えるため、参加者名の一覧は
> ホストと同じようには見えないことがあります（表示だけの制限で、
> やり取り自体は問題なくできます）。

### 9.11.2 動作確認の手順

1. アカウントAで募集を投稿し、アカウントBから参加希望を送る。
2. アカウントAで `/applications` を開き、その参加希望を**承諾する**。
3. アカウントAで `/posts` を開く。自分の投稿に
   **「グループチャットを作る（承諾済み 1人）」ボタン**が出ていることを確認する。
   - まだ誰も承諾していない募集には、このボタンが出ないことも確認する。
4. ボタンを押す。「グループチャットを作成しました」と出て、表示が
   **「グループチャット（2人）」**に変わることを確認する。
5. 押してグループチャットを開き、メッセージを送る。
6. アカウントBで `/applications` を開き、承諾された行に
   **「グループチャット」ボタン**が出ていることを確認する。
7. アカウントBでグループチャットを開き、アカウントAのメッセージが
   **発言者名つきの左側の吹き出し**で表示されることを確認する。返信も送ってみる。
8. お断りされた（または返事待ちの）アカウントでグループチャットのURL
   （`/groups/募集ID`）を直接開くと、「参加する権限がありません。」と
   表示されることを確認する。

---

## 9.12 募集一覧を「自分の募集」と「みんなの募集」に分ける

`/posts` の一覧が、2つの見出しに分かれるようになりました。
追加のSupabase設定は不要です。

- **自分の募集** … 自分が投稿したもの。編集・削除・パートの状態変更・
  グループチャットの作成ができる
- **みんなの募集** … 他の人が投稿したもの。参加希望を送ったり、
  投稿者のプロフィールを見たりできる

自分の投稿のカードは、左端に色の付いた線が入って一目で見分けられます。
絞り込み（パート・ジャンル・エリア）は、これまでどおり両方に効きます。

### 動作確認の手順

1. 自分の募集と、他の人の募集が両方ある状態で `/posts` を開く。
2. **「自分の募集」**の見出しの下に自分の投稿だけ、
   **「みんなの募集」**の下に他の人の投稿だけが並ぶことを確認する。
3. 自分の投稿のカードの左端に、色の付いた線が入っていることを確認する。
4. 絞り込み条件を変えると、両方の一覧が同時に絞り込まれることを確認する。
5. 自分の募集がない状態では、「まだ自分の募集はありません」と出ることを確認する。

---

## 9.13 募集終了の扱い・自分のパートでの絞り込み・プロフィールの注意書き

追加のSupabase設定は不要です。

### 募集終了（すべてのパートが決定済み）

募集しているパートが**すべて「決定済み」**になったら、その募集は終了とみなします。

- タイトル横に**「募集終了」バッジ**が出る
- 一覧では**下部にまとめて表示**される（募集中のものが上）
- **参加希望ボタンが出なくなる**（応募しても入れるパートがないため）
- 表示が少し薄くなる

### 「自分のパートを募集している投稿だけ」の絞り込み

プロフィールにパートを登録していると、絞り込みの一番上に
**「自分のパート（○○）を募集している投稿だけ」**のチェックボックスが出ます。
オンにすると、自分のパートを「募集中」で探している投稿だけが残ります。

### プロフィール作成・編集時の注意書きと確認

`/profile` の上部に、保存前の注意書きを表示します。

- 内容がログイン中の全員に公開されること、本名・電話番号・SNSのIDを書かないこと
- パートが募集一覧の絞り込みに使われること
- 表示名とパートが未登録だと、募集や応募で相手に伝わらないこと

さらに、**変更を保存せずに他の画面へ移ろうとすると確認ダイアログ**が出ます
（タブを閉じる・再読み込みする場合はブラウザ標準の確認が出ます）。

### 動作確認の手順

1. 自分の募集で、すべてのパートを「決定済み」にする。
   `/posts` を開き、その募集に**「募集終了」バッジ**が付き、
   **一覧の下の方へ移動**していることを確認する。
2. 別アカウントでその募集を見て、**参加希望ボタンが出ない**ことを確認する。
3. `/profile` でパートを登録し、`/posts` に戻る。絞り込みの上部に
   **「自分のパート（○○）を募集している投稿だけ」**のチェックボックスが
   出ることを確認する。
4. チェックを入れると、そのパートを募集中の投稿だけが残ることを確認する。
5. `/profile` を開き、上部に**注意書き**が出ていることを確認する。
6. 自己紹介などを書き換えたあと、保存せずにナビゲーションバーの
   「募集一覧」を押す。**確認ダイアログ**が出ることを確認する。
   - 「キャンセル」を押すと移動せず、入力が残っていることを確認する。
   - 保存したあとに移動すると、確認が出ないことを確認する。

---

## 9.14 承諾したら、そのパートを自動で「決定済み」にする

参加希望を**承諾すると、その人のパートが募集側で自動的に「決定済み」**になります。
追加のSupabase設定は不要です（既存の許可設定で動きます）。

- 例: プロフィールのパートが「ドラム」の人を承諾すると、
  その募集の「ドラム: 募集中」が「決定済み」に変わる
- `/applications` の応募者名の横に、その人のパートが表示される
  （承諾ボタンも「承諾する（ドラム）」の表示になる）
- 承諾したときのトーストで「参加希望を承諾し、ドラムを決定済みにしました」と分かる

**変わらない場合**（この2つは何も起きず、承諾だけされます）

- その募集で、その人のパートを募集していない場合
- そのパートが、すでに「決定済み」になっている場合
  （同じパートで2人目を承諾したときなど）

> 自動で変わった結果を戻したいときは、`/posts` の自分の投稿にあるプルダウンか、
> 「編集」から「募集中」に戻せます。

### 動作確認の手順

1. アカウントBの `/profile` で、パートを「ドラム」にして保存する。
2. アカウントAで、**ドラムを「募集中」**に含む募集を投稿する。
3. アカウントBからその募集に参加希望を送る。
4. アカウントAの `/applications` で、応募者名の横に**（ドラム）**と出ていること、
   ボタンが**「承諾する（ドラム）」**になっていることを確認する。
5. 承諾する。「参加希望を承諾し、ドラムを決定済みにしました」と出ることを確認する。
6. `/posts` を開き、その募集のドラムが**「決定済み」**になっていることを確認する。
7. パートで「ドラム」を絞り込むと、その募集が**出てこなくなる**ことを確認する。
8. すべてのパートが決定済みになった場合は、「募集終了」バッジが付き、
   一覧の下部に移動することを確認する。

---

## 9.15 ギターボーカルの追加と、同じパートの複数人募集

追加のSupabase設定は不要です。

### パートの選択肢を追加

兼任パートを選べるようにしました。

```
ボーカル / ギター / ギターボーカル / ベース / ベースボーカル /
ドラム / キーボード / その他
```

### 同じパートを複数人募集できる

募集フォームで、パートごとに**人数（1〜5人）**を選べるようになりました。

- 内部では**人数分の行**を作っている（ギター2人なら、ギターの行が2つ）
- 一覧では **「ギター: 募集中（あと1人／2人）」** のようにまとめて表示される
- 1人承諾すると、**その1枠だけ**が決定済みになる（残り1人は募集中のまま）
- すべての枠が埋まると「募集終了」になる

> **なぜ人数を数値で持たず、行を増やすのか**
> 1枠ごとに「募集中／決定済み」を持てるため、既存の仕組み
> （バッジ表示・絞り込み・承諾時の自動決定・募集終了の判定）が
> そのまま使えるからです。

### 編集画面での扱い

編集画面ではパートごとの**人数**を変更します。

- 人数を減らすと、**「募集中」の枠から先に減る**（決まったメンバーの枠は残る）
- すでに決定済みの枠がある場合は「うち○人は決定済み」と表示される
- 募集中／決定済みの切り替えは、これまでどおり `/posts` の自分の投稿から行う

### 動作確認の手順

1. `/posts/new` で募集を作る。パートで「ギター」にチェックを入れ、
   **「2人」**を選んで投稿する。
2. 別アカウントで `/posts` を開き、**「ギター: 募集中（あと2人／2人）」**と
   表示されることを確認する。
3. その別アカウント（プロフィールのパートは「ギター」）から参加希望を送り、
   投稿者が承諾する。
4. 一覧の表示が**「ギター: 募集中（あと1人／2人）」**に変わることを確認する。
5. 自分の投稿では「ギター 1人目／ギター 2人目」と2行に分かれて表示され、
   それぞれ状態を切り替えられることを確認する。
6. 「編集」を開き、ギターの人数を**1人**に減らして保存する。
   募集中の枠が減り、決定済みの枠が残ることを確認する。
7. プロフィールのパートで「ギターボーカル」を選べることを確認する。

---

## 9.16 返事待ちを最優先に並べ、通知を目立たせる

追加のSupabase設定は不要です。

### 1つのリストにまとめて表示

`/applications` は、「送った参加希望」と「届いた参加希望」を
**1つのリスト**にまとめて表示します。各行の先頭に立場のラベルが付きます。

- **[届いた]**（青いラベル）… 自分の募集に応募が来たもの。承諾・お断りができる
- **[送った]**（グレーのラベル）… 自分が応募したもの

上部には集計が出ます（例: `全5件 ／ あなたの返事待ち 2件 ／ 未読 1件`）。

> 2つのリストを上下に分けていたときは、下のリストを見るのに
> スクロールが必要でした。1つにまとめることで、対応が必要なものが
> 立場に関係なく上から順に並びます。

### 並び順

まとめたリストは、次の順で並びます。

1. **返事がまだのもの** ← 最優先
2. 未読メッセージがあるもの
3. 最後にやり取りした時刻が新しい順

返事がまだのカードには、赤い枠と一文が付きます。

- 届いた参加希望（自分が返事をする側）→ 「返事をお待たせしています」
- 送った参加希望（相手の返事を待つ側）→ 「相手の返事を待っています」

返事をすると、その場で並び替え直されて下に移動します。

### 通知の見た目

- **トースト**（画面下の通知）: 大きく色付きになり、下からせり上がって表示。
  表示時間も 3秒 → 4.5秒 に延長
- **参加希望が届いたときの通知**: 「誰から・どの募集に」まで表示する。
  例: `山田さん（ドラム）から「ボーカル募集！」に参加希望が届きました`
- ナビゲーションバーから出る通知は**押せる**（押すと `/applications` へ移動）。
  右端に「見る →」と表示される
- **ナビゲーションバーの件数**: `参加希望 (3)` → 赤い丸のバッジ表示
- **「未読」「新着」バッジ**: パートの状態バッジ（緑・グレー）と混ざらないよう、
  赤系に変更

> 画面の動きを減らす設定（OSのアクセシビリティ設定）にしている場合は、
> トーストのアニメーションは出ません。

### 動作確認の手順

1. 送った参加希望と届いた参加希望が両方ある状態で `/applications` を開く。
2. **1つのリスト**にまとまっていて、各行に **[届いた] / [送った]** の
   ラベルが付いていることを確認する。
3. 上部に `全○件 ／ あなたの返事待ち ○件 ／ 未読 ○件` と出ることを確認する。
4. **返事がまだのもの**（どちらの立場でも）が上に来ていて、赤い枠と
   「返事をお待たせしています」「相手の返事を待っています」が
   付いていることを確認する。
4. その参加希望に返事をする。**その場で下に移動**することを確認する。
5. 返事をしたときに出るトーストが、**画面下から色付きで大きく**出ることを確認する。
6. アカウントAで別の画面（例: `/posts`）を開いたままにし、アカウントBから
   参加希望を送る。5秒以内に
   **「○○さん（パート）から「募集タイトル」に参加希望が届きました」**という
   通知が出ることを確認する。
7. その通知を押すと、`/applications` に移動することを確認する。
8. 未読メッセージがある状態で、ナビゲーションバーの「参加希望」に
   **赤い丸の件数バッジ**が付くことを確認する。

---

## 9.17 ブロック機能

嫌な相手との関わりを断てるようにしました。

- 相手のプロフィール（`/users/[ユーザーID]`）に
  **「この人をブロックする」ボタン**が出る
- ブロックすると、**お互いに**次の状態になる
  - 相手の募集が一覧に表示されない／自分の募集も相手に表示されない
  - 参加希望を送れない
  - 1対1チャットが開けない（`/applications` からも消える）
  - **グループチャットにも入れない**（ホストとブロックし合っている人は
    参加者から外れる。承諾したあとにブロックした場合も同じ）
  - 承諾した人が全員ブロック中になると、`/posts` の
    「グループチャットを作る」ボタンも出なくなる（人数に数えないため）
  - すでに作ったグループで参加者が自分ひとりになった場合は、
    送信欄の代わりに案内が出る（誰にも届かないメッセージを
    打てないようにするため）
- ブロックしたことは**相手に通知されない**
- ナビゲーションバーの**「ブロック」**（`/blocks`）で一覧確認と解除ができる

> **なぜ効果を双方向にするのか**
> ブロックは「自分が相手をブロックした」という片方向の記録ですが、
> 効果は双方向にしています。「ブロックしたのに相手からは見えている」状態だと、
> 安全のための機能として意味がないためです。

### 9.17.1 Supabaseにテーブルを追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.17: ブロック =====
create table blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz default now(),
  -- 同じ相手を二重にブロックできないようにする
  primary key (blocker_id, blocked_id)
);

alter table blocks enable row level security;

-- 自分に関係するブロックだけ読める。
-- 「自分がブロックした分」に加えて「自分をブロックした分」も読めるようにしないと、
-- 相手の募集を非表示にする判定ができない。
create policy "blocks are viewable by related users"
  on blocks for select
  to authenticated
  using (auth.uid() = blocker_id or auth.uid() = blocked_id);

-- ブロックできるのは自分としてだけ
create policy "blocks are insertable by blocker"
  on blocks for insert
  to authenticated
  with check (auth.uid() = blocker_id);

-- 解除できるのは、自分がブロックしたものだけ
create policy "blocks are deletable by blocker"
  on blocks for delete
  to authenticated
  using (auth.uid() = blocker_id);

create index if not exists blocks_blocked_id_idx on blocks (blocked_id);
```

続けて、**ブロック相手には参加希望もメッセージも送れない**ようにする設定を
実行してください。画面側でも防いでいますが、データベース側でも二重に守ります。

```sql
-- ===== 9.17: ブロック相手には参加希望を送れないようにする =====
drop policy if exists "applications are insertable by applicant" on applications;

create policy "applications are insertable by applicant"
  on applications for insert
  to authenticated
  with check (
    auth.uid() = applicant_id
    and not exists (
      select 1
      from recruit_posts
      join blocks on (
        (blocks.blocker_id = auth.uid() and blocks.blocked_id = recruit_posts.user_id)
        or
        (blocks.blocker_id = recruit_posts.user_id and blocks.blocked_id = auth.uid())
      )
      where recruit_posts.id = applications.post_id
    )
  );

-- ===== 9.17: ブロック相手にはメッセージを送れないようにする =====
drop policy if exists "messages are insertable by chat participants" on messages;

create policy "messages are insertable by chat participants"
  on messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and exists (
      select 1
      from applications
      join recruit_posts on recruit_posts.id = applications.post_id
      where applications.id = messages.application_id
        and applications.status <> 'rejected'
        and (
          applications.applicant_id = auth.uid()
          or recruit_posts.user_id = auth.uid()
        )
        -- 当事者2人のあいだにブロックがあれば送れない
        and not exists (
          select 1 from blocks
          where (
            blocks.blocker_id = applications.applicant_id
            and blocks.blocked_id = recruit_posts.user_id
          ) or (
            blocks.blocker_id = recruit_posts.user_id
            and blocks.blocked_id = applications.applicant_id
          )
        )
    )
  );

-- ===== 9.17: グループチャットもブロックの対象にする =====
-- ホストとブロックし合っている人は、グループチャットを読むことも
-- 書くこともできないようにする。
drop policy if exists "group_messages are viewable by group members"
  on group_messages;

create policy "group_messages are viewable by group members"
  on group_messages for select
  to authenticated
  using (
    (
      exists (
        select 1 from recruit_posts
        where recruit_posts.id = group_messages.post_id
        and recruit_posts.user_id = auth.uid()
      )
      or exists (
        select 1 from applications
        where applications.post_id = group_messages.post_id
        and applications.applicant_id = auth.uid()
        and applications.status = 'accepted'
      )
    )
    and not exists (
      select 1
      from recruit_posts
      join blocks on (
        (blocks.blocker_id = auth.uid() and blocks.blocked_id = recruit_posts.user_id)
        or
        (blocks.blocker_id = recruit_posts.user_id and blocks.blocked_id = auth.uid())
      )
      where recruit_posts.id = group_messages.post_id
    )
  );

drop policy if exists "group_messages are insertable by group members"
  on group_messages;

create policy "group_messages are insertable by group members"
  on group_messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and (
      exists (
        select 1 from recruit_posts
        where recruit_posts.id = group_messages.post_id
        and recruit_posts.user_id = auth.uid()
      )
      or exists (
        select 1 from applications
        where applications.post_id = group_messages.post_id
        and applications.applicant_id = auth.uid()
        and applications.status = 'accepted'
      )
    )
    and not exists (
      select 1
      from recruit_posts
      join blocks on (
        (blocks.blocker_id = auth.uid() and blocks.blocked_id = recruit_posts.user_id)
        or
        (blocks.blocker_id = recruit_posts.user_id and blocks.blocked_id = auth.uid())
      )
      where recruit_posts.id = group_messages.post_id
    )
  );
```

### 9.17.2 動作確認の手順

1. アカウントAとBで、それぞれ募集を投稿しておく。
2. アカウントAで `/posts` を開き、アカウントBの投稿から
   **「投稿者のプロフィール」**を開く。
3. **「この人をブロックする」**を押す。何が起きるかの確認ダイアログが
   出ることを確認し、OKする。
4. `/posts` に戻る。**アカウントBの募集が消えている**ことを確認する。
5. アカウントBで `/posts` を開く。**アカウントAの募集も消えている**ことを
   確認する（効果が双方向であること）。
6. 両方のアカウントで `/applications` を開く。
   **相手とのやり取りが一覧から消えている**ことを確認する。
7. ブロックする前のチャットのURL（`/chat/参加希望のID`）を直接開く。
   「ブロックしているため、この相手とはやり取りできません。」と
   表示され、メッセージが見えないことを確認する。
   - グループチャットのURL（`/groups/募集のID`）でも、同じように
     入れないことを確認する。
8. アカウントAでナビゲーションバーの**「ブロック」**を開く。
   アカウントBが一覧に出ていることを確認する。
9. 「ブロックを解除する」を押す。確認ダイアログのあと、一覧から消える。
10. `/posts` と `/applications` に戻り、**アカウントBの募集とやり取りが
    再び表示される**ことを確認する。

---

## 9.18 通報機能

迷惑な相手を運営（＝あなた）に知らせられるようにしました。

- 相手のプロフィール（`/users/[ユーザーID]`）と、1対1チャットの画面に
  **「通報する」ボタン**が出る
- 理由（迷惑な行為／なりすまし／不適切な発言／業者・勧誘／その他）を選び、
  詳しい状況を任意で書いて送信する
- 通報の内容は `reports` テーブルに記録されるだけで、
  **相手には一切通知されない**

> **ブロックとの違い**
> ブロックは「自分が相手との関わりを断つ」もの、通報は「運営に知らせる」もの。
> 迷惑な相手には、両方を使ってもらうのが望ましい形です。
> 通報フォームにも、その旨の案内を出しています。

### 9.18.1 Supabaseにテーブルを追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.18: 通報 =====
create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  detail text,
  created_at timestamptz default now()
);

alter table reports enable row level security;

-- 通報を作れるのは、ログイン中の本人が「自分として」送るときだけ
create policy "reports are insertable by reporter"
  on reports for insert
  to authenticated
  with check (auth.uid() = reporter_id);

-- 読み取りの許可は作らない。
-- 通報された側にも、通報した側にも見せる必要がないため
-- （運営はSupabaseの管理画面から直接確認する）。

create index if not exists reports_reported_id_idx on reports (reported_id);
create index if not exists reports_created_at_idx on reports (created_at desc);
```

> **読み取りポリシーを作らない理由**
> RLSを有効にしたテーブルは、許可を作らないかぎり誰も読めません。
> 通報の内容は運営だけが見るものなので、アプリ側からは読めないままにしておきます。

### 9.18.2 通報を確認する方法

Supabaseの管理画面で確認します。

1. Supabaseのプロジェクトを開く
2. 左メニューの **Table Editor** → `reports` テーブルを選ぶ
3. `reason`（理由）、`detail`（詳しい状況）、`reported_id`（通報された人のID）を確認する
   - IDから相手を特定したい場合は、`profiles` テーブルで同じIDを探すと表示名が分かる

> 通報の一覧をアプリ内の管理画面で見られるようにもできますが、
> 利用者が増えてからで十分です。まずはこの方法で運用します。

### 9.18.3 動作確認の手順

1. アカウントAで、アカウントBのプロフィールを開く。
   **「通報する」ボタン**が出ていることを確認する。
2. 押すとフォームが開き、理由のプルダウンと詳しい状況の入力欄が
   出ることを確認する。
3. 理由を選んで送信する。「通報を受け付けました。」と表示されることを確認する。
4. アカウントBの画面には**何も表示されない**ことを確認する（通知されない）。
5. SupabaseのTable Editorで `reports` テーブルを開き、
   送った内容が1行入っていることを確認する。
6. 1対1チャットの画面でも、下部に「通報する」ボタンが出ることを確認する。
7. 自分自身のプロフィールには、通報ボタンが出ないことを確認する。

---

## 9.19 パスワードの再設定

パスワードを忘れた人が、自分で再設定できるようになりました。
**新しいテーブルは不要**ですが、Supabaseの設定変更が必要です。

### 流れ

1. ログイン画面の **「パスワードをお忘れの方」** を押す
2. `/forgot-password` でメールアドレスを入力 → 再設定用のメールが届く
3. メール内のリンクを押すと `/reset-password` が開く
4. 新しいパスワードを2回入力して保存 → ログイン画面へ

> **仕組み**: メールのリンクを踏むと、Supabaseが一時的なログイン状態を作ります。
> その状態でパスワードを変更する、という流れです。
> つまり「リンクを踏めた人＝そのメールを受け取れる本人」として扱っています。

### 9.19.1 Supabaseの設定（必須）

**Authentication → URL Configuration** を開き、次の2つを設定してください。
ここが未設定だと、メールのリンクを押しても正しい画面に戻れません。

| 項目 | 設定する値 |
|---|---|
| Site URL | `http://35.77.35.244:3000` |
| Redirect URLs | `http://35.77.35.244:3000/reset-password` |

> ⚠️ **Vercelへデプロイしたら、この2つを新しいURLに変更してください。**
> 変更を忘れると、再設定リンクが開発用のアドレスに飛んでしまいます。

### 9.19.2 メール送信の制限について

Supabase標準のメール送信は **1時間あたり数通まで** という制限があります
（開発中に `email rate limit exceeded` が出たのと同じ制限です）。

- 動作確認では、**送信を繰り返さない**でください
- 「Confirm email」をオフにしていても、**再設定メールは送信されます**（別の仕組み）
- 本番公開時は、独自のメール送信サービス（SendGridなど）を
  Supabaseの **Project Settings → Authentication → SMTP Settings** で
  設定するのが推奨です

### 9.19.3 動作確認の手順

1. ログイン画面に **「パスワードをお忘れの方」** のリンクが出ていることを確認する。
2. 押して、登録済みのメールアドレスを入力し、「再設定メールを送る」を押す。
3. 「メールを送りました」の画面に変わることを確認する。
4. メールを確認する（迷惑メールフォルダも確認）。
   届いたメールのリンクを押す。
5. `/reset-password` が開き、新しいパスワードの入力欄が出ることを確認する。
6. わざと2つの欄に違う文字を入れて送信し、
   **「2つのパスワードが一致しません。」**と出ることを確認する。
7. 同じパスワードを2回入力して送信する。「パスワードを変更しました」と
   表示されることを確認する。
8. 「ログイン画面へ」を押し、**新しいパスワードでログインできる**ことを確認する。
9. **古いパスワードではログインできない**ことも確認する。
10. メールのリンクを使わずに `/reset-password` を直接開くと、
    「リンクの有効期限が切れています」と表示されることを確認する。

---

## 9.20 Vercelへのデプロイ（公開）

アプリを **https://bond-app-nu.vercel.app** で公開しました。

### 設定した内容

| 項目 | 値 |
|---|---|
| Root Directory | `bond-app`（リポジトリのトップではなくこのフォルダ） |
| 環境変数 `NEXT_PUBLIC_SUPABASE_URL` | `https://zqkriuugknfhtnsmcvck.supabase.co` |
| 環境変数 `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabaseのanonキー |

> `anon` キーは、もともとブラウザに配信される前提の公開鍵です。
> データの保護はRLS（行単位のアクセス制御）が担っています。
> 一方 `service_role` キーは絶対に公開しないでください（このアプリでは使っていません）。

### Supabase側の設定（Authentication → URL Configuration）

| 項目 | 値 |
|---|---|
| Site URL | `https://bond-app-nu.vercel.app` |
| Redirect URLs | `https://bond-app-nu.vercel.app/**` と `http://35.77.35.244:3000/**` |

開発用のEC2のURLも残してあるので、両方の環境でパスワード再設定などが動きます。

### 更新のしかた

`main` ブランチに push すると、Vercelが自動でビルドして公開します。

```bash
cd /home/ec2-user/myapp
git add -A
git commit -m "変更内容"
git push
```

数分後に本番へ反映されます。Vercelのダッシュボードで進行状況を確認できます。

### 環境変数を変えたときの注意

環境変数を修正しただけでは反映されません。
**Deployments タブ → 最新のデプロイの「⋯」→ Redeploy** で再デプロイしてください。

### うまくいかないときは

| 症状 | 原因 |
|---|---|
| `Invalid login credentials` | メールアドレス／パスワードの間違い（接続自体は成功している） |
| `Failed to fetch`・無反応 | 環境変数が未設定か、値が間違っている（`/rest/v1/` などを付けていないか確認） |
| ビルドが失敗する | Root Directory が `bond-app` になっているか確認 |
| 再設定メールのリンクがトップページに飛ぶ | Redirect URLs にそのURLが登録されていない |

---

## 9.21 募集に「活動の目的・頻度・募集期限」を追加

ペルソナ分析で最も多かった「**応募する前に相手の熱量が分からない**」という
課題への対策です。これまで自由記述の詳細説明に埋もれていた情報を、
選択式の項目として独立させました。

### 追加した項目

| 項目 | 形式 | 選択肢 |
|---|---|---|
| 活動の目的 | プルダウン | コピーバンド／オリジナル／どちらでも |
| 活動の頻度 | プルダウン | 月1回程度／月2〜3回／週1回以上／相談して決めたい |
| 募集の期限 | 日付（任意） | 過ぎると「募集終了」扱いになる |

### 画面での扱い

- 投稿フォーム・編集フォームに入力欄が増える
- 一覧のカードに `目的: オリジナル ／ 頻度: 月2〜3回 ／ 募集期限: 2026-09-30` と表示
- **絞り込みに「活動の目的」「活動の頻度」が追加**される
- **期限を過ぎた募集**は、全パート決定済みと同じ扱いで
  一覧の下部に移動し、参加希望ボタンも出なくなる
  （「この募集は、募集期限を過ぎました」と表示）

> 期限は「その日いっぱいまで有効」です。9月30日を指定した場合、
> 9月30日中は応募でき、10月1日から募集終了になります。

### 9.21.1 Supabaseに列を追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.21: 募集の目的・頻度・期限 =====
alter table recruit_posts add column if not exists purpose text;
alter table recruit_posts add column if not exists frequency text;
alter table recruit_posts add column if not exists deadline date;
```

> 既存の投稿は空欄（未設定）になり、一覧では表示されません。
> 編集画面から設定できます。

### 9.21.2 動作確認の手順

1. `/posts/new` で募集を投稿する。**活動の目的・活動の頻度・募集の期限**の
   入力欄が出ていることを確認する。
2. 目的を「オリジナル」、頻度を「週1回以上」、期限を**未来の日付**にして投稿する。
3. `/posts` の一覧に `目的: オリジナル ／ 頻度: 週1回以上 ／ 募集期限: …` と
   表示されることを確認する。
4. 絞り込みの「活動の目的」で「コピーバンド」を選ぶと、その投稿が
   **消える**ことを確認する。「オリジナル」を選ぶと出てくることも確認する。
5. 「絞り込みをリセット」で、目的・頻度の選択も戻ることを確認する。
6. 編集画面を開き、期限を**過去の日付**に変更して保存する。
7. 一覧でその投稿が**下部に移動**し、「募集終了」バッジと
   「この募集は、募集期限を過ぎました」が表示され、
   **参加希望ボタンが出ない**ことを確認する。
8. 既存の（この機能より前に作った）投稿では、目的・頻度の行が
   表示されないことを確認する。

---

## 9.22 プロフィールに演奏動画・経験年数・サポート可否を追加

ペルソナ分析の「**自分の演奏を見せる手段がない**」「経験の合わない相手から
連絡が来て選別に時間がかかる」（ドラム・経験15年の高橋さん）への対策です。

### 追加した項目（すべて任意）

| 項目 | 形式 | 内容 |
|---|---|---|
| 演奏の経験年数 | プルダウン | 1年未満／1〜3年／3〜5年／5〜10年／10年以上 |
| サポート・掛け持ち歓迎 | チェックボックス | オンにするとプロフィールにバッジが出る |
| 演奏動画のURL | YouTube URL | プロフィールに動画が埋め込み表示される |

### 画面での扱い

- `/profile` に入力欄が増える。動画URLは**入力中にその場でプレビュー**される
  （募集投稿の参考音源と同じ仕組み）
- `/users/[ユーザーID]` では、パート欄に `ドラム（経験 10年以上）` のように
  経験年数が並び、サポート可の人には**「サポート・掛け持ち歓迎」バッジ**が出る
- 自己紹介の下に**演奏動画が埋め込み表示**される

### 9.22.1 Supabaseに列を追加する

**SupabaseのSQL Editor** で以下を実行してください。

```sql
-- ===== 9.22: プロフィールの充実 =====
alter table profiles add column if not exists video_url text;
alter table profiles add column if not exists experience text;
alter table profiles add column if not exists support_ok boolean not null default false;
```

> 既存のプロフィールは、経験年数と動画が未設定、サポート可否はオフになります。

### 9.22.2 動作確認の手順

1. `/profile` を開く。**経験の年数・サポート歓迎のチェック・演奏動画のURL**の
   欄が増えていることを確認する。
2. 演奏動画のURLにYouTubeのURLを貼る。**その場で動画のプレビュー**が
   出ることを確認する。
3. わざとYouTube以外のURL（例: `https://example.com`）を入れると、
   「このURLからは動画を認識できませんでした」と出ることを確認する。
4. 経験年数を選び、「サポート・掛け持ちでの参加も歓迎」にチェックを入れて保存する。
5. ページを再読み込みし、入力した内容が残っていることを確認する。
6. 別のアカウントで `/posts` を開き、その人の「投稿者のプロフィール」を押す。
   - パート欄に **`ドラム（経験 10年以上）`** のように表示される
   - **「サポート・掛け持ち歓迎」バッジ**が出る
   - 自己紹介の下に**演奏動画が埋め込み表示**される
7. 何も設定していないアカウントのプロフィールでは、
   経験年数・バッジ・動画が表示されないことを確認する。

---

## 10. 開発中だけの設定（**まだ戻していない・要対応**）

動作確認をやりやすくするために、本来の設定から変えている箇所があります。

> ⚠️ **すでにVercelで公開済みですが、以下の設定はまだ開発用のままです。**
> 実際に利用者を集める前に対応してください。
> 身内でのテスト段階であれば、このままでも進められます。

### 10.1 メール確認をオフにしている

Supabaseは初期状態だと、新規登録のあとメールのリンクを押すまでログインできません
（押さずにログインすると `Email not confirmed` というエラーになります）。
ただしSupabaseの標準メール送信は1時間に数通までという制限があり、
迷惑メールにも入りやすいため、テスト用に2アカウント作るだけでも詰まります。

そのため開発中は、次の場所でオフにしています。

```
Authentication → Sign In / Providers → Email → 「Confirm email」をオフ
```

すでに登録済みのアカウントは未確認のままなので、以下のSQLで確認済みにしました。
（アカウントを削除して作り直すと、そのアカウントの募集投稿や参加希望も
一緒に消えてしまうため、この方法をとっています）

```sql
update auth.users
set email_confirmed_at = now()
where email_confirmed_at is null;
```

> ⚠️ **公開前にやること**: 「Confirm email」を**オンに戻す**。
> オフのままだと、実在しないメールアドレスでも登録できてしまいます。

### 10.2 アプリをEC2のIPアドレスで直接開いている

開発サーバーを `http://35.77.35.244:3000` のように、EC2のパブリックIPで
直接開いています。これはAWSのセキュリティグループ（ファイアウォール）で
3000番ポートを「マイIP」限定で開けているためです。

> ⚠️ **開発が終わったらやること**: セキュリティグループの3000番のルールを削除する。
> Next.jsの開発サーバーは公開向けに作られておらず、
> エラー画面にソースコードが表示されることがあります。
> 本番公開はVercelへのデプロイで行います。

---

## ファイル構成（役割）

```
bond-app/
├── app/
│   ├── layout.js               # 全ページ共通の土台（ナビバーを表示）
│   ├── page.js                 # トップページ
│   ├── globals.css             # アプリ全体の見た目
│   ├── components/
│   │   ├── NavBar.js           # ログイン状態に応じて表示が変わるナビゲーションバー
│   │   ├── AreaSelect.js       # 地方ブロック見出し付きの都道府県プルダウン
│   │   ├── GenreCheckboxes.js  # ジャンルを複数選ぶチェックボックス
│   │   ├── Toast.js            # 「送信しました」などの一瞬だけ出る通知
│   │   └── ReportForm.js       # 相手を通報するフォーム（プロフィール・チャットで使う）
│   ├── signup/page.js          # 新規登録ページ
│   ├── login/page.js           # ログインページ
│   ├── forgot-password/page.js # パスワード再設定メールを送るページ
│   ├── reset-password/page.js  # 新しいパスワードを設定するページ
│   ├── profile/page.js         # 自分のプロフィール登録・編集ページ
│   ├── users/
│   │   └── [userId]/page.js    # 他の人のプロフィール表示ページ（ブロック・通報もここから）
│   ├── blocks/page.js          # ブロックした人の一覧・解除
│   ├── posts/
│   │   ├── page.js             # 募集一覧（絞り込み、自分の投稿は編集・削除・パート状態変更、他人の投稿には参加希望ボタン）
│   │   ├── new/page.js         # 募集投稿フォーム
│   │   └── [postId]/edit/page.js  # 募集の編集フォーム
│   ├── applications/page.js    # 参加希望の一覧（送った分・届いた分、チャットへの入口・未読/新着バッジ）
│   ├── chat/
│   │   └── [applicationId]/page.js  # 参加希望1件ごとの1対1チャット画面
│   └── groups/
│       └── [postId]/page.js    # 募集1件ごとのグループチャット画面
├── lib/
│   ├── supabaseClient.js       # Supabaseへの接続設定（1箇所にまとめている）
│   ├── constants.js            # パート・ジャンル・エリアの選択肢
│   ├── chat.js                 # チャットの未読判定・既読記録の共通処理
│   ├── applications.js         # 参加希望の状態・新着判定・既読記録の共通処理
│   ├── posts.js                # 新着の募集の判定・既読記録の共通処理
│   ├── group.js                # グループチャットの作成・参加者判定の共通処理
│   ├── blocks.js               # ブロックの登録・解除・判定の共通処理
│   ├── reports.js              # 通報の送信と、理由の選択肢
│   └── youtube.js              # YouTube URL → 埋め込み用URLへの変換
├── .env.local.example          # 環境変数の見本（実際の値は .env.local に書く）
└── README.md                   # このファイル
```

各ファイルの先頭には、そのファイルが何をするものかをコメントで書いています。

## 次のステップ

`requirements.md` のMVP機能（①〜⑤）はすべて実装し、Vercelでの公開も完了しました。
残っている作業は次のとおりです。

**公開に伴う対応（利用者を集める前に）**

- 10章の「開発中だけの設定」を本番向けに戻す（メール確認をオンにする、
  EC2の3000番ポートを閉じる）
- 利用規約・プライバシーポリシーの用意

**機能の追加（優先度順）**

1. 募集に「活動目的（コピー／オリジナル）・活動頻度・募集期限」を追加
2. プロフィールに演奏動画・経験年数・サポート可否を追加
3. 本物のプッシュ通知（HTTPSになったので実装可能。Service Worker＋Web Push）
4. 成立率が見える管理用ダッシュボード

**技術的な改善**

- チャットは3秒おきに新着を取りにいく簡単な仕組みなので、
  利用者が増えたらSupabaseのリアルタイム機能に置き換える
- Node.jsを20以上に上げる（Supabaseのライブラリが警告を出している）

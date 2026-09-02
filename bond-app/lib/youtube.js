// このファイルの役割:
// YouTubeのURL（"watch?v=..." 形式や "youtu.be/..." 形式など）から
// 動画IDだけを取り出し、埋め込みプレーヤー用のURLに変換する。
// URLとして正しく読めない場合や、YouTubeのURLでない場合は null を返す
// （呼び出し側はnullなら埋め込みを表示しない、という使い方をする）。

export function getYoutubeEmbedUrl(url) {
  if (!url) return null;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  // 例: https://www.youtube.com/watch?v=XXXXXXXXXXX
  if (parsed.hostname.includes("youtube.com")) {
    const videoId = parsed.searchParams.get("v");
    return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
  }

  // 例: https://youtu.be/XXXXXXXXXXX
  if (parsed.hostname.includes("youtu.be")) {
    const videoId = parsed.pathname.replace("/", "");
    return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
  }

  return null;
}

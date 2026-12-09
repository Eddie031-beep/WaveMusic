// Timed lyrics from YouTube Music for the exact video that is playing (?id=<videoId>).
// They come with the track itself (source: LyricFind / Musixmatch), so they are in time with that
// audio; the community lyrics (lrclib) are only the fallback in the app.
//   200 { lines: [{ t: seconds, text }], source }   or   { lines: [], plain?: string, source? }
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Line = { t: number; text: string };
type Answer = { lines: Line[]; plain?: string; source?: string };

const WEB = { clientName: "WEB_REMIX", clientVersion: "1.20241211.01.00", num: 67, ua: "Mozilla/5.0" };
// Only the mobile app's client gets the timed lines; the web one gets plain text.
const ANDROID = {
  clientName: "ANDROID_MUSIC",
  clientVersion: "7.27.52",
  num: 21,
  ua: "com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14) gzip",
  extra: { androidSdkVersion: 34, osName: "Android", osVersion: "14" },
};

const cache = new Map<string, { at: number; data: Answer }>();
const TTL = 12 * 60 * 60 * 1000;

async function post(path: string, client: typeof WEB & { extra?: Record<string, unknown> }, body: Record<string, unknown>) {
  const res = await fetch(`https://music.youtube.com/youtubei/v1/${path}?prettyPrint=false`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": client.ua,
      "x-youtube-client-name": String(client.num),
      "x-youtube-client-version": client.clientVersion,
    },
    body: JSON.stringify({
      context: { client: { clientName: client.clientName, clientVersion: client.clientVersion, hl: "es", gl: "US", ...(client.extra ?? {}) } },
      ...body,
    }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`youtube ${res.status}`);
  return res.json();
}

/** Every value under `key`, anywhere in the answer. */
function find(o: unknown, key: string, out: unknown[] = []): unknown[] {
  if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o)) {
      if (k === key) out.push(v);
      find(v, key, out);
    }
  }
  return out;
}

const runsText = (v: unknown) =>
  ((v as { runs?: { text?: string }[] })?.runs ?? []).map((r) => r.text ?? "").join("") || (typeof v === "string" ? v : "");

async function lyricsOf(id: string): Promise<Answer> {
  const next = await post("next", WEB, { videoId: id });
  const browseId = find(next, "browseId").find((b) => typeof b === "string" && b.startsWith("MPLYt")) as string | undefined;
  if (!browseId) return { lines: [] };

  const res = await post("browse", ANDROID, { browseId });
  const timed = find(res, "timedLyricsData")[0] as { lyricLine?: string; cueRange?: { startTimeMilliseconds?: string } }[] | undefined;
  const source = runsText(find(res, "footer")[0]) || runsText(find(res, "sourceMessage")[0]) || undefined;
  if (timed?.length) {
    const lines = timed
      .map((l) => ({ t: Number(l.cueRange?.startTimeMilliseconds ?? NaN) / 1000, text: (l.lyricLine ?? "").trim() }))
      .filter((l) => Number.isFinite(l.t) && l.text && l.text !== "♪");
    if (lines.length) return { lines, source };
  }
  const plain = runsText(find(res, "description")[0]) || undefined;
  return { lines: [], plain, source };
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^[\w-]{6,20}$/.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.data);
  try {
    const data = await lyricsOf(id);
    cache.set(id, { at: Date.now(), data });
    if (cache.size > 2000) cache.delete(cache.keys().next().value!);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ lines: [] }, { status: 502 });
  }
}

"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Blend, Check, Copy, Link2, Loader2, Share2, Users } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { usePlaylists } from "@/lib/playlists-context";
import { blendTracks, buildTaste, decodeTaste, encodeTaste, matchScore, sharedArtistNames, type Taste } from "@/lib/blend";
import { cn } from "@/lib/utils";

const NAME_KEY = "wavemusic:profile-name";

export default function BlendPage() {
  return (
    <Suspense fallback={null}>
      <BlendView />
    </Suspense>
  );
}

function BlendView() {
  const router = useRouter();
  const params = useSearchParams();
  const { liked, plays, toast } = usePlayer();
  const { createPlaylist } = usePlaylists();

  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [input, setInput] = useState("");
  const [theirs, setTheirs] = useState<Taste | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; with: string } | null>(null);

  useEffect(() => setName(localStorage.getItem(NAME_KEY) ?? ""), []);
  useEffect(() => {
    if (name.trim()) localStorage.setItem(NAME_KEY, name.trim());
  }, [name]);

  const mine = useMemo(() => buildTaste(name, liked, plays), [name, liked, plays]);

  // Opened from someone's link (/blend?c=…): read their taste right away.
  const invite = params.get("c");
  useEffect(() => {
    if (!invite) return;
    decodeTaste(invite)
      .then(setTheirs)
      .catch(() => setError("Este enlace de fusión no es válido o está incompleto."));
  }, [invite]);

  const makeLink = async () => {
    if (!name.trim()) return setError("Escribe tu nombre para que sepan de quién es la fusión.");
    if (!mine.songs.length) return setError("Aún no tienes canciones en Tus me gusta: dale ♡ a algunas primero.");
    setError("");
    const code = await encodeTaste(mine);
    setLink(`${location.origin}/blend?c=${code}`);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const share = async () => {
    if (navigator.share) await navigator.share({ title: "Fusión en WaveMusic", text: `${name} quiere combinar su música contigo`, url: link }).catch(() => {});
    else copy();
  };

  const readPasted = async () => {
    setError("");
    try {
      setTheirs(await decodeTaste(input));
    } catch {
      setError("No reconozco ese enlace. Pega el enlace completo que te enviaron.");
    }
  };

  const createBlend = () => {
    if (!theirs) return;
    if (!name.trim()) return setError("Escribe tu nombre primero.");
    setBusy(true);
    const ids = blendTracks(mine, theirs);
    const match = matchScore(mine, theirs);
    const id = createPlaylist(`${name.trim()} + ${theirs.name}`, ids, {
      description: `Fusión de tus gustos con los de ${theirs.name}.`,
      blend: { with: theirs.name, match },
    });
    setBusy(false);
    setCreated({ id, with: theirs.name });
    toast(`Fusión creada con ${theirs.name}`);
    if (!link) void makeLink();
  };

  const match = theirs ? matchScore(mine, theirs) : 0;
  const shared = theirs ? sharedArtistNames(mine, theirs).slice(0, 6) : [];

  return (
    <div className="relative min-h-full pb-12">
      <div className="absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-[#1e6f5c]/80 via-[#123b33]/60 to-transparent" />
      <div className="relative mx-auto max-w-3xl px-6 pt-12">
        <div className="flex items-center gap-5">
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white/10">
            <Blend size={40} />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-white/70">Crear</p>
            <h1 className="text-4xl font-extrabold tracking-tight @2xl:text-5xl">Fusión</h1>
            <p className="mt-1 text-sm text-white/70">Combina tus gustos con los de otra persona en una sola playlist.</p>
          </div>
        </div>

        <label className="mt-8 block">
          <span className="text-sm font-bold">Tu nombre</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Cómo te verá la otra persona"
            maxLength={30}
            className="mt-2 w-full rounded-md bg-elevated px-4 py-3 text-sm outline-none ring-white/80 focus:ring-2"
          />
        </label>

        {error ? <p className="mt-3 rounded-md bg-[#e91429]/15 px-4 py-2 text-sm text-[#ff8a95]">{error}</p> : null}

        {created ? (
          <section className="mt-8 rounded-xl bg-elevated p-6">
            <p className="flex items-center gap-2 text-lg font-bold">
              <Check size={20} className="text-spotify" /> Fusión con {created.with} creada
            </p>
            <p className="mt-2 text-sm text-muted">
              Para que {created.with} tenga la misma fusión, envíale tu enlace:
            </p>
            <LinkBox link={link} copied={copied} onCopy={copy} onShare={share} />
            <button
              onClick={() => router.push(`/playlist/${created.id}`)}
              className="mt-5 rounded-full bg-spotify px-6 py-3 text-sm font-bold text-black transition hover:scale-105"
            >
              Ir a la fusión
            </button>
          </section>
        ) : theirs ? (
          <section className="mt-8 rounded-xl bg-elevated p-6">
            <p className="flex items-center gap-2 text-sm text-muted">
              <Users size={16} /> {invite ? `${theirs.name} te invitó a una fusión` : `Gustos de ${theirs.name}`}
            </p>
            <div className="mt-4 flex items-end gap-4">
              <span className="text-6xl font-extrabold tracking-tighter text-spotify">{match}%</span>
              <span className="pb-2 text-sm text-muted">de coincidencia entre tú y {theirs.name}</span>
            </div>
            {shared.length ? (
              <p className="mt-3 text-sm">
                <span className="text-muted">Los dos escuchan: </span>
                {shared.join(", ")}
              </p>
            ) : (
              <p className="mt-3 text-sm text-muted">Tienen gustos distintos: la fusión les servirá para descubrir música nueva.</p>
            )}
            <button
              disabled={busy}
              onClick={createBlend}
              className="mt-6 flex items-center gap-2 rounded-full bg-spotify px-6 py-3 text-sm font-bold text-black transition hover:scale-105 disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Blend size={16} />}
              Crear fusión
            </button>
          </section>
        ) : null}

        {!created ? (
          <div className="mt-8 grid gap-4 @3xl:grid-cols-2">
            <section className={cn("rounded-xl bg-elevated p-6", invite && theirs && "opacity-80")}>
              <p className="flex items-center gap-2 text-[16px] font-bold">
                <Share2 size={18} /> Invita a alguien
              </p>
              <p className="mt-2 text-sm text-muted">
                Genera tu enlace con tus canciones favoritas y envíaselo. Cuando lo abra en su WaveMusic tendrán su fusión.
              </p>
              {link ? (
                <LinkBox link={link} copied={copied} onCopy={copy} onShare={share} />
              ) : (
                <button onClick={makeLink} className="mt-4 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black transition hover:scale-105">
                  Generar mi enlace
                </button>
              )}
              <p className="mt-3 text-xs text-muted">Incluye {mine.songs.length} de tus canciones (lo que más escuchas y tus últimos me gusta).</p>
            </section>

            {!invite ? (
              <section className="rounded-xl bg-elevated p-6">
                <p className="flex items-center gap-2 text-[16px] font-bold">
                  <Link2 size={18} /> ¿Te enviaron un enlace?
                </p>
                <p className="mt-2 text-sm text-muted">Pégalo aquí para ver cuánto coinciden y crear la fusión.</p>
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Pega aquí el enlace de fusión"
                  rows={3}
                  className="mt-4 w-full resize-none rounded-md bg-highlight px-3 py-2 text-xs outline-none ring-white/80 focus:ring-2"
                />
                <button
                  disabled={!input.trim()}
                  onClick={readPasted}
                  className="mt-3 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black transition hover:scale-105 disabled:opacity-40"
                >
                  Ver coincidencia
                </button>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function LinkBox({ link, copied, onCopy, onShare }: { link: string; copied: boolean; onCopy: () => void; onShare: () => void }) {
  if (!link) return <Loader2 size={18} className="mt-4 animate-spin text-muted" />;
  return (
    <div className="mt-4 space-y-2">
      <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="w-full truncate rounded-md bg-highlight px-3 py-2 text-xs text-muted outline-none" />
      <div className="flex gap-2">
        <button onClick={onCopy} className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-black transition hover:scale-105">
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Copiado" : "Copiar enlace"}
        </button>
        <button onClick={onShare} className="flex items-center gap-2 rounded-full border border-white/40 px-4 py-2 text-sm font-bold transition hover:border-white">
          <Share2 size={16} /> Compartir
        </button>
      </div>
    </div>
  );
}

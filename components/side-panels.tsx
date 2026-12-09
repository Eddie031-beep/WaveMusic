"use client";

import { useCallback, useEffect, useState } from "react";
import { Bluetooth, ExternalLink, Headphones, Laptop, Monitor, Play, Plug, Speaker, X } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { setRightView, rightPanelWidth, type RightView } from "@/lib/right-panel";
import { trackMap } from "@/lib/data";
import { cn } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";

function Frame({ children, label }: { children: React.ReactNode; label: string }) {
  const [width, setWidth] = useState(340);
  useEffect(() => setWidth(rightPanelWidth()), []);
  return (
    <aside aria-label={label} className="panel-in relative hidden shrink-0 flex-col overflow-hidden rounded-lg bg-base md:flex" style={{ width }}>
      {children}
    </aside>
  );
}

function CloseBtn({ onClose }: { onClose: () => void }) {
  return (
    <button onClick={onClose} aria-label="Cerrar" title="Cerrar" className="rounded-full p-1.5 text-muted transition hover:bg-highlight hover:text-white">
      <X size={18} />
    </button>
  );
}

/** "Fila de reproducción" and "Escuchado recientemente", as two tabs of one panel. */
export function QueuePanel({ tab, onClose }: { tab: Extract<RightView, "queue" | "recent">; onClose: () => void }) {
  const { queue, currentIndex, currentTrack, recents } = usePlayer();
  const upcoming = queue.slice(currentIndex + 1, currentIndex + 81);
  const recentIds = recents.filter((id) => id !== currentTrack?.id);

  return (
    <Frame label="Fila de reproducción">
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <div role="tablist" className="flex gap-5">
          {(
            [
              ["queue", "Fila de reproducción"],
              ["recent", "Escuchado recientemente"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setRightView(id)}
              className={cn(
                "relative py-2.5 text-[14px] font-bold transition",
                tab === id ? "text-white" : "text-muted hover:text-white"
              )}
            >
              {label}
              <span
                className={cn(
                  "absolute inset-x-0 bottom-0 h-0.5 origin-left rounded-full bg-spotify transition-transform duration-300",
                  tab === id ? "scale-x-100" : "scale-x-0"
                )}
              />
            </button>
          ))}
        </div>
        <CloseBtn onClose={onClose} />
      </div>

      <div key={tab} className="min-h-0 flex-1 overflow-y-auto px-2 pt-3 pb-4 fade-up">
        {tab === "queue" ? (
          <>
            <h3 className="px-2 pb-2 text-[16px] font-bold">Estás escuchando</h3>
            {currentTrack ? <Row id={currentTrack.id} active /> : <p className="px-2 text-sm text-muted">Aún no suena nada.</p>}
            <h3 className="px-2 pt-5 pb-2 text-[16px] font-bold">Próximas canciones</h3>
            {upcoming.length ? (
              upcoming.map((id, i) => <Row key={`${id}-${i}`} id={id} delay={i} />)
            ) : (
              <p className="px-2 text-sm text-muted">No hay más canciones en la fila. Añade alguna con “Agregar a la fila”.</p>
            )}
          </>
        ) : recentIds.length ? (
          recentIds.map((id, i) => <Row key={id} id={id} delay={i} context={recentIds} />)
        ) : (
          <p className="px-2 text-sm text-muted">Las canciones que escuches aparecerán aquí.</p>
        )}
      </div>
    </Frame>
  );
}

function Row({ id, active, delay = 0, context }: { id: string; active?: boolean; delay?: number; context?: string[] }) {
  const { playTrack } = usePlayer();
  const track = trackMap.get(id);
  if (!track) return null;
  return (
    <button
      onClick={() => !active && playTrack(id, context)}
      className="group flex w-full items-center gap-3 rounded-md p-2 text-left transition hover:bg-white/10 fade-up"
      style={delay < 14 ? { animationDelay: `${delay * 25}ms`, animationFillMode: "backwards" } : undefined}
    >
      <span className="relative shrink-0">
        <CoverImage src={track.cover} alt={track.album} className="h-12 w-12" />
        {!active ? (
          <span
            onClick={(e) => {
              e.stopPropagation();
              playTrack(id, context);
            }}
            role="button"
            aria-label={`Reproducir ${track.title}`}
            className="absolute inset-0 flex items-center justify-center rounded bg-black/50 opacity-0 transition group-hover:opacity-100"
          >
            <Play size={18} fill="currentColor" strokeWidth={0} />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px] font-medium", active ? "text-spotify" : "text-white")}>{track.title}</span>
        <span className="flex items-center gap-1.5 text-[13px] text-muted">
          {track.explicit ? (
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] bg-muted/40 text-[9px] font-bold text-white/80">E</span>
          ) : null}
          <span className="truncate">{track.artist}</span>
        </span>
      </span>
    </button>
  );
}

type Output = { id: string; label: string };

function iconFor(label: string) {
  if (/bluetooth|airpods|buds|hands-free|manos libres|jbl|bose|sony wh|wf-|beats/i.test(label)) return Bluetooth;
  if (/auricular|headphone|headset|cascos/i.test(label)) return Headphones;
  if (/hdmi|display|monitor|tv\b|nvidia|amd high definition/i.test(label)) return Monitor;
  return Speaker;
}

/** Real audio outputs of this computer: speakers, wired headphones and paired Bluetooth devices. */
export function DevicesPanel({ onClose }: { onClose: () => void }) {
  const { outputDevice, setOutputDevice, toast } = usePlayer();
  const [outputs, setOutputs] = useState<Output[]>([]);
  const [named, setNamed] = useState(false);
  const canSwitch = typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;

  const refresh = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const outs = all.filter((d) => d.kind === "audiooutput");
    setNamed(outs.some((d) => d.label));
    setOutputs(outs.filter((d) => d.deviceId !== "communications").map((d) => ({ id: d.deviceId, label: d.label })));
  }, []);

  useEffect(() => {
    void refresh();
    // Plug in headphones or turn on a Bluetooth speaker: it shows up by itself.
    navigator.mediaDevices?.addEventListener?.("devicechange", refresh);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refresh);
  }, [refresh]);

  // Browsers only give device names after a permission prompt. The stream is closed right away.
  const askNames = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      toast("Sin ese permiso el navegador no muestra los nombres de tus dispositivos");
    }
    await refresh();
  };

  const currentId = outputDevice || "default";
  const current = outputs.find((o) => o.id === currentId);
  const currentLabel = current?.label.replace(/^(Predeterminado|Default)\s*-\s*/i, "") || "Salida de audio del sistema";
  const others = outputs.filter((o) => o.id !== currentId && o.id !== "default" && o.label);

  const pick = async (o: Output) => {
    const ok = await setOutputDevice(o.id);
    toast(ok ? `Sonando en ${o.label}` : "No se pudo cambiar a ese dispositivo");
  };

  const CurrentIcon = current?.label ? iconFor(current.label) : Laptop;

  return (
    <Frame label="Conectar a un dispositivo">
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <h2 className="text-[16px] font-bold">Conectar</h2>
        <CloseBtn onClose={onClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <div className="flex items-center gap-4 rounded-lg bg-white/[0.07] px-4 py-4 fade-up">
          <CurrentIcon size={24} className="shrink-0 text-spotify" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold text-spotify">Este equipo</p>
            <p className="truncate text-[13px] text-muted">{currentLabel}</p>
          </div>
        </div>

        {others.length ? (
          <>
            <h3 className="pt-6 pb-2 text-[15px] font-bold">Elige otro dispositivo</h3>
            {others.map((o, i) => {
              const Icon = iconFor(o.label);
              return (
                <button
                  key={o.id}
                  onClick={() => pick(o)}
                  disabled={!canSwitch}
                  className="flex w-full items-center gap-4 rounded-md px-2 py-3 text-left transition hover:bg-white/10 disabled:opacity-50 fade-up"
                  style={{ animationDelay: `${i * 40}ms`, animationFillMode: "backwards" }}
                >
                  <Icon size={22} className="shrink-0 text-white" />
                  <span className="min-w-0 truncate text-[14px] font-medium">{o.label}</span>
                </button>
              );
            })}
          </>
        ) : (
          <h3 className="pt-6 pb-1 text-[15px] font-bold">No se encontraron otros dispositivos</h3>
        )}

        {!named ? (
          <button
            onClick={askNames}
            className="mt-3 w-full rounded-full border border-white/30 py-2 text-[13px] font-bold transition hover:scale-[1.02] hover:border-white"
          >
            Mostrar mis altavoces y auriculares
          </button>
        ) : null}
        {!named ? (
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            El navegador pide permiso del micrófono solo para darte los nombres de tus dispositivos. WaveMusic no graba nada.
          </p>
        ) : null}
        {!canSwitch ? <p className="mt-3 text-[12px] text-muted">Este navegador no permite elegir la salida de audio. Usa Chrome o Edge.</p> : null}

        <div className="mt-6 space-y-6">
          <Tip icon={<Bluetooth size={22} />} title="Auriculares o altavoz Bluetooth">
            Empareja el dispositivo en la configuración de Bluetooth de Windows. Aparecerá aquí de forma automática.
          </Tip>
          <Tip icon={<Plug size={22} />} title="Conexión por cable">
            Conecta tus auriculares o altavoces al equipo y elígelos en la lista.
          </Tip>
        </div>
      </div>
      <a
        href="ms-settings:bluetooth"
        className="flex items-center justify-between border-t border-white/5 px-4 py-4 text-[14px] font-bold transition hover:bg-white/5"
      >
        ¿Tu dispositivo no aparece?
        <ExternalLink size={18} className="text-muted" />
      </a>
    </Frame>
  );
}

function Tip({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 fade-up">
      <span className="mt-0.5 shrink-0 text-white/80">{icon}</span>
      <div>
        <p className="text-[15px] font-bold">{title}</p>
        <p className="text-[13px] leading-snug text-muted">{children}</p>
      </div>
    </div>
  );
}

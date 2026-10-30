import { useEffect, useRef, useState } from "react";
import { ANOMALY_FLASH_MS, ANOMALY_TEXT, BOOT_SCRIPT, loadLabel, nextPercent, shouldShowAnomaly, type LineTone } from "@/lib/boot-script";

type Line = { text: string; tone: LineTone; suffix?: string; suffixTone?: LineTone };
type Phase = "cmd" | "glitch" | "collapse" | "blue" | "fadeout" | "done";
export type BootMode = "full" | "short";

const toneClass: Record<LineTone, string> = {
  text: "text-term-text",
  dim: "text-term-dim",
  ok: "text-term-ok",
  fail: "text-term-fail",
  warn: "text-term-warn",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CORRUPT = "▓▒░#@%&$!?/\\|<>";
const corrupt = (s: string, p = 0.25) =>
  s.split("").map((c) => (c !== " " && Math.random() < p ? CORRUPT[Math.floor(Math.random() * CORRUPT.length)] : c)).join("");

/** Rare corrupted line that flickers over black while the terminal is gone. */
function AnomalyFlash() {
  const [frame, setFrame] = useState(ANOMALY_TEXT);
  useEffect(() => {
    const id = setInterval(() => setFrame(corrupt(ANOMALY_TEXT, 0.45)), 60);
    return () => clearInterval(id);
  }, []);
  const layer =
    "absolute inset-0 flex items-center justify-center px-4 text-center font-mono text-sm tracking-[0.35em] sm:text-2xl";
  return (
    <div className="pointer-events-none fixed inset-0 z-[55] flex items-center justify-center overflow-hidden bg-term-bg">
      <div className="anomaly-flash relative inline-block" style={{ animationDuration: `${ANOMALY_FLASH_MS}ms` }}>
        <span className="anomaly-tear relative block px-4 text-center font-mono text-sm tracking-[0.35em] text-term-text sm:text-2xl">
          {frame}
        </span>
        <span aria-hidden className={`${layer} anomaly-shift-a text-sys-glow/75`}>
          {frame}
        </span>
        <span aria-hidden className={`${layer} anomaly-shift-b text-term-fail/65`}>
          {frame}
        </span>

      </div>
    </div>
  );
}


export function BootSequence({ mode, onDone, canSkip }: { mode: BootMode; onDone: () => void; canSkip: boolean }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [phase, setPhase] = useState<Phase>(mode === "full" ? "cmd" : "blue");
  const [welcome, setWelcome] = useState({ a: "", b: "" });
  const [anomaly, setAnomaly] = useState(false);

  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [lines]);

  useEffect(() => {
    let cancelled = false;
    const alive = () => !cancelled;

    async function runCmd() {
      for (const step of BOOT_SCRIPT) {
        if (!alive()) return;
        if (step.kind === "text") {
          if (step.typed) {
            setLines((l) => [...l, { text: "", tone: step.tone }]);
            for (let i = 1; i <= step.text.length; i++) {
              if (!alive()) return;
              const t = step.text.slice(0, i);
              setLines((l) => [...l.slice(0, -1), { text: t, tone: step.tone }]);
              await sleep(35 + Math.random() * 50);
            }
          } else {
            setLines((l) => [...l, { text: step.text, tone: step.tone }]);
          }
          await sleep(step.pause ?? 120);
        } else {
          const label = loadLabel(step.name);
          let pct = 0;
          setLines((l) => [...l, { text: `${label} 0%`, tone: "dim" }]);
          await sleep(200);
          while (pct < 100) {
            if (!alive()) return;
            pct = nextPercent(pct);
            const p = pct;
            setLines((l) => [...l.slice(0, -1), { text: `${label} ${p}%`, tone: "text" }]);
            await sleep(25 + Math.random() * 70 + (Math.random() < 0.08 ? 300 : 0));
          }
          const fail = step.result === "FAIL";
          if (fail) await sleep(500);
          setLines((l) => [
            ...l.slice(0, -1),
            { text: `${label} 100%`, tone: fail ? "fail" : "ok", suffix: ` [${step.result}]`, suffixTone: fail ? "fail" : "ok" },
          ]);
          await sleep(fail ? 800 : 180);
        }
      }
      if (!alive()) return;
      await sleep(700);
      setPhase("glitch");
      await sleep(900);
      if (!alive()) return;
      setPhase("collapse");
      await sleep(300);
      if (shouldShowAnomaly()) {
        setAnomaly(true);
        await sleep(ANOMALY_FLASH_MS);
        setAnomaly(false);
      }
    }



    async function runBlue() {
      if (!alive()) return;
      setPhase("blue");
      await sleep(500);
      const a = "Bem-vindo,";
      const b = "Jogador.";
      for (let i = 1; i <= a.length; i++) {
        if (!alive()) return;
        setWelcome({ a: a.slice(0, i), b: "" });
        await sleep(80);
      }
      await sleep(550);
      for (let i = 1; i <= b.length; i++) {
        if (!alive()) return;
        setWelcome({ a, b: b.slice(0, i) });
        await sleep(95);
      }
      await sleep(2600);
      if (!alive()) return;
      setPhase("fadeout");
      await sleep(900);
      if (!alive()) return;
      setPhase("done");
      doneRef.current();
    }

    (async () => {
      if (mode === "full") await runCmd();
      await runBlue();
    })();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  if (phase === "done") return null;

  const isTerm = phase === "cmd" || phase === "glitch" || phase === "collapse";

  return (
    <div className="fixed inset-0 z-50">
      {isTerm ? (
        <div className="flex h-full items-center justify-center bg-term-bg p-2 sm:p-6">
          <div
            className={`flex h-full max-h-[640px] w-full max-w-4xl flex-col overflow-hidden border border-term-dim/40 bg-term-bg shadow-2xl ${phase === "collapse" ? "term-collapse" : ""}`}
          >
            <div className="flex items-center justify-between border-b border-term-dim/30 bg-term-text/10 px-3 py-1 font-mono text-[11px] text-term-dim">
              <span>C:\WINDOWS\system32\cmd.exe</span>
              <span className="tracking-widest">─ ☐ ✕</span>
            </div>
            <div className="flex-1 overflow-y-auto p-3 font-mono text-[10px] leading-relaxed sm:text-sm">
              {lines.map((l, i) => {
                const g = phase === "glitch" && i % 4 === 1;
                return (
                  <div key={i} className={`whitespace-pre-wrap break-words ${toneClass[l.tone]} ${g ? "glitch" : ""}`}>
                    {g ? corrupt(l.text) : l.text || "\u00a0"}
                    {l.suffix && <span className={toneClass[l.suffixTone ?? l.tone]}>{l.suffix}</span>}
                    {i === lines.length - 1 && <span className="cursor ml-0.5 text-term-text">▌</span>}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
          </div>
        </div>
      ) : (
        <div className={`sys-bg flex h-full items-center justify-center p-6 ${phase === "fadeout" ? "fade-out" : ""}`}>
          <div className="holo fade-in w-full max-w-lg rounded-sm px-8 py-10 text-center">
            <div className="mb-6 flex items-center justify-center gap-2 font-display text-xs uppercase tracking-[0.4em] text-sys-glow">
              <span className="inline-block h-2 w-2 rounded-full bg-sys-glow shadow-[0_0_8px_currentColor]" />
              Notificação do sistema
            </div>
            <p className="glow-text min-h-[1.2em] font-display text-4xl font-light tracking-wide text-foreground sm:text-5xl">
              {welcome.a}
              {welcome.a && <br />}
              {welcome.b}
              <span className="cursor text-sys-glow">_</span>
            </p>
            <div className="mx-auto mt-8 h-[2px] w-48 overflow-hidden bg-sys-glow/20">
              {welcome.b.length > 0 && <div className="bar-fill h-full bg-sys-glow shadow-[0_0_10px_currentColor]" />}
            </div>
          </div>
        </div>
      )}
      {anomaly && <AnomalyFlash />}

      {canSkip && (<button

        onClick={() => {
          setPhase("done");
          doneRef.current();
        }}
        className="fixed bottom-4 right-4 z-[60] border border-term-dim/40 px-3 py-1 font-mono text-xs text-term-dim hover:text-term-text"
      >
        SKIP ▸▸
      </button>)}
    </div>
  );
}

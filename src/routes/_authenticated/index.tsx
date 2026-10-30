import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BootSequence, type BootMode } from "@/components/BootSequence";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "Player System — Arquivos do Mundo" },
      { name: "description", content: "Acesse o sistema interno do universo de Player: mundo, personagens, habilidades, missões e ranking." },
      { property: "og:title", content: "Player System — Arquivos do Mundo" },
      { property: "og:description", content: "Acesse o sistema interno do universo de Player." },
    ],
  }),
  loader: async ({ context }) => {
    const { data } = await supabase.from("profiles").select("username").eq("id", context.user.id).maybeSingle();
    if (!data?.username) throw redirect({ to: "/username" });
    return { username: data.username };
  },
  component: Home,
});

const SEEN_KEY = "player.boot.seen";
const MODE_KEY = "player.boot.mode";

const SECTIONS = [
  { title: "Mundo", desc: "Mapas, regiões e masmorras registradas." },
  { title: "Personagens", desc: "Fichas de jogadores e entidades conhecidas." },
  { title: "Habilidades", desc: "Banco de skills, classes e talentos." },
  { title: "Missões", desc: "Quests ativas, ocultas e de emergência." },
  { title: "Ranking", desc: "Classificação mundial dos Jogadores." },
  { title: "revive.sistem", desc: "Processo não responde. Acesso indisponível.", anomaly: true },
];

function Home() {
  const { username } = Route.useLoaderData();
  const navigate = useNavigate();
  const [boot, setBoot] = useState<{ mode: BootMode; canSkip: boolean } | null | "pending">("pending");
  const [prefMode, setPrefMode] = useState<BootMode>("full");

  useEffect(() => {
    const seen = localStorage.getItem(SEEN_KEY) === "1";
    const stored = (localStorage.getItem(MODE_KEY) as BootMode) || "full";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPrefMode(stored);
    setBoot({ mode: seen ? stored : reduced ? "short" : "full", canSkip: seen });
  }, []);

  function finish() {
    localStorage.setItem(SEEN_KEY, "1");
    setBoot(null);
  }

  function changeMode(m: BootMode) {
    setPrefMode(m);
    localStorage.setItem(MODE_KEY, m);
  }

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/login", replace: true });
  }

  if (boot === "pending") return <div className="fixed inset-0 bg-term-bg" />;

  return (
    <>
      {boot && <BootSequence mode={boot.mode} canSkip={boot.canSkip} onDone={finish} />}
      <main className="min-h-screen bg-background px-4 py-8 sm:px-8">
        <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="font-display text-xs uppercase tracking-[0.4em] text-sys-glow">Player System v1.0</p>
            <h1 className="glow-text font-display text-3xl font-light text-foreground">Jogador: {username}</h1>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs">
            <label className="text-muted-foreground">
              Abertura:{" "}
              <select
                value={prefMode}
                onChange={(e) => changeMode(e.target.value as BootMode)}
                className="border border-border bg-card px-1 py-0.5 text-foreground"
              >
                <option value="full">completa</option>
                <option value="short">reduzida</option>
              </select>
            </label>
            <button onClick={signOut} className="border border-border px-3 py-1 text-foreground hover:bg-accent">
              Sair
            </button>
          </div>
        </header>

        <section className="mx-auto mt-8 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="holo rounded-sm p-5 sm:col-span-2 lg:col-span-3">
            <p className="font-display text-xs uppercase tracking-[0.3em] text-sys-glow">Status</p>
            <div className="mt-3 grid grid-cols-2 gap-3 font-display text-lg text-foreground sm:grid-cols-4">
              <span>Nível: 1</span><span>Classe: ???</span><span>Rank: —</span><span>Conexão: estável</span>
            </div>
          </div>
          {SECTIONS.map((s) => (
            <article
              key={s.title}
              className={`holo rounded-sm p-5 ${s.anomaly ? "border-destructive/60 shadow-none" : ""}`}
            >
              <h2 className={`font-display text-xl ${s.anomaly ? "font-mono text-base text-destructive" : "text-foreground"}`}>
                {s.anomaly ? `[FAIL] ${s.title}` : s.title}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">{s.desc}</p>
            </article>
          ))}
        </section>
      </main>
    </>
  );
}

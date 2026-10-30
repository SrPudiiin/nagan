import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BootSequence, type BootMode } from "@/components/BootSequence";
import { supabase } from "@/integrations/supabase/client";
import { useSuspenseQuery } from '@tanstack/react-query';
import { MainMenu } from '@/components/PlayerShell';
import { playerWorldOptions } from '@/lib/player-queries';
import { playerHead } from '@/lib/player-head';

export const Route = createFileRoute("/_authenticated/")({
  head: () => playerHead('Menu principal', 'Acesse Jogadores, Bestiário, Ranking Mundial, Missões, Party e Tower no Player System.'),
  loader: async ({ context }) => {
    const [{ data }] = await Promise.all([
      supabase.from("profiles").select("username").eq("id", context.user.id).maybeSingle(),
      context.queryClient.ensureQueryData(playerWorldOptions).catch(() => null),
    ]);
    if (!data?.username) throw redirect({ to: "/username" });
    await context.queryClient.ensureQueryData(playerWorldOptions);
    return { username: data.username };
  },
  pendingMs: 150,
  pendingComponent: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-term-bg font-mono text-sm text-term-dim">
      [BOOT] Loading world data<span className="cursor">_</span>
    </div>
  ),
  component: Home,
});

const SEEN_KEY = "player.boot.seen";
const MODE_KEY = "player.boot.mode";

function Home() {
  const { username } = Route.useLoaderData();
  const {data:world}=useSuspenseQuery(playerWorldOptions);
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

  if (boot === "pending") return <div className="fixed inset-0 bg-term-bg" />;

  return (
    <>
      {boot && <BootSequence mode={boot.mode} canSkip={boot.canSkip} onDone={finish} />}
      <MainMenu username={username} counts={world.records.filter(r=>r.visibility==='public').reduce<Record<string,number>>((a,r)=>({...a,[r.kind]:(a[r.kind]??0)+1}),{})} bootControls={<label className="text-xs text-muted-foreground">Abertura: <select aria-label="Modo da abertura" value={prefMode} onChange={e=>changeMode(e.target.value as BootMode)} className="bg-transparent text-primary"><option value="full">completa</option><option value="short">reduzida</option></select></label>}/>
    </>
  );
}

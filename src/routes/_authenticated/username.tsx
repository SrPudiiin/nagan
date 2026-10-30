import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/username")({
  head: () => ({
    meta: [
      { title: "Registro de Jogador — Player" },
      { name: "description", content: "Escolha seu nome de Jogador no Player System." },
      { property: "og:title", content: "Registro de Jogador — Player" },
      { property: "og:description", content: "Escolha seu nome de Jogador no Player System." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: UsernamePage,
});

function UsernamePage() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) {
      return void toast.error("Use 3 a 20 caracteres: letras, números ou _");
    }
    setBusy(true);
    const { data: free } = await supabase.rpc("username_available", { _name: name });
    if (!free) {
      setBusy(false);
      return void toast.error("Esse nome já pertence a outro Jogador.");
    }
    const { error } = await supabase.from("profiles").upsert({ id: user.id, username: name });
    setBusy(false);
    if (error) return void toast.error("Não foi possível registrar: " + error.message);
    navigate({ to: "/", replace: true });
  }

  return (
    <main className="sys-bg flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="holo fade-in w-full max-w-md rounded-sm p-8 text-center">
        <p className="mb-2 font-display text-xs uppercase tracking-[0.4em] text-sys-glow">Novo Jogador detectado</p>
        <h1 className="glow-text mb-6 font-display text-3xl font-light text-foreground">Registre seu nome de Jogador</h1>
        <input
          autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="nome_do_jogador"
          className="w-full border border-sys-glow/60 bg-sys-deep/40 px-3 py-2 text-center font-display text-xl text-foreground outline-none placeholder:text-muted-foreground focus:shadow-[0_0_12px] focus:shadow-sys-glow"
        />
        <button disabled={busy} className="mt-6 w-full border border-sys-glow py-2 font-display uppercase tracking-widest text-foreground hover:bg-sys-glow/15 disabled:opacity-50">
          {busy ? "Registrando..." : "Confirmar"}
        </button>
      </form>
    </main>
  );
}

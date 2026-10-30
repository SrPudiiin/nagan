import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Acesso ao Sistema — Player" },
      { name: "description", content: "Conecte-se ao Player System e entre no universo do RPG Player." },
      { property: "og:title", content: "Acesso ao Sistema — Player" },
      { property: "og:description", content: "Conecte-se ao Player System e entre no universo do RPG Player." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) navigate({ to: "/", replace: true });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) navigate({ to: "/", replace: true });
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  async function signInGoogle() {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (result.redirected) return; // browser goes to Google
      if (result.error) {
        toast.error("Falha no acesso com Google.");
        return;
      }
      navigate({ to: "/", replace: true });
    } catch {
      toast.error("Falha no acesso com Google.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return void toast.error("Acesso negado: " + error.message);
      navigate({ to: "/", replace: true });
    } else {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      setBusy(false);
      if (error) return void toast.error("Falha no registro: " + error.message);
      setSent(true);
      return;
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-term-bg p-4 font-mono">
      <div className="w-full max-w-md border border-term-dim/40 bg-term-bg">
        <div className="border-b border-term-dim/30 bg-term-text/10 px-3 py-1 text-[11px] text-term-dim">
          C:\SYSTEM\auth.exe
        </div>
        <div className="p-6">
          <h1 className="mb-1 text-lg text-term-text">PLAYER SYSTEM // AUTH</h1>
          <p className="mb-6 text-xs text-term-dim">
            {mode === "in" ? "Identify yourself to continue." : "Register a new player link."}
          </p>
          {sent ? (
            <p className="text-sm text-term-ok">
              [OK] Link de confirmação enviado para {email}. Confirme o e-mail e depois entre.
            </p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <label className="block text-xs text-term-dim">
                E-MAIL
                <input
                  type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full border border-term-dim/40 bg-transparent px-2 py-2 text-sm text-term-text outline-none focus:border-term-ok"
                />
              </label>
              <label className="block text-xs text-term-dim">
                SENHA
                <input
                  type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full border border-term-dim/40 bg-transparent px-2 py-2 text-sm text-term-text outline-none focus:border-term-ok"
                />
              </label>
              <button
                disabled={busy}
                className="w-full border border-term-ok/60 py-2 text-sm text-term-ok hover:bg-term-ok/10 disabled:opacity-50"
              >
                {busy ? "processando..." : mode === "in" ? "> ENTRAR" : "> CRIAR CONTA"}
              </button>
            </form>
          )}
          <div className="mt-5 flex items-center gap-2 text-[10px] text-term-dim">
            <span className="h-px flex-1 bg-term-dim/30" />
            OU
            <span className="h-px flex-1 bg-term-dim/30" />
          </div>
          <button
            onClick={signInGoogle}
            disabled={busy}
            className="mt-4 w-full border border-term-dim/40 py-2 text-sm text-term-text hover:border-term-ok hover:text-term-ok disabled:opacity-50"
          >
            {busy ? "conectando..." : "> ENTRAR COM GOOGLE"}
          </button>
          <button
            onClick={() => { setMode(mode === "in" ? "up" : "in"); setSent(false); }}
            className="mt-4 text-xs text-term-dim underline hover:text-term-text"
          >
            {mode === "in" ? "Não tem conta? Criar conta" : "Já tem conta? Entrar"}
          </button>
        </div>
      </div>
    </main>
  );
}

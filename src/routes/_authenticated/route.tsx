import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // Local session read (no network round-trip); every server call re-validates the token.
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) throw redirect({ to: "/login" });
    return { user };
  },
  pendingMs: 150,
  pendingComponent: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-term-bg font-mono text-sm text-term-dim">
      [BOOT] Connecting to Player System<span className="cursor">_</span>
    </div>
  ),
  component: () => <Outlet />,
});

<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- Signed-in pages live under `src/routes/_authenticated/` (client-only gate redirecting to `/login`); `/` is the gated home, so never add `src/routes/index.tsx`. Why: the session lives in browser storage.
- The opening sequence text and process order live in `src/lib/boot-script.ts`, with tests; the UI only plays it. Why: keeps the narrative script editable and testable.
- RPG entities share a typed `player_records` registry, with Party membership stored as character references. Why: keeps visibility, ranking and future categories consistent without duplicate sheets.
- Temporary admin privileges live in a backend-only-writable `user_roles` record with an expiry; all private reads and writes enforce RLS. Why: password unlocking must never rely on browser permissions.
- Authenticated server functions provide RPG queries and changes; use the existing bearer middleware and query cache. Why: preserves the established login and protects every callable endpoint.
- Nagan creation catalogs preserve chapter-referenced source text, with pure tested formulas separate from the wizard. Why: prevents invented abilities and inconsistent derived resources.
- Nagan sheets and history are committed atomically via service-only RPCs after authenticated owner/admin verification; draft sheets have no registry row until finalization. Why: prevents partial publications, forged ownership and unvalidated direct writes.
- Nagan uses the generated database types and existing authenticated client; only atomic commits use the privileged client after owner/admin verification. Why: preserves RLS reads and keeps schema contracts consistent.
- Progression balances and purchases are authoritative in `player_progression`; pure cost planning feeds a service-only optimistic, row-locked atomic RPC. Why: prevents forged sheet edits, duplicate spending and resource healing.
- Ranking participants and audit events are separate from character registry; a globally serialized RPC recomputes stable PR positions and indirect notifications. Why: PR must never depend on combat resources or manual positions.
- AI ranking calls remain inside authenticated admin server functions with strict structured validation; feat evaluations require explicit review, while an administrator's NPC generation action atomically publishes its validated list with an idempotent event ID. Why: prevents unapproved score changes and duplicate NPC publications.
- Ranking comparison filters use RLS-visible sheet class grades and registry Party references through the existing ranking query, with pure tested filtering that preserves global positions. Why: avoids duplicated character data and private membership exposure.

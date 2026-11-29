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
- The pending additive Nagan schema is staged in `db/nagan-sheets.sql`; apply it through the migration tool, then replace the local database type extension with generated types. Why: the hosted database was unavailable when this feature was prepared.

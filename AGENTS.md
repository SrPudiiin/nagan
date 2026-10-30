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

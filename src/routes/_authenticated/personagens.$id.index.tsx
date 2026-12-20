import { createFileRoute } from "@tanstack/react-router";
import { progressionOptions } from "@/components/nagan/ProgressionPanel";
import { rankingOptions } from "@/lib/ranking-queries";
import { CharacterSheet } from "@/components/nagan/CharacterSheet";
import { naganSheetOptions } from "@/lib/nagan/queries";
import { combatOptions } from "@/lib/nagan/combat-queries";
import { playerHead } from "@/lib/player-head";
import { SheetError, SheetMissing, SheetPending } from "@/components/nagan/RouteStates";

export const Route = createFileRoute("/_authenticated/personagens/$id/")({
  head: () =>
    playerHead(
      "Ficha de personagem",
      "Consulte a identidade, recursos e capacidades de um personagem de Player — Planeta de Nagan.",
    ),
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(naganSheetOptions(params.id)),
      context.queryClient.ensureQueryData(progressionOptions(params.id)),
      context.queryClient.ensureQueryData(combatOptions(params.id)),
      context.queryClient.ensureQueryData(rankingOptions),
    ]);
  },
  component: Detail,
  errorComponent: SheetError,
  notFoundComponent: SheetMissing,
  pendingComponent: SheetPending,
});

function Detail() {
  const { id } = Route.useParams();
  return <CharacterSheet id={id} />;
}

import { createFileRoute } from '@tanstack/react-router';
import { RankingWorldPage } from '@/components/RankingWorld';
import { rankingOptions } from '@/lib/ranking-queries';
import { playerHead } from '@/lib/player-head';

export const Route = createFileRoute('/_authenticated/ranking')({
  head: () => playerHead('Ranking mundial', 'Consulte os arquivos de ranking mundial no universo do RPG Player.'),
  loader: ({context}) => context.queryClient.ensureQueryData(rankingOptions),
  pendingComponent: () => <div className="min-h-screen bg-background p-10 font-mono text-primary">Conectando ao sistema...</div>,
  component: RankingWorldPage,
});

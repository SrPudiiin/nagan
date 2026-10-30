import { createFileRoute } from '@tanstack/react-router';
import { PlayerSection } from '@/components/PlayerSection';
import { playerWorldOptions } from '@/lib/player-queries';
import { playerHead } from '@/lib/player-head';

export const Route = createFileRoute('/_authenticated/bestiario')({
  head: () => playerHead('Bestiário', 'Consulte os arquivos de bestiário no universo do RPG Player.'),
  loader: ({context}) => context.queryClient.ensureQueryData(playerWorldOptions),
  pendingComponent: () => <div className="min-h-screen bg-background p-10 font-mono text-primary">Conectando ao sistema...</div>,
  component: () => <PlayerSection path="/bestiario" kind="creature" />,
});

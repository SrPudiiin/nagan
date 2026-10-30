import { createFileRoute } from '@tanstack/react-router';
import { PlayerSection } from '@/components/PlayerSection';
import { playerWorldOptions } from '@/lib/player-queries';
import { playerHead } from '@/lib/player-head';

export const Route = createFileRoute('/_authenticated/adm')({
  head: () => playerHead('Administração', 'Consulte os arquivos de administração no universo do RPG Player.'),
  loader: ({context}) => context.queryClient.ensureQueryData(playerWorldOptions),
  pendingComponent: () => <div className="min-h-screen bg-background p-10 font-mono text-primary">Conectando ao sistema...</div>,
  component: () => <PlayerSection path="/adm" kind="admin" />,
});

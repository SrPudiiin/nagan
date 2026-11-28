import { createFileRoute } from '@tanstack/react-router';
import { CharacterList } from '@/components/nagan/CharacterList';
import { naganListOptions } from '@/lib/nagan/queries';
import { playerHead } from '@/lib/player-head';
import { SheetError,SheetMissing,SheetPending } from '@/components/nagan/RouteStates';
export const Route=createFileRoute('/_authenticated/personagens/')({head:()=>playerHead('Meus personagens','Crie e gerencie suas fichas pessoais de Player — Planeta de Nagan.'),loader:({context})=>context.queryClient.ensureQueryData(naganListOptions),component:CharacterList,errorComponent:SheetError,notFoundComponent:SheetMissing,pendingComponent:SheetPending});

import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { CharacterWizard } from '@/components/nagan/CharacterWizard';
import { naganListOptions } from '@/lib/nagan/queries';
import { playerHead } from '@/lib/player-head';
import { SheetError,SheetMissing,SheetPending } from '@/components/nagan/RouteStates';
export const Route=createFileRoute('/_authenticated/personagens/novo')({head:()=>playerHead('Criar personagem','Escolha raça, herança, atributos e equipamentos no assistente de Player — Planeta de Nagan.'),loader:({context})=>context.queryClient.ensureQueryData(naganListOptions),component:NewCharacter,errorComponent:SheetError,notFoundComponent:SheetMissing,pendingComponent:SheetPending});
function NewCharacter(){const {data}=useSuspenseQuery(naganListOptions);return <CharacterWizard username={data.username} unavailable={data.unavailable}/>;}

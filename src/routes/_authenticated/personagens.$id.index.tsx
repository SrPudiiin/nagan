import { createFileRoute } from '@tanstack/react-router';
import { CharacterSheet } from '@/components/nagan/CharacterSheet';
import { naganSheetOptions } from '@/lib/nagan/queries';
import { playerHead } from '@/lib/player-head';
import { SheetError,SheetMissing,SheetPending } from '@/components/nagan/RouteStates';
export const Route=createFileRoute('/_authenticated/personagens/$id/')({head:()=>playerHead('Ficha de personagem','Consulte a identidade, recursos e capacidades de um personagem de Player — Planeta de Nagan.'),loader:({context,params})=>context.queryClient.ensureQueryData(naganSheetOptions(params.id)),component:Detail,errorComponent:SheetError,notFoundComponent:SheetMissing,pendingComponent:SheetPending});
function Detail(){const {id}=Route.useParams();return <CharacterSheet id={id}/>;}

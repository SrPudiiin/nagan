import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { CharacterWizard } from '@/components/nagan/CharacterWizard';
import { naganSheetOptions } from '@/lib/nagan/queries';
import { playerHead } from '@/lib/player-head';
import { SheetError,SheetMissing,SheetPending } from '@/components/nagan/RouteStates';
export const Route=createFileRoute('/_authenticated/personagens/$id/editar')({head:()=>playerHead('Editar personagem','Continue a criação ou atualize sua ficha de Player — Planeta de Nagan.'),loader:({context,params})=>context.queryClient.ensureQueryData(naganSheetOptions(params.id)),component:EditCharacter,errorComponent:SheetError,notFoundComponent:SheetMissing,pendingComponent:SheetPending});
function EditCharacter(){const {id}=Route.useParams();const {data}=useSuspenseQuery(naganSheetOptions(id));if(!data.canEdit)return <p className="p-8 text-destructive">Você não pode editar esta ficha.</p>;return <CharacterWizard key={id} username={data.username} entry={data.row}/>;}

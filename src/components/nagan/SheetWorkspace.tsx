import { createContext,useContext,useState,type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useSuspenseQuery,useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { combatOptions } from '@/lib/nagan/combat-queries';
import { performSheetAction } from '@/lib/nagan/combat.functions';
import { actionSchema,type SheetAction } from '@/lib/nagan/combat-model';
import type { Sheet } from '@/lib/nagan/rules';
import { Button } from '@/components/ui/button';
import { extractRollCard } from '@/lib/nagan/roll-card';
import { showRollCard } from './RollToast';
type CombatData=Awaited<ReturnType<typeof import('@/lib/nagan/combat.functions').getSheetCombat>>;
export type ActionInput=Pick<SheetAction,'kind'>&Partial<SheetAction>;
type Workspace={id:string;sheet:Sheet;combat:CombatData;busy:boolean;editable:boolean;act:(input:ActionInput)=>Promise<boolean>;refresh:()=>Promise<void>};
const Context=createContext<Workspace|null>(null);
export function useSheetWorkspace(){const value=useContext(Context);if(!value)throw new Error('Ficha indisponível.');return value;}
export function SheetWorkspace({id,sheet,canEdit,draft,children}:{id:string;sheet:Sheet;canEdit:boolean;draft:boolean;children:ReactNode}){
 const {data:combat}=useSuspenseQuery(combatOptions(id));const change=useServerFn(performSheetAction),qc=useQueryClient();const [busy,setBusy]=useState(false);
 async function act(input:ActionInput){if(busy)return false;setBusy(true);try{const result=await change({data:actionSchema.parse({...input,sheetId:id,version:combat.version,requestId:crypto.randomUUID()})});await refresh();const card=extractRollCard(result.label,result.details,sheet.identity.name||undefined);if(card)showRollCard(card);else toast.success(result.label);return true;}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível salvar a ação.');return false;}finally{setBusy(false);}}
 async function refresh(){await Promise.all([qc.invalidateQueries({queryKey:['nagan-sheet',id]}),qc.invalidateQueries({queryKey:['sheet-combat',id]}),qc.invalidateQueries({queryKey:['nagan-sheets']}),qc.invalidateQueries({queryKey:['player-world']}),qc.invalidateQueries({queryKey:['progression',id]})]);}
 return <Context.Provider value={{id,sheet,combat,busy,editable:canEdit&&!draft,act,refresh}}>{!combat.state.initialized&&canEdit&&!draft&&<div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-y border-border py-4"><span className="text-sm text-term-warn">Inventário inicial ainda não integrado</span><Button variant="outline" disabled={busy} onClick={()=>void act({kind:'initialize'})}>Integrar itens da criação</Button></div>}{children}</Context.Provider>;
}

import { queryOptions } from '@tanstack/react-query';
import { getSheetCombat } from './combat.functions';
export const combatOptions=(id:string)=>queryOptions({queryKey:['sheet-combat',id],queryFn:()=>getSheetCombat({data:{id}}),staleTime:0});

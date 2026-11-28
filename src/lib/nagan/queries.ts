import { queryOptions } from '@tanstack/react-query';
import { listNaganSheets,getNaganSheet } from './sheets.functions';
export const naganListOptions=queryOptions({queryKey:['nagan-sheets'],queryFn:()=>listNaganSheets(),staleTime:0});
export const naganSheetOptions=(id:string)=>queryOptions({queryKey:['nagan-sheet',id],queryFn:()=>getNaganSheet({data:{id}}),staleTime:0});
export type NaganEntry=Awaited<ReturnType<typeof listNaganSheets>>['sheets'][number];

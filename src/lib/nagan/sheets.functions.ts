import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { NaganDatabase } from './database';
import { getRace,emptySheet,normalizeResources,resourceTotals,sheetSchema,validateSheet,type Sheet } from './rules';
const unavailable='Não foi possível acessar as fichas. O salvamento ainda não está disponível; tente novamente mais tarde.';
const idSchema=z.object({id:z.string().uuid()});
const statusSchema=z.enum(['draft','active','archived']);
export const listNaganSheets=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const client=context.supabase as unknown as SupabaseClient<NaganDatabase>;
 const [rows,profile,role]=await Promise.all([client.from('player_character_sheets').select('*').eq('owner_id',context.userId).order('updated_at',{ascending:false}),context.supabase.from('profiles').select('username').eq('id',context.userId).maybeSingle(),context.supabase.rpc('has_player_admin')]);
 return {sheets:(rows.data??[]).map(row=>({...row,sheet:sheetSchema.parse(row.sheet)})),userId:context.userId,username:profile.data?.username??'Jogador',admin:Boolean(role.data),unavailable:Boolean(rows.error),error:rows.error?unavailable:null};
});
export const getNaganSheet=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(idSchema).handler(async({data,context})=>{
 const client=context.supabase as unknown as SupabaseClient<NaganDatabase>;
 const result=await client.from('player_character_sheets').select('*').eq('id',data.id).maybeSingle();
 if(result.error)throw new Error(unavailable);
 if(!result.data)throw new Error('Ficha não encontrada ou sem permissão de acesso.');
 const [history,profile,role]=await Promise.all([client.from('player_character_sheet_history').select('version,status,created_at').eq('sheet_id',data.id).order('version',{ascending:false}).limit(30),context.supabase.from('profiles').select('username').eq('id',context.userId).maybeSingle(),context.supabase.rpc('has_player_admin')]);
 return {row:{...result.data,sheet:sheetSchema.parse(result.data.sheet)},history:history.data??[],username:profile.data?.username??'Jogador',canEdit:result.data.owner_id===context.userId||Boolean(role.data)};
});
export const saveNaganSheet=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid().nullable(),version:z.number().int().nonnegative(),sheet:sheetSchema,status:statusSchema})).handler(async({data,context})=>{
 const client=context.supabase as unknown as SupabaseClient<NaganDatabase>;
 let previous:Sheet|null=null; let previousStatus='draft';
 if(data.id){
  const {data:row,error}=await client.from('player_character_sheets').select('*').eq('id',data.id).maybeSingle();
  if(error)throw new Error(unavailable);
  const {data:admin}=await context.supabase.rpc('has_player_admin');
  if(!row||(row.owner_id!==context.userId&&!admin))throw new Error('Você só pode alterar seus próprios personagens.');
  if(row.version!==data.version)throw new Error('Esta ficha foi alterada em outra janela. Reabra a ficha antes de salvar.');
  previous=sheetSchema.parse(row.sheet);previousStatus=row.status;
 }
 if(data.status!=='draft'){
  const errors=validateSheet(data.sheet);if(errors.length)throw new Error(errors.join(' '));
 }
 // Existing current resources are authoritative: increases never heal automatically.
 const sheet=normalizeResources({...data.sheet,resources:previous?.resources??null},previousStatus==='draft');
 const totals=resourceTotals(sheet);
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const adminClient=supabaseAdmin as unknown as SupabaseClient<NaganDatabase>;
 const result=await adminClient.rpc('commit_nagan_sheet',{_actor:context.userId,_id:data.id,_expected_version:data.version,_sheet:sheet,_status:data.status,_resources:{...totals,raceName:getRace(sheet)?.name??'',pvCurrent:sheet.resources?.pv??totals.pv,pkCurrent:sheet.resources?.pk??totals.pk}});
 if(result.error)throw new Error(unavailable);
 return {id:result.data,version:data.version+1,sheet};
});
export const deleteNaganSheet=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(idSchema).handler(async({data,context})=>{
 const client=context.supabase as unknown as SupabaseClient<NaganDatabase>;
 const {data:row}=await client.from('player_character_sheets').select('owner_id').eq('id',data.id).maybeSingle();
 const {data:admin}=await context.supabase.rpc('has_player_admin');
 if(!row||(row.owner_id!==context.userId&&!admin))throw new Error('Você só pode excluir seus próprios personagens.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const result=await (supabaseAdmin as unknown as SupabaseClient<NaganDatabase>).rpc('delete_nagan_sheet',{_actor:context.userId,_id:data.id});
 if(result.error)throw new Error(unavailable);
 return {ok:true};
});
export const duplicateNaganSheet=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(idSchema).handler(async({data,context})=>{
 const client=context.supabase as unknown as SupabaseClient<NaganDatabase>;
 const {data:row}=await client.from('player_character_sheets').select('*').eq('id',data.id).maybeSingle();
 const {data:admin}=await context.supabase.rpc('has_player_admin');
 if(!row||(row.owner_id!==context.userId&&!admin))throw new Error('Você só pode duplicar seus próprios personagens.');
 const old=sheetSchema.parse(row.sheet);
 const copy={...old,identity:{...old.identity,name:old.identity.name.slice(0,110)+' (cópia)'},resources:null,step:0};
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const result=await (supabaseAdmin as unknown as SupabaseClient<NaganDatabase>).rpc('commit_nagan_sheet',{_actor:context.userId,_id:null,_expected_version:0,_sheet:copy,_status:'draft',_resources:{}});
 if(result.error)throw new Error(unavailable);
 return {id:result.data};
});

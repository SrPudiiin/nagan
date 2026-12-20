import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { getRace,emptySheet,normalizeResources,resourceTotals,sheetSchema,validateSheet,money,type Sheet } from './rules';
import { progressionSchema } from './progression-model';
const unavailable='Não foi possível acessar as fichas. O salvamento ainda não está disponível; tente novamente mais tarde.';
const idSchema=z.object({id:z.string().uuid()});
const statusSchema=z.enum(['draft','active','archived']);
export const listNaganSheets=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const client=context.supabase;
 const [rows,profile,role]=await Promise.all([client.from('player_character_sheets').select('*').eq('owner_id',context.userId).order('updated_at',{ascending:false}),context.supabase.from('profiles').select('username').eq('id',context.userId).maybeSingle(),context.supabase.rpc('has_player_admin')]);
 return {sheets:(rows.data??[]).map(row=>({...row,sheet:sheetSchema.parse(row.sheet)})),userId:context.userId,username:profile.data?.username??'Jogador',admin:Boolean(role.data),unavailable:Boolean(rows.error),error:rows.error?unavailable:null};
});
export const getNaganSheet=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(idSchema).handler(async({data,context})=>{
 const client=context.supabase;
 const result=await client.from('player_character_sheets').select('*').eq('id',data.id).maybeSingle();
 if(result.error)throw new Error(unavailable);
 if(!result.data)throw new Error('Ficha não encontrada ou sem permissão de acesso.');
 const [history,profile,role]=await Promise.all([client.from('player_character_sheet_history').select('version,status,created_at,actor_id').eq('sheet_id',data.id).order('version',{ascending:false}).limit(30),context.supabase.from('profiles').select('username').eq('id',context.userId).maybeSingle(),context.supabase.rpc('has_player_admin')]);
 const progression=await client.from('player_progression').select('state').eq('sheet_id',data.id).single();
 if(progression.error)throw new Error(unavailable);
 const isAdmin=Boolean(role.data);const isOwner=result.data.owner_id===context.userId;
 let ownerUsername='';
 if(isAdmin&&!isOwner){try{const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const owner=await supabaseAdmin.from('profiles').select('username').eq('id',result.data.owner_id).maybeSingle();ownerUsername=owner.data?.username??'';}catch{ownerUsername='';}}
 return {row:{...result.data,sheet:{...sheetSchema.parse(result.data.sheet),progression:progressionSchema.parse(progression.data.state)}},history:history.data??[],username:profile.data?.username??'Jogador',canEdit:isOwner||isAdmin,isAdmin,isOwner,ownerUsername};
});
export const saveNaganSheet=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid().nullable(),version:z.number().int().nonnegative(),sheet:sheetSchema,status:statusSchema})).handler(async({data,context})=>{
 const client=context.supabase;
 let previous:Sheet|null=null; let previousStatus='draft';
 if(data.id){
  const {data:row,error}=await client.from('player_character_sheets').select('*').eq('id',data.id).maybeSingle();
  if(error)throw new Error(unavailable);
  const {data:admin}=await context.supabase.rpc('has_player_admin');
  if(!row||(row.owner_id!==context.userId&&!admin))throw new Error('Você só pode alterar seus próprios personagens.');
  if(row.version!==data.version)throw new Error('Esta ficha foi alterada em outra janela. Reabra a ficha antes de salvar.');
  previous=sheetSchema.parse(row.sheet);previousStatus=row.status;
  const p=await client.from('player_progression').select('state').eq('sheet_id',data.id).single();if(p.error)throw new Error(unavailable);previous.progression=progressionSchema.parse(p.data.state);
  if(previousStatus!=='draft'&&!admin){for(const key of ['race','heritage','racialChoices','points','mutation','skills','proficiencies','ego'] as const){if(JSON.stringify(previous[key])!==JSON.stringify(data.sheet[key]))throw new Error('Use a seção Progressão para alterar capacidades após a criação.');}if(previous.progression.classGrade>0&&(previous.intendedClass!==data.sheet.intendedClass||previous.specialization!==data.sheet.specialization))throw new Error('Mudança de classe exige aprovação do mestre.');}
 }
 if(data.status!=='draft'){
  const errors=validateSheet(data.sheet);if(errors.length)throw new Error(errors.join(' '));
 }
 // Existing current resources are authoritative: increases never heal automatically.
 // adminAttributes só muda pela função de ADM; aqui o valor anterior prevalece.
 // initialCashNr é recalculado pelo servidor na finalização (carteira 0011).
 const initialCashNr=data.status!=='draft'&&previousStatus==='draft'?money(data.sheet).cashNr:previous?.initialCashNr;
 const sheet=normalizeResources({...data.sheet,adminAttributes:previous?.adminAttributes,initialCashNr,equipmentEffects:previous?.equipmentEffects??[],progression:previous?.progression??progressionSchema.parse({}),resources:previous?.resources??null},previousStatus==='draft');
 const totals=resourceTotals(sheet);
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const adminClient=supabaseAdmin;
 const result=await adminClient.rpc('commit_nagan_sheet',{_actor:context.userId,...(data.id?{_id:data.id}:{}),_expected_version:data.version,_sheet:sheet,_status:data.status,_resources:{...totals,raceName:getRace(sheet)?.name??'',pvCurrent:sheet.resources?.pv??totals.pv,pkCurrent:sheet.resources?.pk??totals.pk}});
 if(result.error)throw new Error(unavailable);
 return {id:result.data,version:data.version+1,sheet};
});
export const deleteNaganSheet=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(idSchema).handler(async({data,context})=>{
 const client=context.supabase;
 const {data:row}=await client.from('player_character_sheets').select('owner_id').eq('id',data.id).maybeSingle();
 const {data:admin}=await context.supabase.rpc('has_player_admin');
 if(!row||(row.owner_id!==context.userId&&!admin))throw new Error('Você só pode excluir seus próprios personagens.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const result=await (supabaseAdmin).rpc('delete_nagan_sheet',{_actor:context.userId,_id:data.id});
 if(result.error)throw new Error(unavailable);
 return {ok:true};
});
export const duplicateNaganSheet=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(idSchema).handler(async({data,context})=>{
 const client=context.supabase;
 const {data:row}=await client.from('player_character_sheets').select('*').eq('id',data.id).maybeSingle();
 const {data:admin}=await context.supabase.rpc('has_player_admin');
 if(!row||(row.owner_id!==context.userId&&!admin))throw new Error('Você só pode duplicar seus próprios personagens.');
 const old=sheetSchema.parse(row.sheet);
  const copy={...old,adminAttributes:undefined,initialCashNr:undefined,equipmentEffects:[],progression:progressionSchema.parse({}),identity:{...old.identity,name:old.identity.name.slice(0,110)+' (cópia)'},resources:null,step:0};
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const result=await (supabaseAdmin).rpc('commit_nagan_sheet',{_actor:context.userId,_expected_version:0,_sheet:copy,_status:'draft',_resources:{}});
 if(result.error)throw new Error(unavailable);
 return {id:result.data};
});

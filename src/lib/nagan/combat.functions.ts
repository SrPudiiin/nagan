import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { actionSchema,combatStateSchema,itemSchema } from './combat-model';
import { sheetSchema,resourceTotals,getRace } from './rules';
import { progressionSchema } from './progression-model';
import { applySheetAction,applyItemFlags } from './combat';
import { coinCountsSchema,type CoinCounts } from './money';
import type { Json } from '@/integrations/supabase/types';
export const getSheetCombat=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({data,context})=>{
 const [s,i,h,a]=await Promise.all([context.supabase.from('player_character_sheets').select('owner_id,version,combat_state').eq('id',data.id).single(),context.supabase.from('player_item_instances').select('*').eq('sheet_id',data.id).order('id').limit(1000),context.supabase.from('player_sheet_actions').select('*').eq('sheet_id',data.id).order('created_at',{ascending:false}).limit(100),context.supabase.rpc('has_player_admin')]);
 if(s.error||i.error||h.error)throw new Error('Não foi possível consultar inventário e combate.');const parsedState=combatStateSchema.parse(s.data.combat_state);const admin=Boolean(a.data);
 // Frente C (Fase 5): entidades Aura/Ego, destinos de transferência e modelos
 // do Mestre. Degradação graciosa antes da migração 0009: a ficha continua
 // abrindo e a seção sinaliza a migração pendente em vez de quebrar.
 const {entityFromRow}=await import('./entities.functions');
 const entitiesQuery=admin
  ?context.supabase.from('player_special_entities').select('*').or(`bearer_sheet_id.eq.${data.id},bearer_sheet_id.is.null`).order('name')
  :context.supabase.from('player_special_entities').select('*').eq('bearer_sheet_id',data.id).order('name');
 const [entitiesResult,targetsResult,customResult]=await Promise.all([
  entitiesQuery,
  context.supabase.from('player_character_sheets').select('id,owner_id,status,sheet').eq('status','active').neq('id',data.id).limit(200),
  admin?context.supabase.from('player_item_catalog').select('id,name,category,model').eq('custom',true).order('name').limit(200):Promise.resolve({data:[],error:null}),
 ]);
 const walletResult=await context.supabase.from('player_wallet').select('*').eq('sheet_id',data.id).maybeSingle();
 const wallet=walletResult.error||!walletResult.data?null:{coins:coinCountsSchema.parse({nr:walletResult.data.nr,li:walletResult.data.li,sl:walletResult.data.sl,lu:walletResult.data.lu}),initialState:walletResult.data.initial_state,initialNr:walletResult.data.initial_nr,receivedNr:walletResult.data.received_nr,spentNr:walletResult.data.spent_nr};
 const entities=entitiesResult.error?[]:(entitiesResult.data??[]).map(row=>entityFromRow(row as Record<string,unknown>));
 const transferTargets=targetsResult.error?[]:(targetsResult.data??[]).map(row=>{let name='Personagem';try{name=sheetSchema.parse(row.sheet).identity.name||name;}catch{/* ficha legada fora do schema: destino continua listável pelo id */}return {id:row.id,name,mine:row.owner_id===context.userId};});
 const customModels=customResult.error?[]:(customResult.data??[]).map(row=>({id:row.id,name:row.name,category:row.category}));
 return {state:parsedState,items:applyItemFlags(i.data.map(row=>itemSchema.parse(row)),parsedState),history:h.data,admin,canEdit:s.data.owner_id===context.userId||admin,version:s.data.version,entities,entitiesUnavailable:Boolean(entitiesResult.error),transferTargets,customModels,wallet,walletUnavailable:Boolean(walletResult.error)};
});
export const performSheetAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(actionSchema).handler(async({data,context})=>{
 const [s,i,p,a]=await Promise.all([context.supabase.from('player_character_sheets').select('*').eq('id',data.sheetId).single(),context.supabase.from('player_item_instances').select('*').eq('sheet_id',data.sheetId).order('id').limit(1000),context.supabase.from('player_progression').select('state').eq('sheet_id',data.sheetId).single(),context.supabase.rpc('has_player_admin')]);
 if(!s.data||s.error||i.error||p.error||(s.data.owner_id!==context.userId&&!a.data))throw new Error('Acesso negado à ficha.');
 const prior=await context.supabase.from('player_sheet_actions').select('details,label').eq('id',data.requestId).eq('sheet_id',data.sheetId).eq('actor_id',context.userId).maybeSingle();if(prior.data)return {label:prior.data.label,details:prior.data.details};
 if(s.data.status==='draft')throw new Error('Finalize a criação antes de usar a ficha.');if(s.data.version!==data.version)throw new Error('Ficha alterada. Atualize antes de confirmar.');if(i.data.length>=1000&&data.kind==='add')throw new Error('Limite de objetos por ficha atingido.');
 const sheet={...sheetSchema.parse(s.data.sheet),progression:progressionSchema.parse(p.data?.state)};
 const walletResult=await context.supabase.from('player_wallet').select('nr,li,sl,lu').eq('sheet_id',data.sheetId).maybeSingle();
 const wallet:CoinCounts|null=walletResult.error||!walletResult.data?null:coinCountsSchema.parse(walletResult.data);
 const result=applySheetAction(sheet,i.data.map(row=>itemSchema.parse(row)),combatStateSchema.parse(s.data.combat_state),data,Boolean(a.data),Date.now(),wallet);
 const t=resourceTotals(result.sheet);const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const base={_actor:context.userId,_sheet_id:data.sheetId,_version:data.version,_request_id:data.requestId,_kind:data.kind,_label:result.label,_details:JSON.parse(JSON.stringify(result.details)),_sheet:result.sheet,_combat:result.state,_items:result.items,_resources:{...t,raceName:getRace(result.sheet)?.name??'',pvCurrent:result.sheet.resources?.pv??t.pv,pkCurrent:result.sheet.resources?.pk??t.pk}};
 let commit=await supabaseAdmin.rpc('commit_player_sheet_action',{...base,_wallet:result.wallet,_money_delta_nr:result.moneyDeltaNr});
 if(commit.error&&result.moneyDeltaNr===0&&/commit_player_sheet_action|_wallet|schema cache/i.test(commit.error.message)){
  // Antes da migração 0011, ações sem dinheiro seguem pela assinatura antiga.
  commit=await supabaseAdmin.rpc('commit_player_sheet_action',base);
 }
 if(commit.error)throw new Error(result.moneyDeltaNr!==0?`Carteira não gravada: aplique a migração 0011. (${commit.error.message})`:commit.error.message);
 return {label:result.label,details:JSON.parse(JSON.stringify(result.details)) as Json};
});

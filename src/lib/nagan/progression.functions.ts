import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { sheetSchema,normalizeResources,resourceTotals,getRace } from './rules';
import { progressionSchema } from './progression-model';
import { investmentSchema,planInvestment } from './progression';
import { applyPointDelta,buildEvolutionDetails,buildPointMovementDetails } from './progression-history';
const changeSchema=z.object({sheetId:z.string().uuid(),requestId:z.string().uuid(),reason:z.string().trim().max(2000).optional().default(''),investment:investmentSchema.optional(),resource:z.enum(['PA','PT']).optional(),amount:z.number().int().min(-100000).max(100000).optional(),permission:z.boolean().optional(),approvalId:z.string().uuid().optional()});
export const getProgression=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({data,context})=>{
 const [p,h,r,a]=await Promise.all([context.supabase.from('player_progression').select('*').eq('sheet_id',data.id).single(),context.supabase.from('player_progression_history').select('*').eq('sheet_id',data.id).order('created_at',{ascending:false}).limit(100),context.supabase.from('player_progression_requests').select('*').eq('sheet_id',data.id).order('created_at',{ascending:false}),context.supabase.rpc('has_player_admin')]);
 if(p.error||h.error||r.error)throw new Error('Não foi possível consultar a progressão.');return {account:{...p.data,state:progressionSchema.parse(p.data.state)},history:h.data??[],requests:r.data??[],admin:Boolean(a.data)};
});
export const changeProgression=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(changeSchema).handler(async({data,context})=>{
 const [s,p,a]=await Promise.all([context.supabase.from('player_character_sheets').select('*').eq('id',data.sheetId).single(),context.supabase.from('player_progression').select('*').eq('sheet_id',data.sheetId).single(),context.supabase.rpc('has_player_admin')]);
 if(!s.data||!p.data||(s.data.owner_id!==context.userId&&!a.data))throw new Error('Acesso negado.');
 if(s.data.status==='draft')throw new Error('Finalize a criação antes de investir.');
 let state=progressionSchema.parse(p.data.state),pa=0,pt=0,kind='permission';let input=data.investment;
 if(data.approvalId){if(!a.data)throw new Error('Aprovação exclusiva do mestre.');const r=await context.supabase.from('player_progression_requests').select('*').eq('id',data.approvalId).eq('sheet_id',data.sheetId).eq('status','pending').single();if(!r.data)throw new Error('Solicitação indisponível.');const original=investmentSchema.parse(r.data.payload);input=original;
  // Contraproposta do mestre: com approvalId + investment, o admin pode
  // sobrescrever o payload antes de aprovar, mas só description/params
  // mudam — kind/name/target (e custo/complexidade) vêm do original, para
  // a cobrança de PT continuar sendo a da solicitação. Params ausentes na
  // contraproposta preservam os originais. PT só é cobrado aqui, na
  // aprovação, como antes.
  if(data.investment){if(data.investment.kind!==original.kind||data.investment.name!==original.name||data.investment.target!==original.target)throw new Error('A contraproposta deve manter tipo, nome e nível da solicitação; só descrição e parâmetros podem mudar.');input={...original,description:data.investment.description,params:data.investment.params??original.params};}}
 const sheet={...sheetSchema.parse(s.data.sheet),progression:state};
 let plan:ReturnType<typeof planInvestment>|null=null;
 if(input){plan=planInvestment(sheet,input);kind=input.kind;pa=-plan.pa;pt=-plan.pt;state=plan.state;}else if(data.permission!==undefined){if(!a.data)throw new Error('Permissão exclusiva do mestre.');}else{
  if(!data.resource||!data.amount)throw new Error('Informe pontos e quantidade diferente de zero.');if(!a.data&&!p.data.allow_manual)throw new Error('O mestre não habilitou pontos manuais.');if(!a.data&&!data.reason.trim())throw new Error('Informe o motivo da movimentação de pontos.');kind=data.amount>0?'credit':'remove';if(data.resource==='PA')pa=data.amount;else pt=data.amount;
 }
 const balanceBefore={pa:p.data.pa,pt:p.data.pt};applyPointDelta(balanceBefore,{pa,pt});const details=plan&&input?{evolution:buildEvolutionDetails({investment:input,plan,balanceBefore,previousEgoStage:sheet.progression?.egoStage??''})}:data.permission!==undefined?{evolution:buildPointMovementDetails({kind:'permission',permission:data.permission,balanceBefore})}:{evolution:buildPointMovementDetails({kind:kind==='credit'?'credit':'remove',resource:data.resource,amount:data.amount,balanceBefore})};
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 if(plan?.approval&&!data.approvalId){if(!input)throw new Error('Investimento ausente.');const r=await supabaseAdmin.from('player_progression_requests').insert({id:data.requestId,sheet_id:data.sheetId,owner_id:s.data.owner_id,payload:input}).select().single();if(r.error){if(r.error.code==='23505')return {pending:true};throw new Error('Não foi possível enviar a solicitação.');}return {pending:true};}
 const updated=normalizeResources({...sheet,progression:state},false),t=resourceTotals(updated);
 const result=await supabaseAdmin.rpc('commit_player_progression',{_actor:context.userId,_sheet_id:data.sheetId,_version:p.data.version,_sheet_version:s.data.version,_request_id:data.requestId,_kind:kind,_reason:data.reason,_pa_delta:pa,_pt_delta:pt,_state:state,_sheet:updated,_resources:{...t,raceName:getRace(updated)?.name??'',pvCurrent:updated.resources?.pv??t.pv,pkCurrent:updated.resources?.pk??t.pk},...(data.approvalId?{_approval_id:data.approvalId}:{}),...(data.permission!==undefined?{_manual:data.permission}:{}),_details:details});
 if(result.error)throw new Error(result.error.message);return {pending:false};
});
export const rejectProgression=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid(),note:z.string().trim().max(2000).optional().default('')})).handler(async({data,context})=>{
 const a=await context.supabase.rpc('has_player_admin');if(!a.data)throw new Error('Acesso negado.');const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const r=await supabaseAdmin.from('player_progression_requests').update({status:'rejected',reviewer_id:context.userId,review_note:data.note}).eq('id',data.id).eq('status','pending').select().single();if(r.error)throw new Error('Solicitação indisponível.');return {ok:true};
});
export const listProgressionApprovals=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{const a=await context.supabase.rpc('has_player_admin');if(!a.data)throw new Error('Acesso negado.');const r=await context.supabase.from('player_progression_requests').select('*,player_character_sheets(id,sheet,player_progression(*))').eq('status','pending').order('created_at');if(r.error)throw new Error('Não foi possível consultar solicitações.');return r.data;});

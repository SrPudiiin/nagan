import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useSuspenseQuery,useQueryClient,queryOptions } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { listProgressionApprovals,changeProgression,rejectProgression } from '@/lib/nagan/progression.functions';
import { investmentSchema,planInvestment,type Investment } from '@/lib/nagan/progression';
import { progressionSchema } from '@/lib/nagan/progression-model';
import { describeParams,powerAmbiguities,powerDeviations,type AbilityParams } from '@/lib/nagan/power-model';
import { sheetSchema } from '@/lib/nagan/rules';

type ApprovalRow=Awaited<ReturnType<typeof listProgressionApprovals>>[number];

function NumField({label,value,onChange,min=0}:{label:string;value:number;onChange:(value:number)=>void;min?:number}){
 return <label className="text-xs text-muted-foreground">{label}<Input type="number" min={min} value={value} onChange={e=>onChange(Number(e.target.value)||0)}/></label>;
}

function ApprovalCard({r,busy,canReject,onApprove,onReject}:{r:ApprovalRow;busy:boolean;canReject:boolean;onApprove:(investment:Investment)=>void;onReject:()=>void}){
 const input=investmentSchema.parse(r.payload);
 const s=r.player_character_sheets?sheetSchema.parse(r.player_character_sheets.sheet):null;
 const account=r.player_character_sheets?.player_progression;
 let plan:ReturnType<typeof planInvestment>|null=null,error='';
 if(s&&account){try{plan=planInvestment({...s,progression:progressionSchema.parse(account.state)},input);}catch(e){error=e instanceof Error?e.message:'Solicitação inválida.';}}
 // Contraproposta do mestre: descrição e parâmetros editáveis antes de
 // aprovar; tipo/nome/nível e custo de PT permanecem os da solicitação
 // (validado também no servidor).
 const [description,setDescription]=useState(input.description);
 const [params,setParams]=useState<AbilityParams|null>(input.params??null);
 const setParam=(patch:Partial<AbilityParams>)=>setParams(p=>p?{...p,...patch}:p);
 const deviations=params?powerDeviations(input.target,params):[];
 const ambiguities=powerAmbiguities.filter((_,i)=>input.kind==='karma'||i!==0);
 const power=s?.power;
 return <article className="mt-5 border-y border-border py-5">
  <h3 className="text-lg">{s?.identity.name} · {input.name} → {input.target}</h3>
  {power&&(power.name||power.concept||power.purpose||power.limits)&&<div className="mt-3 border border-border/60 bg-primary/5 p-3 text-sm">
   <p className="text-xs tracking-widest text-primary">PODER BASE{power.name?` · ${power.name}`:''}</p>
   {power.concept&&<p className="mt-1 text-muted-foreground"><span className="text-foreground">Conceito:</span> {power.concept}</p>}
   {power.purpose&&<p className="mt-1 text-muted-foreground"><span className="text-foreground">Finalidade:</span> {power.purpose}</p>}
   {power.limits&&<p className="mt-1 text-muted-foreground"><span className="text-foreground">Limitações:</span> {power.limits}</p>}
  </div>}
  {params?<div className="mt-3 text-sm">
   <p>{describeParams(params)}</p>
   {params.particularLaw&&<p className="mt-1 text-muted-foreground"><span className="text-foreground">Lei Particular:</span> {params.particularLaw}</p>}
   {params.limitations&&<p className="mt-1 text-muted-foreground"><span className="text-foreground">Limitações:</span> {params.limitations}</p>}
   {deviations.length?<div className="mt-2"><p className="text-xs tracking-widest text-primary">DESVIOS DA REFERÊNCIA (CAP. 7 — GUIA, NÃO TRAVA)</p><ul className="mt-1 list-disc pl-5 text-muted-foreground">{deviations.map(d=><li key={d}>{d}</li>)}</ul></div>
   :<p className="mt-2 text-muted-foreground">Sem desvios da referência do cap. 7 para o nível/categoria.</p>}
  </div>:<p className="mt-3 text-sm text-muted-foreground">Texto livre/manual — sem parâmetros estruturados; uso resolvido com o mestre.</p>}
  <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Ambiguidades do livro (referência)</summary><ul className="mt-1 list-disc pl-5">{ambiguities.map(a=><li key={a}>{a}</li>)}</ul></details>
  <label className="mt-4 block text-sm">Descrição (editável na contraproposta)
   <textarea className="mt-1 flex min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" value={description} onChange={e=>setDescription(e.target.value)}/>
  </label>
  {params&&<fieldset className="mt-4"><legend className="text-xs tracking-widest text-primary">PARÂMETROS — EDITAR ANTES DE APROVAR</legend>
   <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
    <NumField label="PE ativação" value={params.activationPe} onChange={v=>setParam({activationPe:v})}/>
    <NumField label="PK ativação" value={params.activationPk} onChange={v=>setParam({activationPk:v})}/>
    <NumField label="PE manutenção/turno" value={params.maintenancePe} onChange={v=>setParam({maintenancePe:v})}/>
    <NumField label="PK manutenção/turno" value={params.maintenancePk} onChange={v=>setParam({maintenancePk:v})}/>
    <NumField label="Dados" value={params.diceCount} onChange={v=>setParam({diceCount:v})}/>
    <label className="text-xs text-muted-foreground">Dado<select className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-sm" value={params.diceSides} onChange={e=>setParam({diceSides:Number(e.target.value) as AbilityParams['diceSides']})}>{[4,6,8,10,12,20].map(sides=><option key={sides} value={sides}>d{sides}</option>)}</select></label>
    <NumField label="Valor fixo" value={params.flat} min={-999} onChange={v=>setParam({flat:v})}/>
    <NumField label="Alcance (m)" value={params.rangeM} onChange={v=>setParam({rangeM:v})}/>
    <NumField label="Duração (turnos)" value={params.durationTurns} onChange={v=>setParam({durationTurns:v})}/>
   </div>
  </fieldset>}
  {plan&&account&&<dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><dt>Atual → aprovado</dt><dd>{plan.current} → {plan.target}</dd><dt>Requisitos</dt><dd>{plan.requirement||'Aprovação narrativa'}</dd><dt>Custo</dt><dd>{plan.pa} PA / {plan.pt} PT</dd><dt>Saldo disponível</dt><dd>{account.pa} PA / {account.pt} PT</dd><dt>Saldo após aprovação</dt><dd>{account.pa-plan.pa} PA / {account.pt-plan.pt} PT</dd></dl>}
  {error&&<p className="mt-3 text-destructive">{error}</p>}
  <div className="mt-4 flex flex-wrap gap-3">
   <Button asChild variant="outline"><Link to="/personagens/$id" params={{id:r.sheet_id}}>Ver ficha e saldos</Link></Button>
   <Button disabled={busy||!plan||!account||plan.pa>account.pa||plan.pt>account.pt} onClick={()=>onApprove({...input,description,...(params?{params}:{})})}>Aprovar e investir</Button>
   <Button variant="destructive" disabled={busy||!canReject} onClick={onReject}>Recusar sem cobrar</Button>
  </div>
 </article>;
}

export function ProgressionApprovals(){
 const {data}=useSuspenseQuery(queryOptions({queryKey:['approvals'],queryFn:()=>listProgressionApprovals()}));
 const approve=useServerFn(changeProgression),reject=useServerFn(rejectProgression),qc=useQueryClient();
 const [busy,setBusy]=useState(false),[note,setNote]=useState('');
 async function act(fn:()=>Promise<unknown>){setBusy(true);try{await fn();await Promise.all([qc.invalidateQueries({queryKey:['approvals']}),qc.invalidateQueries({queryKey:['progression']}),qc.invalidateQueries({queryKey:['nagan-sheet']})]);toast.success('Solicitação revisada.');}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível revisar.');}finally{setBusy(false);}}
 return <section><h2 className="mb-5 text-xl text-primary">APROVAÇÕES DE PROGRESSÃO</h2>
  <label className="text-sm">Justificativa da revisão<Input value={note} onChange={e=>setNote(e.target.value)}/></label>
  {!data.length&&<p className="mt-6 text-muted-foreground">Nenhuma solicitação pendente.</p>}
  {data.map(r=><ApprovalCard key={r.id} r={r} busy={busy} canReject={Boolean(note.trim())}
   onApprove={investment=>void act(()=>approve({data:{sheetId:r.sheet_id,requestId:crypto.randomUUID(),reason:note||`Aprovado: ${investment.name}`,approvalId:r.id,investment}}))}
   onReject={()=>void act(()=>reject({data:{id:r.id,note}}))}/>)}
 </section>;
}

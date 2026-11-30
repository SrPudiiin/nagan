import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useSuspenseQuery,useQueryClient,queryOptions } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { listProgressionApprovals,changeProgression,rejectProgression } from '@/lib/nagan/progression.functions';
import { investmentSchema } from '@/lib/nagan/progression';
import { sheetSchema } from '@/lib/nagan/rules';
export function ProgressionApprovals(){const {data}=useSuspenseQuery(queryOptions({queryKey:['approvals'],queryFn:()=>listProgressionApprovals()}));const approve=useServerFn(changeProgression),reject=useServerFn(rejectProgression),qc=useQueryClient();const [busy,setBusy]=useState(false),[note,setNote]=useState('');async function act(fn:()=>Promise<unknown>){setBusy(true);try{await fn();await Promise.all([qc.invalidateQueries({queryKey:['approvals']}),qc.invalidateQueries({queryKey:['progression']}),qc.invalidateQueries({queryKey:['nagan-sheet']})]);toast.success('Solicitação revisada.');}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível revisar.');}finally{setBusy(false);}}
 return <section><h2 className="mb-5 text-xl text-primary">APROVAÇÕES DE PROGRESSÃO</h2><label className="text-sm">Justificativa da revisão<Input value={note} onChange={e=>setNote(e.target.value)}/></label>{!data.length&&<p className="mt-6 text-muted-foreground">Nenhuma solicitação pendente.</p>}{data.map(r=>{const input=investmentSchema.parse(r.payload);const s=r.player_character_sheets?sheetSchema.parse(r.player_character_sheets.sheet):null;return <article key={r.id} className="mt-5 border-y border-border py-5"><h3 className="text-lg">{s?.identity.name} · {input.name} → {input.target}</h3><p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{input.description}</p><div className="mt-4 flex flex-wrap gap-3"><Button asChild variant="outline"><Link to="/personagens/$id" params={{id:r.sheet_id}}>Ver ficha e saldos</Link></Button><Button disabled={busy} onClick={()=>void act(()=>approve({data:{sheetId:r.sheet_id,requestId:crypto.randomUUID(),reason:note||`Aprovado: ${input.name}`,approvalId:r.id}}))}>Aprovar e investir</Button><Button variant="destructive" disabled={busy||!note.trim()} onClick={()=>void act(()=>reject({data:{id:r.id,note}}))}>Recusar sem cobrar</Button></div></article>;})}</section>;
}

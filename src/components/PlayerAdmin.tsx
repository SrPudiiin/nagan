import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { LockKeyhole, ShieldCheck, Plus, Pencil, Trash2, Eye, EyeOff, Lock, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { unlockPlayerAdmin, lockPlayerAdmin, savePlayerRecord, deletePlayerRecord } from '@/lib/player.functions';
import { recordSchema } from '@/lib/player-rules';
import type { PlayerWorld, PlayerRecord } from '@/lib/player-queries';
import { EmptyRecords } from './PlayerRecords';
import { PlayerParty } from './PlayerParty';
import { RankingManager } from './RankingManager';
import { ProgressionApprovals } from './nagan/ProgressionApprovals';
import { AdminSheets } from './nagan/AdminSheets';

const categories=[['sheets','Fichas · PT/PA'],['character','Jogadores'],['creature','Bestiário'],['mission','Missões'],['floor','Tower'],['party','Parties'],['ranking','Ranking'],['progression','Progressão']] as const;
type Kind='character'|'creature'|'mission'|'floor'|'party';
type Draft = Omit<PlayerRecord,'id'|'created_at'> & {id?:string};
function newDraft(kind:Kind):Draft{return {kind,name:'',description:'',visibility:'hidden',owner_id:null,hp_current:0,hp_max:0,mana_current:0,mana_max:0,karma:0,category:'',rewards:'',status:'available',floor_number:null,additional_info:'',manual_rank:null};}

export function PlayerAdmin({world}:{world:PlayerWorld}){
  const [password,setPassword]=useState('');const [busy,setBusy]=useState(false);const [until,setUntil]=useState(world.adminUntil);const [category,setCategory]=useState<string>('sheets');const [draft,setDraft]=useState<Draft|null>(null);const [deleting,setDeleting]=useState<PlayerRecord|null>(null);
  const unlock=useServerFn(unlockPlayerAdmin);const lock=useServerFn(lockPlayerAdmin);const save=useServerFn(savePlayerRecord);const remove=useServerFn(deletePlayerRecord);const qc=useQueryClient();
  const exit=useRef(()=>lock().then(()=>qc.invalidateQueries({queryKey:['player-world']})));
  const router=useRouter();
  const active=!!until&&new Date(until).getTime()>Date.now();
  async function refresh(){await qc.invalidateQueries({queryKey:['player-world']});}
  async function act(fn:()=>Promise<unknown>,message:string){setBusy(true);try{await fn();await refresh();toast.success(message);}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível concluir.');}finally{setBusy(false);}}
  useEffect(()=>{if(!until)return;const timer=setTimeout(()=>{setUntil(null);void refresh();toast.info('Sessão administrativa encerrada.');},Math.max(0,new Date(until).getTime()-Date.now()));return()=>clearTimeout(timer);},[until]);
  // Leaving ADM revokes the server-side role, including browser back navigation.
  useEffect(()=>router.subscribe('onBeforeNavigate',event=>{if(event.fromLocation?.pathname==='/adm'&&event.toLocation.pathname!=='/adm')void exit.current();}),[router]);
  async function submitPassword(e:FormEvent){e.preventDefault();await act(async()=>{const result=await unlock({data:{password}});setPassword('');setUntil(result.expires_at);},'Acesso administrativo liberado.');}
  if(!active)return <div className="flex justify-center py-8"><form onSubmit={submitPassword} className="admin-gate w-full max-w-md border border-border p-7 text-center"><LockKeyhole className="mx-auto mb-6 text-primary" size={38} strokeWidth={1}/><p className="font-mono text-[10px] text-term-warn">RESTRICTED ACCESS</p><h2 className="mt-3 text-3xl">Identificação do mestre</h2><p className="mt-3 text-sm text-muted-foreground">Sessão administrativa bloqueada.</p><label className="mt-7 block text-left text-xs text-primary">SENHA DE ACESSO<Input className="mt-2" aria-label="Senha administrativa" type="password" autoComplete="off" required value={password} onChange={e=>setPassword(e.target.value)}/></label><Button className="mt-5 w-full" disabled={busy} type="submit"><ShieldCheck/>{busy?'Verificando...':'Desbloquear painel'}</Button></form></div>;
  const kind=(category==='ranking'?'character':category) as Kind;const rows=world.records.filter(r=>r.kind===kind);
  async function submitRecord(e:FormEvent){e.preventDefault();if(!draft)return;const parsed=recordSchema.safeParse(draft);if(!parsed.success){toast.error(parsed.error.issues[0]?.message??'Valores inválidos.');return;}await act(async()=>{await save({data:parsed.data});setDraft(null);},'Registro salvo.');}
  const navigation=<>    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-y border-term-ok/30 py-4"><span className="flex items-center gap-2 text-sm text-term-ok"><ShieldCheck size={18}/> SESSÃO ADMINISTRATIVA ATIVA <span className="text-xs text-muted-foreground">até {new Date(until??'').toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</span></span><Button variant="outline" size="sm" disabled={busy} onClick={()=>void act(async()=>{await lock();setUntil(null);},'Painel bloqueado.')}><Lock/> Bloquear painel</Button></div>
    <div className="mb-6 flex flex-wrap gap-2">{categories.map(([key,label])=><Button key={key} variant={category===key?'default':'outline'} onClick={()=>setCategory(key)}>{label}</Button>)}</div>
</>;
  if(category==='ranking')return <>{navigation}<Suspense fallback={<p className="text-primary">Consultando Ranking...</p>}><RankingManager/></Suspense></>;
  if(category==='progression')return <>{navigation}<Suspense fallback={<p className="text-primary">Consultando solicitações...</p>}><ProgressionApprovals/></Suspense></>;
  if(category==='sheets')return <>{navigation}<AdminSheets/></>;
  return <>{navigation}
    {category==='character'&&<div className="mb-5 flex flex-wrap items-center justify-between gap-3 border border-primary/40 bg-primary/5 p-4"><p className="text-sm">PT/PA, atributos permanentes e exclusão de ficha ficam em <strong>Fichas · PT/PA</strong>.</p><Button variant="outline" size="sm" onClick={()=>setCategory('sheets')}>Abrir Fichas · PT/PA</Button></div>}
    <div className="mb-5 flex items-center justify-between"><span className="font-mono text-xs text-muted-foreground">{rows.length} REGISTROS / INCLUINDO OCULTOS</span><Button onClick={()=>setDraft(newDraft(kind))}><Plus/> Novo registro</Button></div>
    {!rows.length?<EmptyRecords text="Nenhum registro cadastrado."/>:<div className="overflow-x-auto"><table className="system-table w-full text-left"><thead><tr><th>REGISTRO</th><th>VISIBILIDADE</th><th className="text-right">AÇÕES</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td className="break-words">{row.name}</td><td>{<span className={row.visibility==='hidden'?'text-term-warn':'text-term-ok'}>{row.visibility==='hidden'?'OCULTO':'PÚBLICO'}</span>}</td><td><div className="flex justify-end gap-1">{world.sheets.some(s=>s.record_id===row.id)&&<Button variant="outline" size="sm" onClick={()=>setCategory('sheets')}>Ficha · PT/PA</Button>}<Button title="Editar" aria-label={`Editar ${row.name}`} size="icon" variant="ghost" onClick={()=>setDraft(row)}><Pencil/></Button><Button title="Alterar visibilidade" aria-label={`Alterar visibilidade de ${row.name}`} size="icon" variant="ghost" disabled={busy} onClick={()=>void act(()=>save({data:{...row,kind:row.kind as Kind,status:row.status as 'available',visibility:row.visibility==='public'?'hidden':'public'}}),'Visibilidade atualizada.')} >{row.visibility==='public'?<Eye/>:<EyeOff/>}</Button><Button title="Excluir" aria-label={`Excluir ${row.name}`} size="icon" variant="ghost" className="text-destructive" onClick={()=>{if(world.sheets.some(s=>s.record_id===row.id)){setCategory('sheets');toast.info('Exclua a ficha em Fichas · PT/PA, com confirmação pelo nome.');}else setDeleting(row);}}><Trash2/></Button></div></td></tr>)}</tbody></table></div>}
    {category==='party'&&<div className="mt-10"><PlayerParty world={world} admin/></div>}
    <Dialog open={!!draft} onOpenChange={open=>{if(!open)setDraft(null);}}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{draft?.id?'Editar registro':'Novo registro'}</DialogTitle><DialogDescription>Arquivo do Player System</DialogDescription></DialogHeader>{draft&&<form onSubmit={submitRecord} className="grid grid-cols-2 gap-4">
      <label className="col-span-2 text-sm">Nome<Input aria-label="Nome do registro" value={draft.name} required maxLength={120} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
      <label className="col-span-2 text-sm">Descrição<Textarea aria-label="Descrição do registro" value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
      <label className="text-sm">Visibilidade<select aria-label="Visibilidade" className="system-select mt-1 w-full" value={draft.visibility} onChange={e=>setDraft({...draft,visibility:e.target.value})}><option value="public">PÚBLICO</option><option value="hidden">OCULTO</option></select></label>
      {(kind==='character'||kind==='creature')&&<>{(['hp_current','hp_max','mana_current','mana_max','karma'] as const).map(field=><label className="text-sm" key={field}>{({hp_current:'HP atual',hp_max:'HP máximo',mana_current:'MANA atual',mana_max:'MANA máxima',karma:'KARMA'})[field]}<Input type="number" aria-label={field} min={field==='karma'?undefined:0} value={draft[field]} onChange={e=>setDraft({...draft,[field]:Number(e.target.value)})}/></label>)}</>}
      {kind==='character'&&<><label className="col-span-2 text-sm">Conta vinculada (ID opcional)<Input aria-label="Conta vinculada" placeholder="UUID da conta" value={draft.owner_id??''} onChange={e=>setDraft({...draft,owner_id:e.target.value||null})}/><Button type="button" variant="ghost" size="sm" onClick={()=>setDraft({...draft,owner_id:world.userId})}>Vincular à minha conta</Button></label></>}
      {kind==='party'&&<label className="text-sm">Responsável pela Party<Input aria-label="Responsável pela Party" value={draft.owner_id??''} placeholder="UUID da conta" onChange={e=>setDraft({...draft,owner_id:e.target.value||null})}/></label>}
      {kind==='mission'&&<><label className="text-sm">Categoria<Input aria-label="Categoria" value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}/></label><label className="text-sm">Status<select aria-label="Status" className="system-select mt-1 w-full" value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}><option value="available">Disponível</option><option value="active">Em andamento</option><option value="completed">Concluída</option><option value="failed">Falhou</option></select></label><label className="col-span-2 text-sm">Recompensas<Textarea aria-label="Recompensas" value={draft.rewards} onChange={e=>setDraft({...draft,rewards:e.target.value})}/></label></>}
      {kind==='floor'&&<><label className="text-sm">Número do andar<Input aria-label="Número do andar" type="number" min={1} required value={draft.floor_number??''} onChange={e=>setDraft({...draft,floor_number:Number(e.target.value)})}/></label><label className="col-span-2 text-sm">Informações adicionais<Textarea value={draft.additional_info} onChange={e=>setDraft({...draft,additional_info:e.target.value})}/></label></>}
      <div className="col-span-2 flex justify-end gap-3"><Button type="button" variant="outline" onClick={()=>setDraft(null)}>Cancelar</Button><Button disabled={busy} type="submit"><Save/>{busy?'Salvando...':'Salvar registro'}</Button></div>
    </form>}</DialogContent></Dialog>
    <Dialog open={!!deleting} onOpenChange={open=>{if(!open)setDeleting(null);}}><DialogContent><DialogHeader><DialogTitle>Excluir {deleting?.name}?</DialogTitle><DialogDescription>Esta ação remove o registro e suas referências em Parties.</DialogDescription></DialogHeader><div className="flex justify-end gap-3"><Button variant="outline" onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="destructive" disabled={busy} onClick={()=>{if(deleting)void act(async()=>{await remove({data:{id:deleting.id}});setDeleting(null);},'Registro excluído.');}}>Excluir registro</Button></div></DialogContent></Dialog>
  </>;
}
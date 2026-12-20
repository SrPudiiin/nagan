import { useEffect,useRef,useState } from 'react';
import { Link,useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft,ArrowRight,Save,Check,LoaderCircle,UserRound,AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PlayerShell,SectionHeading } from '@/components/PlayerShell';
import { emptySheet,validateSheet,type Sheet } from '@/lib/nagan/rules';
import { saveNaganSheet } from '@/lib/nagan/sheets.functions';
import type { NaganEntry } from '@/lib/nagan/queries';
import { CreationStep,stepNames } from './CreationSteps';
export function CharacterWizard({username,entry,unavailable=false,embedded=false,adminEdit=false,onBack,onDone}:{username:string;entry?:NaganEntry;unavailable?:boolean;embedded?:boolean;adminEdit?:boolean;onBack?:()=>void;onDone?:()=>void}){
 const [sheet,setSheet]=useState<Sheet>(()=>entry?.sheet??emptySheet(username));
 const [state,setState]=useState<'saved'|'dirty'|'saving'|'error'>('saved'); const [error,setError]=useState(''); const [finishing,setFinishing]=useState(false);
 const save=useServerFn(saveNaganSheet),navigate=useNavigate(),qc=useQueryClient();
 const latest=useRef(sheet),identity=useRef({id:entry?.id??null,version:entry?.version??0}),flight=useRef<Promise<void>|null>(null),lastSaved=useRef(JSON.stringify(sheet)),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 function update(next:Sheet){latest.current=next;setSheet(next);setState('dirty');}
 async function persist(status:'draft'|'active'|'archived'='draft',openSheet=false){
  if(flight.current)await flight.current;
  const snapshot=latest.current;
  if(status==='draft'&&JSON.stringify(snapshot)===lastSaved.current)return;
  setState('saving');setError('');
  const task=(async()=>{
   try{
    const result=await save({data:{...identity.current,sheet:snapshot,status}});
    identity.current={id:result.id,version:result.version};lastSaved.current=JSON.stringify(snapshot);
    await Promise.all([qc.invalidateQueries({queryKey:['nagan-sheets']}),qc.invalidateQueries({queryKey:['player-world']}),qc.invalidateQueries({queryKey:['nagan-sheet',result.id]})]);
    if(!mounted.current)return;
    if(openSheet){toast.success('Personagem salvo.');if(onDone)onDone();else await navigate({to:'/personagens/$id',params:{id:result.id}});}
    else if(!entry&&JSON.stringify(latest.current)===lastSaved.current)await navigate({to:'/personagens/$id/editar',params:{id:result.id},replace:true});
    else setState(JSON.stringify(latest.current)===lastSaved.current?'saved':'dirty');
   }catch(e){if(mounted.current){const message=e instanceof Error?e.message:'Não foi possível salvar.';setState('error');setError(message);}throw e;}
  })();flight.current=task;
  try{await task;}finally{if(flight.current===task)flight.current=null;}
 }
 useEffect(()=>{
  if(state!=='dirty'||unavailable||finishing)return;
  const timer=setTimeout(()=>{void persist(entry?.status==='active'?'active':entry?.status==='archived'?'archived':'draft').catch(()=>{});},1000);
  return()=>clearTimeout(timer);
 },[sheet,state,unavailable,finishing]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(JSON.stringify(latest.current)!==lastSaved.current){e.preventDefault();}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[]);
 async function finish(){if(validateSheet(latest.current).length)return;setFinishing(true);try{await persist('active',true);}catch{}finally{setFinishing(false);}}
 const errors=validateSheet(sheet);
 const content=<>
  {adminEdit&&<p className="mb-6 border border-primary/50 bg-primary/5 p-4 text-sm text-primary"><strong>EDIÇÃO ADM</strong> — todas as etapas liberadas, incluindo raça, atributos e perícias. O salvamento é automático e fica registrado no histórico da ficha com o seu usuário; PT/PA e atributos permanentes sem custo continuam em “PT/PA e atributos”.</p>}
  <div className="mb-6 flex flex-wrap items-center justify-between gap-3">{onBack?<Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft size={14}/>Voltar à ficha</Button>:<Button asChild variant="ghost" size="sm"><Link to="/personagens"><ArrowLeft size={14}/>Meus personagens</Link></Button>}<span role="status" className={`flex items-center gap-2 text-xs ${state==='error'?'text-destructive':'text-muted-foreground'}`}>{state==='saving'?<LoaderCircle size={13} className="animate-spin"/>:state==='saved'?<Check size={13}/>:<Save size={13}/>} {unavailable?'Salvamento indisponível':state==='saved'?'Sem alterações pendentes':state==='saving'?'Salvando...':state==='dirty'?'Alterações não salvas':'Alterações não salvas'}</span></div>
  {unavailable&&<p role="alert" className="mb-6 flex items-start gap-3 border-l-2 border-term-warn pl-4 text-sm text-term-warn"><AlertTriangle size={18} className="shrink-0"/>O banco está indisponível. As escolhas desta tela ainda não serão salvas.</p>}
  <fieldset disabled={state==='saving'&&!entry} className="grid min-w-0 gap-7 lg:grid-cols-[210px_minmax(0,1fr)]"><nav aria-label="Etapas da criação" className="flex gap-2 overflow-x-auto border-b border-border pb-4 lg:flex-col lg:border-b-0 lg:border-r lg:pr-5">{stepNames.map((name,i)=><Button key={name} variant="ghost" aria-current={sheet.step===i?'step':undefined} className={`h-auto shrink-0 justify-start gap-3 whitespace-normal px-3 py-3 text-left text-sm ${sheet.step===i?'bg-primary/10 text-primary':'text-muted-foreground'}`} onClick={()=>update({...sheet,step:i})}><span className="font-mono text-[10px]">{String(i+1).padStart(2,'0')}</span>{name}</Button>)}</nav>
   <section className="min-w-0"><div className="mb-7 border-b border-border pb-5"><p className="mb-2 font-mono text-[10px] text-primary">ETAPA {sheet.step+1} / 10</p><h2 className="text-3xl font-light">{stepNames[sheet.step]}</h2><progress aria-label="Progresso da criação" className="resource-bar resource-mana mt-4" max={10} value={sheet.step+1}/></div><fieldset disabled={!adminEdit&&entry?.status!==undefined&&entry.status!=='draft'&&[1,2,5,6].includes(sheet.step)}><CreationStep sheet={sheet} update={update}/></fieldset>
    {error&&<p role="alert" className="mt-5 text-sm text-destructive">{error}</p>}
    <div className="mt-8 flex flex-wrap justify-between gap-3 border-t border-border pt-5"><Button variant="outline" disabled={sheet.step===0} onClick={()=>update({...sheet,step:sheet.step-1})}><ArrowLeft size={15}/>Anterior</Button><Button variant="ghost" disabled={unavailable||state==='saving'} onClick={()=>void persist(entry?.status==='active'?'active':entry?.status==='archived'?'archived':'draft').catch(()=>{})}><Save size={15}/>Salvar</Button>{sheet.step<9?<Button onClick={()=>update({...sheet,step:sheet.step+1})}>Próxima<ArrowRight size={15}/></Button>:<Button disabled={errors.length>0||unavailable||finishing} onClick={()=>void finish()}>{finishing?<LoaderCircle className="animate-spin"/>:<Check/>}Finalizar personagem</Button>}</div>
   </section></fieldset></>;
 if(embedded)return content;
 return <PlayerShell username={username} active="/personagens"><SectionHeading title={entry?'EDITAR PERSONAGEM':'CRIAR PERSONAGEM'} subtitle="Planeta de Nagan · Livro de regras 0.19" icon={UserRound}/>{content}</PlayerShell>;
}

import { useState } from 'react';
import { Search, Sparkles, FileX, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import type { PlayerRecord } from '@/lib/player-queries';
import { resourcePercent } from '@/lib/player-rules';
import { Link } from '@tanstack/react-router';

export function ResourceBar({label,current,max}:{label:'HP'|'MANA';current:number;max:number}) {
  return <div className="mt-3"><div className="mb-1 flex justify-between font-mono text-[10px]"><span className={label==='HP'?'text-term-ok':'text-primary'}>{label}</span><span>{current} <span className="text-muted-foreground">/ {max}</span></span></div><progress className={`resource-bar ${label==='HP'?'resource-hp':'resource-mana'}`} max={100} value={resourcePercent(current,max)} aria-label={`${label}: ${current} de ${max}`}/></div>;
}
export function EmptyRecords({text='Nenhum registro disponível.'}:{text?:string}){return <div className="empty-records flex min-h-48 flex-col items-center justify-center gap-3 border-y border-border text-muted-foreground"><FileX strokeWidth={1} size={32}/><p className="text-sm">{text}</p><span className="font-mono text-[9px] text-primary/60">NO RECORDS FOUND</span></div>;}
export const statusLabels:Record<string,string>={available:'Disponível',active:'Em andamento',completed:'Concluída',failed:'Falhou'};

export function RecordBrowser({rows,kind,sheets=[]}:{rows:PlayerRecord[];kind:string;sheets?:{id:string;record_id:string|null}[]}){
  const [search,setSearch]=useState(''); const [selected,setSelected]=useState<PlayerRecord|null>(null);
  const filtered=rows.filter(r=>`${r.name} ${r.description} ${r.category}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const list=kind==='floor'?[...filtered].sort((a,b)=>(a.floor_number??0)-(b.floor_number??0)):filtered;
  return <><div className="mb-6 flex items-center justify-between gap-4"><div className="relative w-full max-w-md"><Search size={15} className="absolute left-3 top-3 text-primary"/><Input aria-label="Pesquisar registros" value={search} onChange={e=>setSearch(e.target.value)} placeholder={kind==='character'?'Buscar jogador...':kind==='creature'?'Buscar criatura...':'Pesquisar arquivos...'} className="pl-9"/></div><span className="shrink-0 font-mono text-[10px] text-muted-foreground">{list.length} REGISTROS</span></div>
    {!list.length?<EmptyRecords text={search?'Nenhum resultado para esta pesquisa.':'Nenhum registro público disponível.'}/>:<div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">{list.map(row=><article key={row.id} className="record-panel p-5">
      <div className="flex items-start justify-between gap-3"><span className="font-mono text-[9px] text-primary">{kind==='floor'?`ANDAR ${String(row.floor_number).padStart(2,'0')}`:row.category || (kind==='character'?'PLAYER':kind==='creature'?'CRIATURA':'MISSÃO')}</span>{row.visibility==='hidden'&&<span className="text-xs text-term-warn">OCULTO</span>}</div>
      <h2 className="mt-4 break-words text-2xl font-semibold">{row.name}</h2>
      {(kind==='character'||kind==='creature')&&<><ResourceBar label="HP" current={row.hp_current} max={row.hp_max}/><div className="mt-4 flex items-center gap-2 text-sm text-term-warn"><Sparkles size={14}/> {row.karma.toLocaleString('pt-BR')} KARMA</div></>}
      {kind==='mission'&&<p className="mt-3 text-xs text-primary">{statusLabels[row.status]??row.status}</p>}
      <p className="mt-4 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">{row.description || 'Sem descrição.'}</p>
      {sheets.find(s=>s.record_id===row.id)?<Button asChild variant="ghost" size="sm" className="mt-5 w-full justify-between border-t border-border text-primary"><Link to="/personagens/$id" params={{id:sheets.find(s=>s.record_id===row.id)?.id??''}}>ABRIR FICHA <ChevronRight/></Link></Button>:<Button variant="ghost" size="sm" className="mt-5 w-full justify-between border-t border-border text-primary" onClick={()=>setSelected(row)}>ABRIR ARQUIVO <ChevronRight/></Button>}
    </article>)}</div>}
    <Dialog open={!!selected} onOpenChange={open=>{if(!open)setSelected(null);}}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle className="break-words text-3xl">{selected?.name}</DialogTitle><DialogDescription>{kind==='floor'?`Andar ${selected?.floor_number}`:selected?.category || 'Arquivo do sistema'}</DialogDescription></DialogHeader>{selected&&<><p className="whitespace-pre-wrap text-sm">{selected.description || 'Sem descrição.'}</p>{(kind==='character'||kind==='creature')&&<><ResourceBar label="HP" current={selected.hp_current} max={selected.hp_max}/><p className="text-term-warn">KARMA: {selected.karma}</p></>}{kind==='mission'&&<><p>Status: {statusLabels[selected.status]}</p><p className="whitespace-pre-wrap text-term-warn">Recompensas: {selected.rewards||'Não informadas'}</p></>}{selected.additional_info&&<p className="whitespace-pre-wrap text-muted-foreground">{selected.additional_info}</p>}</>}</DialogContent></Dialog>
  </>;
}
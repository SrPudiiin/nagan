import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, UserPlus, X, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createPlayerParty, changePartyMember } from '@/lib/player.functions';
import type { PlayerWorld } from '@/lib/player-queries';
import { EmptyRecords, ResourceBar } from './PlayerRecords';

export function PlayerParty({world,admin=false}:{world:PlayerWorld;admin?:boolean}){
  const [name,setName]=useState('');const [busy,setBusy]=useState(false);const [choice,setChoice]=useState<Record<string,string>>({});
  const create=useServerFn(createPlayerParty);const change=useServerFn(changePartyMember);const qc=useQueryClient();
  const parties=world.records.filter(r=>r.kind==='party');const characters=world.records.filter(r=>r.kind==='character'&&(r.visibility==='public'||admin));
  async function act(fn:()=>Promise<unknown>,msg:string){setBusy(true);try{await fn();await qc.invalidateQueries({queryKey:['player-world']});toast.success(msg);}catch(e){toast.error(e instanceof Error?e.message:'Falha na operação.');}finally{setBusy(false);}}
  return <><form className="mb-8 flex max-w-lg gap-3" onSubmit={e=>{e.preventDefault();void act(async()=>{await create({data:{name}});setName('');},'Party criada.');}}><Input aria-label="Nome da Party" placeholder="Nome da nova Party" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/><Button disabled={busy} type="submit"><Plus/> Criar Party</Button></form>
    {!parties.length?<EmptyRecords text="Nenhuma Party formada."/>:parties.map(party=>{
      const members=world.members.filter(m=>m.party_id===party.id);const joined=new Set(members.map(m=>m.character_id));const canEdit=admin||party.owner_id===world.userId;
      return <section className="mb-10 border-t border-border pt-5" key={party.id}><div className="mb-5 flex flex-wrap items-center justify-between gap-4"><h2 className="flex flex-wrap items-center gap-3 text-2xl"><UsersRound className="text-primary"/>{party.name}<span className="text-xs text-muted-foreground">{members.length} INTEGRANTES</span>{party.visibility==='hidden'&&<span className="text-xs text-term-warn">OCULTO</span>}</h2>{canEdit&&<form className="flex max-w-full gap-2" onSubmit={e=>{e.preventDefault();const characterId=choice[party.id];if(characterId)void act(()=>change({data:{partyId:party.id,characterId,remove:false}}),'Integrante adicionado.');}}><select aria-label={`Adicionar personagem em ${party.name}`} className="system-select min-w-0 max-w-52" value={choice[party.id]??''} onChange={e=>setChoice({...choice,[party.id]:e.target.value})} required><option value="">Selecionar jogador</option>{characters.filter(c=>!joined.has(c.id)).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select><Button disabled={busy} title="Adicionar integrante" aria-label="Adicionar integrante" size="icon"><UserPlus/></Button></form>}</div>
      {!members.length?<p className="py-5 text-sm text-muted-foreground">Nenhum integrante nesta Party.</p>:<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{members.map(member=>{const c=characters.find(r=>r.id===member.character_id);if(!c)return null;return <article className="record-panel p-5" key={member.id}><div className="flex items-center justify-between"><h3 className="break-words text-xl">{c.name}</h3>{canEdit&&<Button disabled={busy} size="icon" variant="ghost" aria-label={`Remover ${c.name}`} title="Remover integrante" onClick={()=>void act(()=>change({data:{partyId:party.id,characterId:c.id,remove:true}}),'Integrante removido.')}><X/></Button>}</div><ResourceBar label="HP" current={c.hp_current} max={c.hp_max}/><ResourceBar label="MANA" current={c.mana_current} max={c.mana_max}/></article>;})}</div>}
      </section>;
    })}</>;
}
import { useSuspenseQuery } from '@tanstack/react-query';
import { playerWorldOptions } from '@/lib/player-queries';
import { PlayerShell, SectionHeading, sections } from './PlayerShell';
import { RecordBrowser } from './PlayerRecords';
import { PlayerParty } from './PlayerParty';
import { PlayerAdmin } from './PlayerAdmin';
import { Link } from '@tanstack/react-router';
import { Button } from './ui/button';
import { Plus } from 'lucide-react';

export function PlayerSection({path,kind}:{path:string;kind:string}){
  const {data:world}=useSuspenseQuery(playerWorldOptions);const s=sections.find(s=>s.to===path);if(!s)return null;
  const rows=world.records.filter(r=>r.kind===kind && (r.visibility==='public'||!!world.adminUntil&&new Date(world.adminUntil).getTime()>Date.now()));
  return <PlayerShell username={world.username} active={path}><div className="fade-in"><SectionHeading title={s.title} subtitle={s.desc} icon={s.icon}>{path==='/jogadores'&&<><Button asChild variant="outline"><Link to="/personagens">Meus personagens</Link></Button><Button asChild><Link to="/personagens/novo"><Plus/>Criar personagem</Link></Button></>}</SectionHeading>
    {path==='/adm'?<PlayerAdmin world={world}/>:path==='/party'?<PlayerParty world={world}/>:<RecordBrowser rows={rows} kind={kind} sheets={world.sheets}/>}</div></PlayerShell>;
}
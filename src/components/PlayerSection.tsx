import { useSuspenseQuery } from '@tanstack/react-query';
import { Trophy, Medal } from 'lucide-react';
import { playerWorldOptions } from '@/lib/player-queries';
import { rankCharacters } from '@/lib/player-rules';
import { PlayerShell, SectionHeading, sections } from './PlayerShell';
import { EmptyRecords, RecordBrowser } from './PlayerRecords';
import { PlayerParty } from './PlayerParty';
import { PlayerAdmin } from './PlayerAdmin';
import { Link } from '@tanstack/react-router';
import { Button } from './ui/button';
import { Plus } from 'lucide-react';

export function PlayerSection({path,kind}:{path:string;kind:string}){
  const {data:world}=useSuspenseQuery(playerWorldOptions);const s=sections.find(s=>s.to===path);if(!s)return null;
  const rows=world.records.filter(r=>r.kind===kind && (r.visibility==='public'||!!world.adminUntil&&new Date(world.adminUntil).getTime()>Date.now()));
  return <PlayerShell username={world.username} active={path}><div className="fade-in"><SectionHeading title={s.title} subtitle={s.desc} icon={s.icon}>{path==='/jogadores'&&<><Button asChild variant="outline"><Link to="/personagens">Meus personagens</Link></Button><Button asChild><Link to="/personagens/novo"><Plus/>Criar personagem</Link></Button></>}</SectionHeading>
    {path==='/adm'?<PlayerAdmin world={world}/>:path==='/party'?<PlayerParty world={world}/>:path==='/ranking'?<>{!rows.length?<EmptyRecords text="Nenhum Player no ranking mundial."/>:<div className="overflow-x-auto"><table className="system-table w-full text-left"><thead><tr><th>POSIÇÃO</th><th>PLAYER</th><th className="text-right">KARMA</th></tr></thead><tbody>{rankCharacters(rows).map((r,i)=><tr key={r.id} className={i<3?'rank-top':''}><td><span className="flex items-center gap-3">{i===0?<Trophy size={20} className="text-term-warn"/>:i<3?<Medal size={20} className="text-primary"/>:null}<span className="font-mono">{String(i+1).padStart(2,'0')}</span></span></td><td className="text-xl">{r.name}</td><td className="text-right font-mono text-term-warn">{r.karma.toLocaleString('pt-BR')}</td></tr>)}</tbody></table></div>}</>:<RecordBrowser rows={rows} kind={kind} sheets={world.sheets}/>}</div></PlayerShell>;
}
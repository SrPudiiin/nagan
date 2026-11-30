import { Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeft,Pencil,UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PlayerShell,SectionHeading } from '@/components/PlayerShell';
import { naganSheetOptions } from '@/lib/nagan/queries';
import { getRace,getHeritage,money } from '@/lib/nagan/rules';
import { basicKit,equipment } from '@/lib/nagan/equipment';
import { CharacterPortrait,ResourcesSummary,DerivedSummary,RacialText } from './SheetParts';
import { sheetStatus } from './CharacterList';
import { ProgressionPanel } from './ProgressionPanel';
import { CharacterRanking } from './CharacterRanking';
export function CharacterSheet({id}:{id:string}){
 const {data}=useSuspenseQuery(naganSheetOptions(id));const s=data.row.sheet;
 return <PlayerShell username={data.username} active="/personagens"><SectionHeading title="FICHA DE PERSONAGEM" subtitle="Planeta de Nagan · Arquivo pessoal" icon={UserRound}><Button asChild variant="outline"><Link to="/personagens"><ArrowLeft size={16}/>Meus personagens</Link></Button>{data.canEdit&&<Button asChild><Link to="/personagens/$id/editar" params={{id}}><Pencil size={16}/>Editar ficha</Link></Button>}</SectionHeading>
  <header className="mb-8 flex gap-5 border-b border-border pb-7"><CharacterPortrait sheet={s} large/><div className="min-w-0"><span className="font-mono text-[10px] text-term-warn">{sheetStatus[data.row.status]}</span><h1 className="mt-2 break-words text-4xl">{s.identity.name}</h1><p className="mt-2 text-sm text-primary">{getRace(s)?.name} · {getHeritage(s)?.name}</p><p className="mt-1 text-xs text-muted-foreground">{s.intendedClass||'Sem classe pretendida'} · {['Não manifestada','Manifestação','Consolidação','Maestria','Plenitude'][s.progression?.classGrade??0]}</p></div></header>
  <ResourcesSummary sheet={s}/><DerivedSummary sheet={s}/><CharacterRanking recordId={data.row.record_id}/><ProgressionPanel id={id} sheet={s} canEdit={data.canEdit} draft={data.row.status==='draft'}/>
  <div className="mt-8 grid gap-8 lg:grid-cols-2"><section><h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">IDENTIDADE</h2><dl className="grid grid-cols-2 gap-4 text-sm">{[['Jogador',s.identity.player],['Idade',s.identity.age],['Altura',s.identity.height],['Peso',s.identity.weight],['Gênero',s.identity.gender],['Origem',s.identity.continent],['Local de nascimento',s.identity.birthplace],['Idiomas',s.identity.languages],['Campanha',s.identity.campaign],['Títulos',s.identity.titles]].filter(([,v])=>v).map(([name,value])=><div key={name}><dt className="text-muted-foreground">{name}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{value}</dd></div>)}</dl><div className="mt-5 space-y-5 text-sm">{[['Aparência',s.identity.appearance],['Personalidade',s.identity.personality],['História',s.identity.story],['Ideais',s.identity.ideals],['Objetivos',s.identity.goals],['Medos',s.identity.fears],['Vínculos',s.identity.bonds]].filter(([,v])=>v).map(([name,value])=><div key={name}><h3 className="mb-2 text-muted-foreground">{name}</h3><p className="whitespace-pre-wrap break-words">{value}</p></div>)}</div></section>
  <section><h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">HABILIDADES RACIAIS E HERANÇA</h2><RacialText sheet={s}/><h2 className="mb-5 mt-8 border-b border-border pb-3 text-lg text-primary">PODER BASE</h2>{Object.entries(s.power).filter(([,v])=>v).map(([key,value])=><p key={key} className="mb-3 whitespace-pre-wrap break-words text-sm">{value}</p>)}<p className="mt-4 text-xs text-term-warn">Conceito narrativo · sem benefício mecânico</p></section>
  <section><h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">PERTENCES E PROFICIÊNCIAS</h2><p className="mb-4 text-sm text-primary">{s.proficiencies.join(' · ')}</p><ul className="space-y-2 text-sm">{basicKit.map(item=><li key={item} className="text-muted-foreground">{item}</li>)}{s.inventory.map(row=><li key={row.id}>{row.quantity} × {equipment.find(e=>e.id===row.id)?.name}</li>)}</ul><p className="mt-5 font-mono text-term-warn">{money(s).cash} Sóis</p></section></div>
  {data.canEdit&&<details className="mt-8 border-y border-border py-5"><summary className="cursor-pointer text-primary">Histórico de alterações</summary><ol className="mt-4 space-y-3 text-sm text-muted-foreground">{data.history.map(row=><li key={row.version}>Versão {row.version} · {sheetStatus[row.status]} · {new Date(row.created_at).toLocaleString('pt-BR')}</li>)}</ol></details>}
 </PlayerShell>;
}

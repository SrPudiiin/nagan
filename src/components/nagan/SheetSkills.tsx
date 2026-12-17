import { Dices } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { skills } from '@/lib/nagan/rules';
import { skillBonus,skillGrades } from '@/lib/nagan/combat';
import { useSheetWorkspace } from './SheetWorkspace';
export function SheetSkills(){const {sheet,editable,busy,act}=useSheetWorkspace();return <section><h2 className="mb-5 text-xl text-primary">PERÍCIAS</h2><div className="grid gap-x-8 sm:grid-cols-2">{skills.map(([name])=>{const b=skillBonus(sheet,name);return <div key={name} className="flex min-w-0 items-center justify-between gap-3 border-b border-border py-4"><div className="min-w-0"><h3 className="text-base">{name}</h3><p className="mt-1 text-xs text-muted-foreground">{skillGrades[b.grade]} · {b.attributeName} {b.attribute} + treino {b.training} + outros {b.extra}</p></div><div className="flex shrink-0 items-center gap-2"><span className="font-mono text-xl text-primary">+{b.total}</span><Button size="icon" variant="outline" disabled={!editable||busy} title={`Rolar ${name}`} aria-label={`Rolar ${name}`} onClick={()=>void act({kind:'roll',label:name})}><Dices size={17}/></Button></div></div>;})}</div></section>;}

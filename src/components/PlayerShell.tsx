import { Link, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Users, Skull, Trophy, ScrollText, UsersRound, Castle, Shield, ArrowUpRight, Home, LogOut, Radio, ChevronRight, UserRound, Plus, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { lockPlayerAdmin } from '@/lib/player.functions';
import { RankingNotifications } from './RankingNotifications';
import towerWorld from '@/assets/tower-world.jpg';

export const sections = [
  {to:'/jogadores', title:'JOGADORES', caption:'REGISTROS DE PLAYERS', desc:'Conheça aqueles que foram escolhidos.', icon:Users},
  {to:'/bestiario', title:'BESTIÁRIO', caption:'ENTIDADES DO MUNDO', desc:'Nem tudo que habita este mundo é humano.', icon:Skull},
  {to:'/ranking', title:'RANKING MUNDIAL', caption:'CLASSIFICAÇÃO GLOBAL', desc:'Feitos e conquistas definem seu lugar.', icon:Trophy},
  {to:'/missoes', title:'MISSÕES', caption:'OBJETIVOS & RECOMPENSAS', desc:'Cada escolha abre um novo caminho.', icon:ScrollText},
  {to:'/party', title:'PARTY', caption:'CONEXÃO DE AVENTUREIROS', desc:'Algumas jornadas não foram feitas para um só.', icon:UsersRound},
  {to:'/tower', title:'TOWER', caption:'ARQUIVOS DA TORRE', desc:'Um andar acima. Um passo além do conhecido.', icon:Castle},
  {to:'/adm', title:'ADM', caption:'ACESSO DO MESTRE', desc:'Os arquivos por trás da realidade.', icon:Shield},
  {to:'/personagens', title:'MEUS PERSONAGENS', caption:'PLANETA DE NAGAN', desc:'Suas identidades e seus caminhos por Nagan.', icon:UserRound},
] as const;

export function PlayerShell({username, active, children}: {username:string; active?:string; children:ReactNode}) {
  const navigate=useNavigate(); const queryClient=useQueryClient(); const lock=useServerFn(lockPlayerAdmin);
  async function signOut(){
    await lock(); await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut(); await navigate({to:'/login',replace:true});
  }
  return <div className="player-stage min-h-screen font-display">
    <img className="world-backdrop" src={towerWorld} width={1536} height={1024} alt="Torre monumental sob a luz da lua, acima das nuvens" />
    <div className="world-shade" />
    <header className="system-header relative z-10 flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-8">
      <Link to="/" className="flex items-center gap-3"><span className="system-mark"><span /></span><span className="font-semibold text-lg sm:text-2xl">PLAYER<span className="text-primary"> SYSTEM</span></span></Link>
      <div className="flex items-center gap-4 sm:gap-7"><span className="hidden items-center gap-2 font-mono text-[10px] text-term-ok sm:flex"><Radio size={12}/> ONLINE</span><span className="flex items-center gap-2 text-sm"><span className="avatar-glyph"><Users size={14}/></span><span className="max-w-28 truncate">{username}</span></span><RankingNotifications/><Button title="Sair da conta" aria-label="Sair da conta" size="icon" variant="ghost" onClick={() => void signOut()}><LogOut/></Button></div>
    </header>
    <div className="relative z-10 flex">
      <aside className="system-rail hidden w-[76px] shrink-0 flex-col items-center gap-4 border-r border-border py-8 md:flex">
        <Button asChild size="icon" variant="ghost" className={!active?'rail-active':''} title="Menu principal"><Link to="/" aria-label="Menu principal"><Home/></Link></Button>
        <span className="my-2 h-px w-7 bg-border"/>
        {sections.map(s=><Button asChild key={s.to} size="icon" variant="ghost" className={active===s.to?'rail-active':''} title={s.title}><Link to={s.to} aria-label={s.title}><s.icon/></Link></Button>)}
        <span className="rail-line mt-8 flex-1"/>
      </aside>
      <div className="min-w-0 flex-1 px-5 pb-8 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between gap-2 py-5 text-xs text-muted-foreground"><div className="flex items-center gap-2"><Link to="/" className="hover:text-primary">SISTEMA</Link><ChevronRight size={12}/><span className="text-primary">{sections.find(s=>s.to===active)?.title ?? 'MENU PRINCIPAL'}</span></div><span className="font-mono text-[9px] sm:text-[10px]">CONEXÃO ESTÁVEL <span className="text-term-ok">●</span></span></div>
        {children}
        <footer className="mt-10 flex flex-wrap justify-between gap-3 border-t border-border pt-5 font-mono text-[9px] text-muted-foreground"><span>PLAYER SYSTEM / WORLD INTERFACE</span><span className="text-primary">LINK ESTABLISHED <span className="ml-3 text-muted-foreground">v.1.0</span></span></footer>
      </div>
    </div>
  </div>;
}

export function MainMenu({username, counts, bootControls}:{username:string;counts:Record<string,number>;bootControls:ReactNode}){
  return <PlayerShell username={username}>
    <section className="menu-intro relative py-7 sm:py-10">
      <div className="mb-5 flex items-center gap-2 text-xs text-primary"><span className="h-px w-8 bg-primary"/> CONEXÃO RECONHECIDA</div>
      <h1 className="text-5xl font-light leading-none sm:text-6xl">PLAYER<span className="block font-semibold text-primary">SYSTEM</span></h1>
      <p className="mt-5 text-base text-foreground/80">Bem-vindo de volta, <span className="text-primary">{username}.</span></p>
      <p className="mt-1 text-sm text-muted-foreground">O mundo continua além do que você conhece.</p>
      <div className="mt-7 flex flex-wrap items-center gap-5"><span className="flex items-center gap-2 border-l-2 border-term-ok pl-3 font-mono text-[10px] text-term-ok">SISTEMA ONLINE</span><span className="font-mono text-[10px] text-muted-foreground">{String(counts['character'] ?? 0).padStart(2,'0')} PLAYERS REGISTRADOS</span></div>
      <div className="world-coordinate hidden font-mono text-[9px] text-primary/70 lg:block">WORLD ARCHIVE<br/><span className="text-foreground/60">TOWER // CONNECTION ACTIVE</span></div>
    </section>
    <div className="mb-5 mt-6 flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-3 text-sm font-semibold"><span className="h-3 w-1 bg-primary"/> SELECIONE UM DESTINO <span className="font-mono text-[9px] font-normal text-muted-foreground">/ {String(sections.length).padStart(2,'0')} MÓDULOS</span></h2>{bootControls}<Button asChild variant="outline"><Link to="/personagens/novo"><Plus size={15}/>CRIAR PERSONAGEM</Link></Button></div>
    <nav className="menu-grid grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Menu principal">
      {sections.map((s,i)=><Button key={s.to} asChild variant="ghost" className={`menu-panel group ${s.to==='/adm'?'menu-admin':''}`}><Link to={s.to}>
        <div className="flex items-center justify-between"><span className="menu-icon"><s.icon strokeWidth={1.3}/></span><span className="font-mono text-[10px] text-muted-foreground">0{i+1} <ArrowUpRight className="ml-2 inline text-primary" size={14}/></span></div>
        <div className="mt-5"><span className="font-mono text-[8px] text-primary/70">{s.caption}</span><h3 className="mt-1 text-xl font-semibold">{s.title}</h3><p className="mt-2 text-sm font-normal text-muted-foreground">{s.desc}</p></div>
        <div className="mt-5 flex items-center justify-between border-t border-border/50 pt-3 text-[10px]"><span className={s.to==='/adm'?'text-term-warn':'text-primary'}>{s.to==='/adm'?'ACESSO PROTEGIDO':s.to==='/ranking'?'PR / GLOBAL':`${String(counts[({ '/jogadores':'character','/bestiario':'creature','/missoes':'mission','/party':'party','/tower':'floor'} as Record<string,string>)[s.to] ?? 'character'] ?? 0).padStart(2,'0')} REGISTROS`}</span><span className="text-muted-foreground group-hover:text-primary">ACESSAR <ChevronRight size={11} className="inline"/></span></div>
      </Link></Button>)}
    </nav>
  </PlayerShell>;
}

export function SectionHeading({title,subtitle,icon:Icon,children}:{title:string;subtitle:string;icon:LucideIcon;children?:ReactNode}){
  return <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6 pt-7"><div><p className="mb-3 flex items-center gap-2 font-mono text-[10px] text-primary"><Icon size={14}/> WORLD ARCHIVE</p><h1 className="text-4xl font-light sm:text-5xl">{title}</h1><p className="mt-3 text-sm text-muted-foreground">{subtitle}</p></div>{children}</div>;
}
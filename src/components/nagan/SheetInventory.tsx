import { useMemo,useState } from 'react';
import { Search,Plus,Package,Swords,Shield,Link2,Unlink,Trash2,Scissors,Hammer,ArrowLeftRight,Sparkles } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { transferItem, createCustomItem } from '@/lib/nagan/entities.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { itemModels,listedCatalogModels,catalog,itemState,modelProfile,choosableProperties,countProperties,qualityLimits,allProperties,strengtheningProperties,findModel } from '@/lib/nagan/item-catalog';
import { coinDefinitions,totalNr,formatCoins,formatTotalNr,priceToNr,payCoins,type CoinCounts } from '@/lib/nagan/money';
import { qualities,slots,type Item } from '@/lib/nagan/combat-model';
import { specialAmmunition, propertyStatus } from '@/lib/nagan/combat';
import { permanent } from '@/lib/nagan/rules';
import { useSheetWorkspace, type ActionInput } from './SheetWorkspace';
// Contrato das Fases 2–3: campos novos da ação e do perfil, declarados aqui
// para a UI funcionar antes e depois da integração do backend paralelo.
type AttackActionInput = ActionInput & { targetVigor?: number | null; adjacentTarget?: boolean };
export function propertyStatusOf(name: string, status: unknown = propertyStatus): 'automatizada' | 'manual' {
  const base = name.replace(/ (?:\d+ m|\(\d+\)|(?:\d+)?d\d+)$/, '');
  const value = typeof status === 'function'
    ? (status as (property: string) => unknown)(base)
    : status && typeof status === 'object'
      ? (status as Record<string, unknown>)[base]
      : undefined;
  return value === 'automatizada' ? 'automatizada' : 'manual';
}
export function isSpecialAmmunition(name: string, list: unknown = specialAmmunition): boolean {
  if (Array.isArray(list)) return list.includes(name);
  if (list && typeof list === 'object') return name in (list as Record<string, unknown>);
  return false;
}
export function loadedAmmunitionName(item: Item): string {
  return (item.profile as Item['profile'] & { loadedAmmunition?: string }).loadedAmmunition ?? '';
}
export function hasPropertyName(item: Item, name: string): boolean {
  return item.profile.properties.some((p) => p === name || p.startsWith(`${name} `));
}
// Avisos de requisito do livro (9.3/9.7/9.8) sem inventar penalidade.
export function requirementWarnings(
  item: Item,
  strength: number,
  proficiencies: string[],
): string[] {
  const p = item.profile;
  const forOk = !p.strength || strength >= p.strength;
  const profOk = !p.proficiency || proficiencies.includes(p.proficiency);
  const warnings: string[] = [];
  if (p.category === 'Armaduras') {
    if (!forOk) warnings.push(`FOR ${p.strength} exigida: −2 no acerto, −2 m, +1 PE por movimento e sem propriedades benéficas (9.7).`);
    if (!profOk) warnings.push('Sem proficiência de armadura: −2 m e +1 PE por movimento, sem duplicar penalidade equivalente (9.3).');
  } else if (p.category === 'Escudos') {
    if (!forOk) warnings.push(`FOR ${p.strength} exigida: sem benefícios defensivos nem ofensivos (9.8).`);
    if (!profOk) warnings.push('Sem proficiência em Escudos: sem CA, Defesa Total ou Aparar (9.3).');
  } else if (p.damage) {
    if (!forOk) warnings.push(`FOR ${p.strength} exigida para o ataque convencional.`);
    if (!profOk) warnings.push(`Sem proficiência em ${p.proficiency}: −3 no acerto e sem propriedades de treinamento (9.3).`);
  }
  return warnings;
}
export const qualityTone:Record<Item['quality'],string>={Mundana:'text-muted-foreground',Ferro:'text-foreground',Mágica:'text-primary',Aura:'text-term-warn',Ego:'text-term-ok'};
export function ItemIntegrity({item}:{item:Item}){return item.profile.pv>0?<div className="mt-3 space-y-2"><p className="font-mono text-xs text-muted-foreground">PV {item.pv}/{item.profile.pv} · DUR {item.dur}/{item.profile.dur} · RDE {item.profile.rde}</p><progress aria-label={`DUR de ${item.profile.name}`} className="resource-bar resource-pe" value={item.dur} max={Math.max(1,item.profile.dur)}/><p className="text-xs text-muted-foreground">{itemState(item)}</p></div>:null;}
export function SheetInventory({equippedOnly=false}:{equippedOnly?:boolean}){
 const {sheet,combat,editable,busy,act}=useSheetWorkspace();const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[quality,setQuality]=useState(''),[material,setMaterial]=useState(''),[condition,setCondition]=useState(''),[equipped,setEquipped]=useState(''),[sort,setSort]=useState('name');
 const [catalogOpen,setCatalogOpen]=useState(false),[catalogSearch,setCatalogSearch]=useState(''),[catalogCategory,setCatalogCategory]=useState(''),[chosen,setChosen]=useState(''),[chosenQuality,setChosenQuality]=useState<Item['quality']>('Ferro'),[chosenMaterial,setChosenMaterial]=useState(''),[qty,setQty]=useState(1),[reason,setReason]=useState(''),[page,setPage]=useState(0),[chosenProps,setChosenProps]=useState<string[]>([]),[upgradeProps,setUpgradeProps]=useState<string[]>([]);
 const [transferTarget,setTransferTarget]=useState<Item|null>(null),[customOpen,setCustomOpen]=useState(false);
 const [acquisition,setAcquisition]=useState<'buy'|'grant'>('buy'),[walletDraft,setWalletDraft]=useState<CoinCounts|null>(null),[walletReason,setWalletReason]=useState('');
 const [dialog,setDialog]=useState<{item:Item;mode:string}|null>(null),[slot,setSlot]=useState('Mão direita'),[amount,setAmount]=useState(1),[component,setComponent]=useState(''),[minutes,setMinutes]=useState(10),[tools,setTools]=useState(false),[installation,setInstallation]=useState(false),[target,setTarget]=useState(''),[activation,setActivation]=useState(''),[ammo,setAmmo]=useState(''),[distance,setDistance]=useState(0),[cover,setCover]=useState<'none'|'partial'|'total'>('none'),[targetVigor,setTargetVigor]=useState(''),[adjacentTarget,setAdjacentTarget]=useState(false),[thrown,setThrown]=useState(false),[versatile,setVersatile]=useState(false),[targetStrength,setTargetStrength]=useState(''),[targetAgility,setTargetAgility]=useState(''),[defenderAttribute,setDefenderAttribute]=useState<'FOR'|'AGI'>('FOR'),[sizeCompatible,setSizeCompatible]=useState(false);
 const categories=[...new Set(listedCatalogModels.map(m=>m.category))];const visible=useMemo(()=>combat.items.filter(i=>(!equippedOnly||i.slot)&&i.profile.name.toLowerCase().includes(search.toLowerCase())&&(!category||i.profile.category===category)&&(!quality||i.quality===quality)&&(!material||i.material===material)&&(!condition||itemState(i)===condition)&&(!equipped||(equipped==='yes'?!!i.slot:!i.slot))).sort((a,b)=>sort==='quantity'?b.quantity-a.quantity:a.profile.name.localeCompare(b.profile.name)),[combat.items,equippedOnly,search,category,quality,material,condition,equipped,sort]);
 const catalogue=listedCatalogModels.filter(m=>(m.name+' '+m.category+' '+m.group).toLowerCase().includes(catalogSearch.toLowerCase())&&(!catalogCategory||m.category===catalogCategory));const model=listedCatalogModels.find(m=>m.id===chosen);let profile=null;let profileError='';try{profile=model?modelProfile(model,chosenQuality,chosenMaterial,chosenProps):null;}catch(e){profileError=e instanceof Error?e.message:String(e);try{profile=model?modelProfile(model,chosenQuality):null;}catch{profile=null;}}
 const toggleProp=(list:string[],setList:(v:string[])=>void,name:string,on:boolean)=>setList(on?[...list,name]:list.filter(x=>x!==name));
 const propertyPicker=(options:string[],selected:string[],setSelected:(v:string[])=>void,label:string)=>{const equipment=options.filter(name=>!strengtheningProperties.some(p=>p.name===name));const strengthening=options.filter(name=>strengtheningProperties.some(p=>p.name===name));const group=(title:string,names:string[])=>names.length?<fieldset className="mt-2"><legend className="text-xs text-muted-foreground">{title}</legend><div className="mt-1 flex flex-wrap gap-2">{names.map(name=><label key={name} className="flex items-center gap-1 text-xs"><Checkbox aria-label={`${label}: ${name}`} checked={selected.includes(name)} onCheckedChange={v=>toggleProp(selected,setSelected,name,v===true)}/>{name}</label>)}</div></fieldset>:null;return <div>{group('Propriedades de equipamento (9.3/9.8.8)',equipment)}{group('Propriedades de fortalecimento (9.9)',strengthening)}</div>;};
 function open(item:Item,mode:string){setDialog({item,mode});setUpgradeProps([]);setSlot(item.profile.slot||'Mão direita');setAmount(1);setReason('');setComponent('');setMinutes(mode==='upgrade'?240:10);setTools(false);setInstallation(false);setTarget('');setActivation('');setAmmo('');setDistance(0);setCover('none');setTargetVigor('');setAdjacentTarget(false);setThrown(item.profile.category==='Armas à distância'&&hasPropertyName(item,'Arremessável')&&!item.profile.ammunition);setVersatile(false);setTargetStrength('');setTargetAgility('');setDefenderAttribute('FOR');setSizeCompatible(false);}
 async function submit(){if(!dialog)return;const i=dialog.item;const mode=dialog.mode;const followUpKind=['Ceifadora','Disparo Rápido','Transfixante'].includes(activation);const success=await act({targetVigor:activation==='Glacial'&&targetVigor!==''?Number(targetVigor):null,adjacentTarget, thrown,versatileTwoHands:versatile,followUp:followUpKind,targetStrength:targetStrength===''?null:Number(targetStrength),targetAgility:targetAgility===''?null:Number(targetAgility),defenderAttribute,sizeCompatible,chosenProperties:mode==='upgrade'?upgradeProps:[],kind:mode==='equip'?'equip':mode==='attack'?'attack':mode==='consume'?'consume':mode==='split'?'split':mode==='damage'?'damage-item':mode==='repair'?'repair':mode==='upgrade'?'upgrade':mode==='reload'?'reload':'remove',itemId:i.id,slot,amount,reason,componentId:component,minutes,tools,installation,resource:slot==='pv'?'pv':'pe',target:target===''?null:Number(target),activation,ammunitionId:ammo,distance,cover} as AttackActionInput);if(success)setDialog(null);}
 const controls=<><Input aria-label="Pesquisar inventário" placeholder="Pesquisar itens" value={search} onChange={e=>setSearch(e.target.value)}/><select className="system-select" aria-label="Categoria do inventário" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas as categorias</option>{categories.map(c=><option key={c}>{c}</option>)}</select><select className="system-select" aria-label="Qualidade do inventário" value={quality} onChange={e=>setQuality(e.target.value)}><option value="">Todas as qualidades</option>{qualities.map(c=><option key={c}>{c}</option>)}</select><select className="system-select" aria-label="Material do inventário" value={material} onChange={e=>setMaterial(e.target.value)}><option value="">Todos os materiais</option>{[...new Set(combat.items.map(i=>i.material).filter(Boolean))].map(c=><option key={c}>{c}</option>)}</select><select className="system-select" aria-label="Estado do inventário" value={condition} onChange={e=>setCondition(e.target.value)}><option value="">Todos os estados</option>{['Íntegro','Desgastado','Danificado','Destruído'].map(c=><option key={c}>{c}</option>)}</select><select className="system-select" aria-label="Itens equipados" value={equipped} onChange={e=>setEquipped(e.target.value)}><option value="">Equipados e guardados</option><option value="yes">Equipados</option><option value="no">Guardados</option></select><select className="system-select" aria-label="Ordenação do inventário" value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Por nome</option><option value="quantity">Por quantidade</option></select></>;
 const wallet=combat.wallet;const walletCoins=walletDraft??wallet?.coins??null;
 return <section><header className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-xl text-primary">{equippedOnly?<Shield size={20}/>:<Package size={20}/>} {equippedOnly?'EQUIPAMENTOS':'INVENTÁRIO'}</h2>{editable&&!equippedOnly&&<span className="flex flex-wrap gap-2">{combat.admin&&<Button variant="outline" disabled={busy} onClick={()=>setCustomOpen(true)}><Sparkles size={16}/>Item do Mestre</Button>}<Button variant="outline" disabled={busy} onClick={()=>{setCatalogOpen(true);setChosen('');setChosenProps([]);setChosenMaterial('');}}><Plus size={16}/>Adicionar item</Button></span>}</header>
 {!equippedOnly&&<div className="mb-7 border-y border-border py-4">
  <h3 className="mb-1 text-sm text-primary">CARTEIRA · moedas de Nagan (9.17)</h3>
  {combat.walletUnavailable||!wallet||!walletCoins?<p className="text-sm text-term-warn">Carteira indisponível até a migração 0011 ser aplicada.</p>:<>
   <p className="mb-4 text-xs text-muted-foreground">1 LI = 10 NR · 1 SL = 10 LI = 100 NR · 1 LU = 100 SL = 10.000 NR{wallet.initialState==='legacy_unverified'?' · saldo inicial migrado do dinheiro de criação, a confirmar pelo mestre':''}</p>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{coinDefinitions.map(coin=><div key={coin.code} className="border-b border-border pb-3">
    <p className="text-sm">{coin.name} <span className="font-mono text-primary">{coin.symbol}</span></p>
    <p className="mb-2 text-xs text-muted-foreground">{coin.material} · {formatTotalNr(coin.valueNr)} cada</p>
    <div className="flex items-center gap-2">
     <Button size="icon" variant="ghost" aria-label={`Diminuir ${coin.name}`} disabled={!editable||busy||walletCoins[coin.code]===0} onClick={()=>setWalletDraft({...walletCoins,[coin.code]:Math.max(0,walletCoins[coin.code]-1)})}>−</Button>
     <Input type="number" min={0} aria-label={`Quantidade de ${coin.name}`} disabled={!editable||busy} value={walletCoins[coin.code]} onChange={e=>setWalletDraft({...walletCoins,[coin.code]:Math.max(0,Math.floor(Number(e.target.value)||0))})}/>
     <Button size="icon" variant="ghost" aria-label={`Aumentar ${coin.name}`} disabled={!editable||busy} onClick={()=>setWalletDraft({...walletCoins,[coin.code]:walletCoins[coin.code]+1})}>+</Button>
    </div>
   </div>)}</div>
   <p className="mt-4 font-mono text-sm text-primary">Total: {formatCoins(walletCoins)} = {formatTotalNr(totalNr(walletCoins))}</p>
   {editable&&walletDraft&&<div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
    <Input aria-label="Motivo da alteração da carteira" placeholder={combat.admin?"Motivo da alteração (opcional)":"Motivo da alteração (obrigatório)"} value={walletReason} onChange={e=>setWalletReason(e.target.value)}/>
    <Button variant="outline" disabled={busy} onClick={()=>{setWalletDraft(null);setWalletReason('');}}>Cancelar</Button>
    <Button disabled={busy||(!combat.admin&&!walletReason.trim())} onClick={async()=>{if(await act({kind:'money',coins:walletDraft,reason:walletReason})){setWalletDraft(null);setWalletReason('');}}}>Salvar carteira</Button>
   </div>}
  </>}
 </div>}
 {equippedOnly&&<><p className="mb-5 text-sm text-primary">Vinculações mágicas: {combat.items.filter(i=>i.bound).length}/4</p><div className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{slots.map(s=>{const item=combat.items.find(i=>i.slot===s);return <div key={s} className="min-h-20 border-b border-border py-3"><p className="text-xs text-muted-foreground">{s}</p><p className="mt-2 break-words text-sm">{item?.profile.name??'—'}</p></div>;})}</div></>}
 {!equippedOnly&&<div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{controls}</div>}
 {!visible.length?<p className="border-y border-border py-8 text-sm text-muted-foreground">{equippedOnly?'Nenhum equipamento em uso.':'Nenhum item encontrado.'}</p>:<div className="grid gap-4 lg:grid-cols-2">{visible.map(i=><article key={i.id} className="min-w-0 rounded-sm border border-border bg-card p-5"><header className="flex items-start justify-between gap-3"><div className="min-w-0"><p className={`mb-1 text-xs ${qualityTone[i.quality]}`}>{i.quality} · {i.material||'Composição original'}{i.profile.custom?' · Item do Mestre':''}{i.profile.entityId?' · Entidade especial':''}</p><h3 className="break-words text-lg">{i.profile.name}</h3><p className="mt-1 text-xs text-muted-foreground">{i.profile.category} · {i.slot||'Guardado'} {i.bound?'· Vinculado':''}</p></div><span className="shrink-0 font-mono text-sm text-primary">×{i.quantity}</span></header>{i.profile.damage&&<p className="mt-3 font-mono text-sm text-primary">{i.profile.damage} {i.profile.damageType} · {i.profile.critical}–20 ×{i.profile.multiplier} · {i.profile.range} m</p>}{i.profile.ca>0&&<p className="mt-3 text-sm text-primary">CA +{i.profile.ca} · RD físico {i.profile.rdPhysical} · RD energético {i.profile.rdEnergy}</p>}<ItemIntegrity item={i}/>{i.profile.provisional&&<p className="mt-2 text-xs text-term-warn">Perfil provisório · Cap. 9.5</p>}{i.profile.auraProperty&&<p className="mt-2 text-xs text-term-warn">Propriedade de Aura: {i.profile.auraProperty}</p>}{i.profile.materialEffect&&<p className="mt-2 text-xs text-muted-foreground">Material ({i.material||'composição'}): {i.profile.materialEffect}{i.profile.materialManual?' · efeito narrativo/manual, sem cobrança automática':''}</p>}{i.thrown&&<p className="mt-2 text-xs text-term-warn">Arremessada — fora da mão até recuperar quando acessível (9.6).</p>}{i.occupied&&<p className="mt-2 text-xs text-term-warn">Ocupada contendo o alvo (Enredante).</p>}{requirementWarnings(i,permanent(sheet,'FOR'),[...sheet.proficiencies,...(sheet.progression?.proficiencies??[])]).map(w=><p key={w} className="mt-2 text-xs text-term-warn">{w}</p>)}<details className="mt-3 text-xs"><summary className="cursor-pointer text-primary">Propriedades e fonte</summary><p className="mt-3 whitespace-pre-wrap leading-relaxed text-muted-foreground">{i.profile.description}</p>{i.profile.properties.map(p=><p key={p} className="mt-2 text-muted-foreground"><span className="text-foreground">{p}: </span>{propertyStatusOf(p)==='manual'?<span className="text-term-warn">efeito manual/pendente — resolver com o mestre · </span>:<span className="text-term-ok">automatizada · </span>}{strengtheningProperties.some(x=>x.name===p)?'fortalecimento (9.9) · ':'equipamento · '}{i.profile.chosenProperties?.includes(p)?'escolhida · ':''}{allProperties.find(x=>x.name===p)?.description??p}</p>)}</details>
 {editable&&<div className="mt-4 flex flex-wrap gap-2">{i.thrown&&<Button size="sm" disabled={busy} onClick={()=>void act({kind:'recover-thrown',itemId:i.id,adjacentTarget:true})}>Recuperar (acessível)</Button>}{i.occupied&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void act({kind:'release',itemId:i.id,reason:'alvo liberado/escapou'})}>Liberar alvo</Button>}{i.slot?<Button variant="outline" size="sm" disabled={busy} onClick={()=>void act({kind:'unequip',itemId:i.id})}><Unlink size={14}/>Desequipar</Button>:i.profile.slot||i.profile.damage?<Button variant="outline" size="sm" disabled={busy} onClick={()=>open(i,'equip')}><Link2 size={14}/>Equipar</Button>:null}{i.slot&&i.profile.damage&&<Button size="sm" disabled={busy} onClick={()=>open(i,'attack')}><Swords size={15}/>ROLA ATAQUE</Button>}{i.profile.capacity>0&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>open(i,'reload')}>Recarga {i.loaded}/{i.profile.capacity}{loadedAmmunitionName(i)?` · ${loadedAmmunitionName(i)}`:''}</Button>}{i.quality==='Mágica'&&i.profile.category==='Acessórios'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void act({kind:'bind',itemId:i.id,minutes:10})}><Link2 size={14}/>{i.bound?'Desvincular':'Vincular · 10 min'}</Button>}{i.profile.category==='Consumíveis'&&<Button size="sm" disabled={busy} onClick={()=>open(i,'consume')}>Usar</Button>}{i.profile.pv>0&&<><Button size="icon" variant="ghost" title="Dano estrutural" aria-label={`Dano estrutural de ${i.profile.name}`} disabled={busy} onClick={()=>open(i,'damage')}><Shield size={14}/></Button><Button size="icon" variant="ghost" title="Reparar" aria-label={`Reparar ${i.profile.name}`} disabled={busy} onClick={()=>open(i,'repair')}><Hammer size={14}/></Button>{['Mundana','Ferro'].includes(i.quality)&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>open(i,'upgrade')}>Aprimorar</Button>}</>}{i.quantity>1&&<Button size="icon" variant="ghost" title="Dividir pilha" aria-label={`Dividir ${i.profile.name}`} disabled={busy} onClick={()=>open(i,'split')}><Scissors size={14}/></Button>}{!i.profile.entityId&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>setTransferTarget(i)}><ArrowLeftRight size={14}/>Transferir</Button>}<Button size="icon" variant="ghost" title="Remover item" aria-label={`Remover item ${i.profile.name}`} disabled={busy||!!i.slot} onClick={()=>open(i,'remove')}><Trash2 size={14}/></Button></div>}</article>)}</div>}
 <Dialog open={catalogOpen} onOpenChange={setCatalogOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>Catálogo de Nagan</DialogTitle><DialogDescription>Livro 0.19 · {listedCatalogModels.length} modelos catalogados (Aura e Ego não são catalogados: cadastro pelo mestre)</DialogDescription></DialogHeader><div className="grid gap-3 sm:grid-cols-2"><Input aria-label="Pesquisar catálogo" placeholder="Pesquisar catálogo" value={catalogSearch} onChange={e=>{setCatalogSearch(e.target.value);setPage(0);}}/><select className="system-select" aria-label="Categoria do catálogo" value={catalogCategory} onChange={e=>{setCatalogCategory(e.target.value);setPage(0);}}><option value="">Todas as categorias</option>{categories.map(c=><option key={c}>{c}</option>)}</select></div><div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">{catalogue.slice(page*20,page*20+20).map(m=><Button key={m.id} variant={chosen===m.id?'secondary':'outline'} className="h-auto justify-start whitespace-normal text-left" onClick={()=>{setChosen(m.id);setChosenProps([]);const q=qualities.find(q=>q===m.quality);setChosenQuality(q??'Ferro');}}><span className="min-w-0"><span className="block">{m.name}</span><span className="text-xs text-muted-foreground">{m.category} · {m.quality} · Cap. {m.section}</span></span></Button>)}</div><div className="flex items-center justify-between"><Button variant="ghost" disabled={page===0} onClick={()=>setPage(page-1)}>Anterior</Button><span className="text-xs text-muted-foreground">{catalogue.length} resultados · {page+1}/{Math.max(1,Math.ceil(catalogue.length/20))}</span><Button variant="ghost" disabled={(page+1)*20>=catalogue.length} onClick={()=>setPage(page+1)}>Próxima</Button></div>{profileError&&<p className="text-sm text-term-warn">{profileError}</p>}{profile&&<><p className="whitespace-pre-wrap text-xs text-muted-foreground">{profile.description}</p><div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">Qualidade<select className="system-select mt-2 w-full" aria-label="Qualidade do novo item" value={chosenQuality} onChange={e=>{const q=qualities.find(q=>q===e.target.value);if(q){setChosenQuality(q);setChosenProps([]);}}}>{qualities.filter(q=>q!=='Aura'&&q!=='Ego').map(q=><option key={q}>{q}</option>)}</select></label><label className="text-sm">Material (21 do livro, 9.4)<select className="system-select mt-2 w-full" aria-label="Material do novo item" value={chosenMaterial} onChange={e=>setChosenMaterial(e.target.value)}><option value="">Composição original</option>{(['convencional','mágico','lendário'] as const).map(tier=><optgroup key={tier} label={tier}>{catalog.materials.filter(m=>m.tier===tier).map(m=><option key={m.id}>{m.name}</option>)}</optgroup>)}</select></label><label className="text-sm">Quantidade<Input type="number" aria-label="Quantidade do novo item" min={1} max={100} value={qty} onChange={e=>setQty(Number(e.target.value))}/></label></div><label className="text-sm">Origem da aquisição{combat.admin?' (opcional)':''}<Input aria-label="Origem da aquisição" value={reason} onChange={e=>setReason(e.target.value)}/></label>{model&&<div className="text-sm"><p>Propriedades escolhidas (dentro do teto de {chosenQuality}: até {qualityLimits[chosenQuality].special} especiais, {qualityLimits[chosenQuality].supernatural} sobrenaturais/fortalecimento, {qualityLimits[chosenQuality].composition} de material especial; naturais do modelo não ocupam espaço)</p>{propertyPicker(choosableProperties(model,chosenQuality,modelProfile(model,chosenQuality).properties),chosenProps,setChosenProps,'Propriedade do novo item')}</div>}<p className="text-sm text-primary">{profile.damage} · PV {profile.pv} · DUR {profile.dur} · RDE {profile.rde} · {profile.price===null?'sem preço fechado':formatTotalNr(priceToNr(profile.price)??0)} · especiais {countProperties(profile.properties,profile.category).special}/{qualityLimits[chosenQuality].special} · sobrenaturais {countProperties(profile.properties,profile.category).supernatural}/{qualityLimits[chosenQuality].supernatural}</p>{profile.materialEffect&&<p className="text-xs text-muted-foreground">Efeito do material: {profile.materialEffect}{profile.materialManual?' · narrativo/manual, sem cobrança automática':''}</p>}{<>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="flex items-center gap-2 text-sm"><input type="radio" name="acquisition" aria-label="Comprar descontando da carteira" checked={acquisition==='buy'} onChange={()=>setAcquisition('buy')}/>Comprar (desconta da carteira)</label>
    <label className="flex items-center gap-2 text-sm"><input type="radio" name="acquisition" aria-label="Registrar sem compra" checked={acquisition==='grant'} onChange={()=>setAcquisition('grant')}/>Registrar sem compra (loot/mestre{combat.admin?', origem opcional':', exige origem'})</label>
   </div>
   {acquisition==='buy'&&(()=>{const unitNr=priceToNr(profile.price);const total=unitNr===null?null:unitNr*qty;const balance=combat.wallet?totalNr(combat.wallet.coins):null;const after=combat.wallet&&total!==null&&balance!==null&&balance>=total?payCoins(combat.wallet.coins,total):null;return <p className="text-sm text-primary">{total===null?'Sem preço fechado no livro: compra indisponível; registre sem compra com origem.':chosenQuality==='Mágica'?'Qualidade Mágica sem preço fechado de loja: feche com o mestre e registre sem compra, ajustando a carteira.':chosenProps.length?'Propriedades escolhidas têm valor próprio: feche com o mestre e registre sem compra.':balance===null?'Carteira indisponível (migração 0011 pendente).':`Preço total ${formatTotalNr(total)} · saldo ${formatTotalNr(balance)}${after?` · após a compra ${formatCoins(after)} = ${formatTotalNr(totalNr(after))}`:' · saldo insuficiente'}`}</p>;})()}
   <Button disabled={busy||!chosen||!!profileError||(acquisition==='grant'&&!combat.admin&&!reason.trim())} onClick={async()=>{if(await act({kind:'add',modelId:chosen,quality:chosenQuality,material:chosenMaterial,amount:qty,reason,chosenProperties:chosenProps,acquisition}))setCatalogOpen(false);}}><Plus size={16}/>{acquisition==='buy'?'Confirmar compra':'Registrar aquisição sem compra'}</Button>
  </>}</>}</DialogContent></Dialog>
 <Dialog open={!!dialog} onOpenChange={v=>{if(!v)setDialog(null);}}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{dialog?.mode==='attack'?'ROLA ATAQUE':dialog?.mode==='equip'?'Equipar':dialog?.mode==='consume'?'Usar consumível':dialog?.mode==='split'?'Dividir pilha':dialog?.mode==='damage'?'Dano estrutural':dialog?.mode==='repair'?'Reparar':dialog?.mode==='upgrade'?'Aprimorar':dialog?.mode==='reload'?'Recarregar':'Remover item'}</DialogTitle><DialogDescription>{dialog?.item.profile.name}</DialogDescription></DialogHeader>{dialog&&<><p className="whitespace-pre-wrap text-xs text-muted-foreground">{dialog.item.profile.description}</p>{dialog.mode==='equip'&&<label className="text-sm">Espaço<select className="system-select mt-2 w-full" aria-label="Espaço de equipamento" value={slot} onChange={e=>setSlot(e.target.value)}>{slots.map(s=><option key={s}>{s}</option>)}</select></label>}{['remove','split','damage'].includes(dialog.mode)&&<label className="text-sm">Quantidade<Input aria-label="Quantidade da operação" type="number" min={1} value={amount} onChange={e=>setAmount(Number(e.target.value))}/></label>}{dialog.mode==='attack'&&dialog.item.profile.capacity>0&&<p className="text-sm text-muted-foreground">Munição carregada: {loadedAmmunitionName(dialog.item)||dialog.item.profile.ammunition} · {dialog.item.loaded}/{dialog.item.profile.capacity} (troque pela Recarga)</p>}{['attack','reload'].includes(dialog.mode)&&dialog.item.profile.ammunition&&(dialog.mode==='reload'||!dialog.item.profile.capacity)&&<label className="text-sm">Munição<select className="system-select mt-2 w-full" aria-label="Munição do ataque" value={ammo} onChange={e=>setAmmo(e.target.value)}><option value="">Selecionar munição</option>{combat.items.filter(i=>i.profile.name===dialog.item.profile.ammunition||isSpecialAmmunition(i.profile.name)).map(i=><option key={i.id} value={i.id}>{i.profile.name} ×{i.quantity}{isSpecialAmmunition(i.profile.name)?' · especial':''}</option>)}</select></label>}{dialog.mode==='attack'&&<><div className="grid grid-cols-2 gap-3"><label className="text-sm">CA do alvo<Input aria-label="CA do alvo" type="number" min={0} value={target} onChange={e=>setTarget(e.target.value)}/></label><label className="text-sm">Distância em metros<Input type="number" min={0} value={distance} onChange={e=>setDistance(Number(e.target.value))}/></label></div><select className="system-select" aria-label="Propriedade ativada" value={activation} onChange={e=>setActivation(e.target.value)}><option value="">Sem propriedade voluntária</option>{dialog.item.profile.properties.map(p=>p.replace(/ (?:\d+ m|\(\d+\)|(?:\d+)?d\d+)$/,'')).filter((p,index,all)=>all.indexOf(p)===index&&['Precisão','Devastadora','Investida','Condutora','Glacial','Trovejante','Impactante','Gancho','Enredante','Ceifadora','Disparo Rápido','Transfixante'].includes(p)).map(p=><option key={p}>{p}</option>)}</select>{activation==='Glacial'&&<><label className="text-sm">VIG do alvo (obrigatório)<Input aria-label="VIG do alvo" type="number" min={0} value={targetVigor} onChange={e=>setTargetVigor(e.target.value)}/></label><p className="text-xs text-muted-foreground">Glacial: teste oposto do seu INT contra o VIG do alvo; se o alvo falhar, fica Lento. Informe o VIG do alvo para rolar.</p></>}{activation==='Trovejante'&&<><label className="flex items-center gap-2 text-sm"><Checkbox aria-label="Há criatura adjacente ao alvo" checked={adjacentTarget} onCheckedChange={v=>setAdjacentTarget(v===true)}/>Há criatura adjacente ao alvo</label><p className="text-xs text-muted-foreground">Trovejante: informe se há uma criatura adjacente ao alvo (obrigatório declarar; desmarcado = nenhuma criatura adjacente).</p></>}<select className="system-select" aria-label="Cobertura do alvo" value={cover} onChange={e=>{const v=e.target.value;if(v==='none'||v==='partial'||v==='total')setCover(v);}}><option value="none">Sem cobertura</option><option value="partial">Cobertura parcial</option><option value="total">Cobertura total</option></select>
{hasPropertyName(dialog.item,'Arremessável')&&<label className="flex items-center gap-2 text-sm"><Checkbox aria-label="Arremessar a arma" checked={thrown} onCheckedChange={v=>setThrown(v===true)}/>Arremessar (AGI; sai da mão ao confirmar, acerte ou erre)</label>}
{hasPropertyName(dialog.item,'Versátil')&&<label className="flex items-center gap-2 text-sm"><Checkbox aria-label="Versátil com duas mãos" checked={versatile} onCheckedChange={v=>setVersatile(v===true)}/>Versátil com duas mãos (dado indicado no perfil)</label>}
{['Ceifadora','Transfixante'].includes(activation)&&<><label className="flex items-center gap-2 text-sm"><Checkbox aria-label="Alvo do ataque extra declarado" checked={adjacentTarget} onCheckedChange={v=>setAdjacentTarget(v===true)}/>{activation==='Ceifadora'?'Outro alvo adjacente ao original e ao alcance':'Criatura alinhada até 3 m atrás do alvo'}</label><p className="text-xs text-muted-foreground">Ataque extra de 1 PE após o ataque convencional; não encadeia outro ataque extra.</p></>}
{activation==='Disparo Rápido'&&<p className="text-xs text-muted-foreground">Segundo disparo de 1 PE com −2 no acerto, após o ataque convencional; exige munição pronta.</p>}
{activation==='Impactante'&&<label className="text-sm">FOR do alvo (obrigatório)<Input aria-label="FOR do alvo" type="number" min={0} value={targetStrength} onChange={e=>setTargetStrength(e.target.value)}/></label>}
{activation==='Gancho'&&<><label className="text-sm">Atributo do defensor<select className="system-select mt-2 w-full" aria-label="Atributo do defensor" value={defenderAttribute} onChange={e=>setDefenderAttribute(e.target.value==='AGI'?'AGI':'FOR')}><option value="FOR">FOR</option><option value="AGI">AGI</option></select></label>{defenderAttribute==='FOR'?<label className="text-sm">FOR do defensor<Input aria-label="FOR do defensor" type="number" min={0} value={targetStrength} onChange={e=>setTargetStrength(e.target.value)}/></label>:<label className="text-sm">AGI do defensor<Input aria-label="AGI do defensor" type="number" min={0} value={targetAgility} onChange={e=>setTargetAgility(e.target.value)}/></label>}<label className="flex items-center gap-2 text-sm"><Checkbox aria-label="Alvo dentro dos limites de tamanho" checked={sizeCompatible} onCheckedChange={v=>setSizeCompatible(v===true)}/>Alvo dentro dos limites de tamanho do Gancho</label></>}
{activation==='Enredante'&&<><label className="text-sm">AGI do alvo (obrigatório)<Input aria-label="AGI do alvo" type="number" min={0} value={targetAgility} onChange={e=>setTargetAgility(e.target.value)}/></label><p className="text-xs text-muted-foreground">Enredante: 3 PE substituem o ataque; oposto AGI/AGI, sem dano; sucesso deixa Preso e a arma ocupada.</p></>}
</>}{['repair','upgrade'].includes(dialog.mode)&&<><label className="text-sm">Material ou componente<select className="system-select mt-2 w-full" aria-label="Material da reparação" value={component} onChange={e=>setComponent(e.target.value)}><option value="">Selecionar material</option>{combat.items.filter(i=>i.profile.category==='Componentes').map(i=><option key={i.id} value={i.id}>{i.profile.name} ×{i.quantity}</option>)}</select></label>{dialog.mode==='repair'&&<select className="system-select" aria-label="Tipo de reparação" value={slot} onChange={e=>setSlot(e.target.value)}><option value="pe">Manutenção de DUR</option><option value="pv">Restauração de PV</option></select>}{dialog.mode==='upgrade'&&(()=>{const target=dialog.item.quality==='Mundana'?'Ferro':'Mágica';const base=findModel(dialog.item.model_id);return base?<div className="text-sm"><p>Novas propriedades ao aprimorar para {target} (teto: {qualityLimits[target].special} especiais, {qualityLimits[target].supernatural} sobrenaturais/fortalecimento; as do modelo e as já escolhidas contam)</p>{propertyPicker(choosableProperties(base,target,dialog.item.profile.properties),upgradeProps,setUpgradeProps,'Propriedade do aprimoramento')}</div>:null;})()}<label className="text-sm">Minutos de trabalho<Input type="number" min={0} value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label><label className="flex items-center gap-2 text-sm"><Checkbox checked={tools} onCheckedChange={v=>setTools(v===true)}/>Ferramentas compatíveis</label><label className="flex items-center gap-2 text-sm"><Checkbox checked={installation} onCheckedChange={v=>setInstallation(v===true)}/>Instalação adequada</label></>}<label className="text-sm">Motivo / contexto<Input value={reason} onChange={e=>setReason(e.target.value)}/></label><Button disabled={busy||(dialog.mode==='attack'&&activation==='Glacial'&&targetVigor==='')} onClick={()=>void submit()}>{dialog.mode==='attack'?<Swords size={16}/>:null}{dialog.mode==='attack'?'Rolar ataque':'Confirmar'}</Button></>}</DialogContent></Dialog>
 <TransferDialog item={transferTarget} onClose={()=>setTransferTarget(null)}/><CustomItemDialog open={customOpen} onClose={()=>setCustomOpen(false)}/>
 </section>;
}

// Transferência entre personagens (Fase 5): destino entre personagens ativos
// visíveis, quantidade parcial divide a pilha sem duplicar; item equipado ou
// vinculado chega desequipado/desvinculado na mesma ação atômica.
function TransferDialog({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const { id, combat, refresh } = useSheetWorkspace();
  const transfer = useServerFn(transferItem);
  const [dest, setDest] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [working, setWorking] = useState(false);
  if (!item) return null;
  async function submit() {
    if (!item || working) return;
    setWorking(true);
    try {
      const result = await transfer({
        data: {
          originSheetId: id,
          originVersion: combat.version,
          destSheetId: dest,
          itemId: item.id,
          quantity,
          reason,
        },
      });
      await refresh();
      toast.success(result.label);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível transferir.');
    } finally {
      setWorking(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Transferir item</DialogTitle>
          <DialogDescription>
            {item.profile.name} · {item.quality}
            {item.material ? ` · ${item.material}` : ''} · PV {item.pv}/{item.profile.pv} · DUR{' '}
            {item.dur}/{item.profile.dur} — integridade, propriedades e qualidade são preservadas e
            os dois históricos registram a transferência.
          </DialogDescription>
        </DialogHeader>
        <label className="text-sm">
          Personagem destino
          <select
            className="system-select mt-1 w-full"
            aria-label="Personagem destino da transferência"
            value={dest}
            onChange={(e) => setDest(e.target.value)}
          >
            <option value="">Selecionar destino</option>
            {(combat.transferTargets ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}{t.mine ? ' (seu personagem)' : ''}
              </option>
            ))}
          </select>
        </label>
        {(combat.transferTargets ?? []).length === 0 && (
          <p className="text-sm text-term-warn">Nenhum personagem ativo visível para receber o item.</p>
        )}
        <label className="text-sm">
          Quantidade (pilha atual: {item.quantity})
          <Input
            aria-label="Quantidade a transferir"
            type="number"
            min={1}
            max={item.quantity}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
          />
        </label>
        <label className="text-sm">
          Motivo / contexto
          <Input aria-label="Motivo da transferência" value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {(item.slot || item.bound) && (
          <p className="text-sm text-term-warn">
            Item {item.slot ? `equipado em ${item.slot}` : ''}
            {item.slot && item.bound ? ' e ' : ''}
            {item.bound ? 'vinculado' : ''}: será desequipado/desvinculado na mesma ação e chegará
            guardado ao destino.
          </p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            aria-label="Confirmar transferência"
            checked={confirmed}
            onCheckedChange={(v) => setConfirmed(v === true)}
          />
          Confirmo a transferência para o personagem selecionado
        </label>
        <Button disabled={working || !dest || !confirmed || quantity < 1 || quantity > item.quantity} onClick={() => void submit()}>
          <ArrowLeftRight size={16} /> Transferir
        </Button>
      </DialogContent>
    </Dialog>
  );
}

// Item personalizado do Mestre (Fase 5): marcado como customizado, qualidade
// comum, material dos 21 do livro e tetos de propriedades por qualidade.
// Pode ser entregue a este personagem ou só registrado para entrega posterior.
function CustomItemDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { id, combat, refresh } = useSheetWorkspace();
  const create = useServerFn(createCustomItem);
  const [working, setWorking] = useState(false);
  const [existingModelId, setExistingModelId] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Equipamentos gerais');
  const [quality, setQuality] = useState<Item['quality']>('Ferro');
  const [material, setMaterial] = useState('');
  const [description, setDescription] = useState('');
  const [damage, setDamage] = useState('');
  const [pv, setPv] = useState(0);
  const [dur, setDur] = useState(0);
  const [rde, setRde] = useState(0);
  const [properties, setProperties] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [deliver, setDeliver] = useState(true);
  const categories = [...new Set(itemModels.map((m) => m.category))].filter((c) => c !== 'Aura');
  async function submit() {
    if (working) return;
    setWorking(true);
    try {
      const result = await create({
        data: {
          existingModelId,
          name,
          category,
          quality,
          material,
          description,
          damage,
          damageType: '',
          critical: 20,
          multiplier: 2,
          range: 0,
          pv,
          dur,
          rde,
          ca: 0,
          rdPhysical: 0,
          rdEnergy: 0,
          slot: '',
          proficiency: '',
          properties: properties.split(',').map((p) => p.trim()).filter(Boolean),
          bonusStat: '',
          bonusValue: 0,
          quantity,
          deliverSheetId: deliver ? id : null,
          reason: '',
        } as never,
      });
      await refresh();
      toast.success(result.label);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível criar o item do Mestre.');
    } finally {
      setWorking(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Item personalizado do Mestre</DialogTitle>
          <DialogDescription>
            Marcado como item do Mestre, fora do catálogo/loja do jogador. Aura/Ego usam o cadastro
            de entidade especial.
          </DialogDescription>
        </DialogHeader>
        {(combat.customModels ?? []).length > 0 && (
          <label className="text-sm">
            Entregar modelo já registrado
            <select
              className="system-select mt-1 w-full"
              aria-label="Modelo do Mestre registrado"
              value={existingModelId}
              onChange={(e) => setExistingModelId(e.target.value)}
            >
              <option value="">Criar novo item personalizado</option>
              {(combat.customModels ?? []).map((m) => (
                <option key={m.id} value={m.id}>{m.name} · {m.category}</option>
              ))}
            </select>
          </label>
        )}
        {!existingModelId && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Nome
              <Input aria-label="Nome do item do Mestre" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="text-sm">
              Categoria
              <select className="system-select mt-1 w-full" aria-label="Categoria do item do Mestre" value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Qualidade
              <select
                className="system-select mt-1 w-full"
                aria-label="Qualidade do item do Mestre"
                value={quality}
                onChange={(e) => setQuality(e.target.value as Item['quality'])}
              >
                {['Mundana', 'Ferro', 'Mágica'].map((q) => (
                  <option key={q} value={q}>{q}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Material (21 do livro, 9.4)
              <select className="system-select mt-1 w-full" aria-label="Material do item do Mestre" value={material} onChange={(e) => setMaterial(e.target.value)}>
                <option value="">Composição original</option>
                {(['convencional', 'mágico', 'lendário'] as const).map((tier) => (
                  <optgroup key={tier} label={tier}>
                    {catalog.materials.filter((m) => m.tier === tier).map((m) => (
                      <option key={m.id} value={m.name}>{m.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Dano (opcional, ex.: d8)
              <Input aria-label="Dano do item do Mestre" className="mt-1" value={damage} onChange={(e) => setDamage(e.target.value)} />
            </label>
            <label className="text-sm">
              PV / DUR / RDE
              <span className="mt-1 grid grid-cols-3 gap-2">
                <Input aria-label="PV do item do Mestre" type="number" min={0} value={pv} onChange={(e) => setPv(Number(e.target.value))} />
                <Input aria-label="DUR do item do Mestre" type="number" min={0} value={dur} onChange={(e) => setDur(Number(e.target.value))} />
                <Input aria-label="RDE do item do Mestre" type="number" min={0} value={rde} onChange={(e) => setRde(Number(e.target.value))} />
              </span>
            </label>
            <label className="text-sm sm:col-span-2">
              Propriedades do livro (separadas por vírgula, dentro do teto da qualidade)
              <Input aria-label="Propriedades do item do Mestre" className="mt-1" value={properties} onChange={(e) => setProperties(e.target.value)} />
            </label>
            <label className="text-sm sm:col-span-2">
              Descrição / efeito
              <Input aria-label="Descrição do item do Mestre" className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Quantidade
            <Input aria-label="Quantidade do item do Mestre" type="number" min={1} max={100} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox aria-label="Entregar a este personagem" checked={deliver} onCheckedChange={(v) => setDeliver(v === true)} />
            Entregar a este personagem (senão, só registra o modelo)
          </label>
        </div>
        <Button disabled={working || (!existingModelId && !name.trim())} onClick={() => void submit()}>
          <Sparkles size={16} /> {deliver ? 'Criar e entregar' : 'Registrar modelo'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

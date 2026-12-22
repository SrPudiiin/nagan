import { attributes,permanent,resourceTotals,normalizeResources,skills,isEgo,type Sheet } from './rules';
import { combatStateSchema,type CombatState,type Item,type Bonus,type SheetAction } from './combat-model';
import { itemModels,modelProfile,createItem,itemState,legacyNames,inferredProperties,findModel,resolveModelId,packQuantity } from './item-catalog';
import { equipment } from './equipment';
import { rollDice } from './dice';
import { coinCountsSchema,totalNr,payCoins,priceToNr,formatCoins,formatTotalNr,type CoinCounts } from './money';
import { intelligenceMinimum } from './progression-model';
import { techniqueUse } from './techniques-use';
import type { AbilityParams } from './power-model';
export const skillGrades=['Destreinado','Treinado','Experiente','Expert'];
// Munições especiais do livro 9.6: qualquer arma com munição convencional aceita uma destas.
export const specialAmmunition=['Perfurante','Serrilhada','Impacto','Incendiária','Silvante','Condutora','Corda','Marcação'] as const;
export function ammunitionCompatible(profile:{ammunition:string},ammoName:string){
 return Boolean(profile.ammunition)&&(ammoName===profile.ammunition||(specialAmmunition as readonly string[]).includes(ammoName));
}
// Propriedades com efeito mecânico automatizado no backend. As demais são texto/manual:
// ativação voluntária fora da lista permitida é rejeitada sem cobrar custo (resolução com o mestre).
export const automatedProperties=['Leve','Pesada','Versátil','Duas Mãos','Acrobática','Alcance','Arremessável','Ocultável','Poderosa','Brutal','Penetrante','Letal','Demolidora','Veloz','Devastadora','Investida','Ceifadora','Impactante','Desequilibrante','Desarmante','Gancho','Enredante','Aparar','Guarda Total','Ancorada','Interposição','Baluarte','Reforçada','Precisão','Disparo Rápido','Recarga','Repetidora','Transfixante','Flexível','Silenciosa','Amortecedora','Isolante','Articulada','Espinhosa','Incômoda','Ígnea','Glacial','Trovejante','Retorno','Condutora','Absorvente','Autorrestauradora','Espiritual','Repulsora','Absorção de Impacto','Fortificação','Retaliação','Exótica','Vitalidade','Vigor Espiritual','Fôlego','Mobilidade','Proteção Física','Proteção Espiritual','Precisão Espiritual','Concentração','Recuperação','Percepção Espiritual'];
// Continuam manuais com justificativa: Guarda Aprimorada depende da Defesa
// Ativa universal (decisão pendente, não implementada) e Revestida está em
// revisão no livro (9.7). Ativação voluntária fora das permitidas é rejeitada
// sem cobrar custo — nunca se cobra sem efeito.
export const manualProperties=['Guarda Aprimorada','Revestida'];
export function propertyStatus(name:string):'automatizada'|'manual'{
 const base=name.replace(/ (?:\d+ m|\(\d+\)|(?:\d+)?d\d+)$/,'');
 return automatedProperties.includes(base)?'automatizada':'manual';
}
// Nome de propriedade no perfil pode trazer sufixo do livro ('Arremessável 8 m',
// 'Versátil d12', 'Repetidora (4)'); snapshots antigos de mágicos/acessórios
// podem não ter a propriedade inferida do texto de Efeito.
export function hasProperty(item:Item,name:string){
 return item.profile.properties.some(p=>p===name||p.startsWith(`${name} `))
  ||inferredProperties(item.profile.description).includes(name);
}
export function thrownRangeOf(item:Item){
 if(item.profile.thrownRange)return item.profile.thrownRange;
 const suffix=item.profile.properties.find(p=>p.startsWith('Arremessável '));
 const parsed=Number(suffix?.match(/(\d+) m/)?.[1]??0);
 return parsed||item.profile.range;
}
export function versatileDamageOf(item:Item){
 if(item.profile.versatileDamage)return item.profile.versatileDamage;
 const suffix=item.profile.properties.find(p=>p.startsWith('Versátil '));
 return suffix?.match(/Versátil ((?:\d+)?d\d+)/)?.[1]??'';
}
export function sumBonuses(bonuses:Bonus[],stat:string){const groups=new Map<string,number>();for(const b of bonuses.filter(b=>b.stat===stat)){const prev=groups.get(b.group);groups.set(b.group,prev===undefined?b.value:Math.max(prev,b.value));}return [...groups.values()].reduce((n,v)=>n+v,0);}
export function functional(item:Item){return item.profile.pv===0||item.pv>0;}
// thrown/occupied não são colunas de player_item_instances (sem migração nesta
// frente): persistem espelhados no combat_state jsonb e são reaplicados aqui.
export function applyItemFlags(items:Item[],state:CombatState):Item[]{
 return items.map(i=>({...i,
  thrown:i.thrown||state.thrownItems.includes(i.id),
  occupied:i.occupied||state.occupiedItems.includes(i.id)}));
}
export function trained(sheet:Sheet,prof:string){return sheet.proficiencies.includes(prof)||Boolean(sheet.progression?.proficiencies.includes(prof));}
export const strengthOk=(sheet:Sheet,item:Item)=>!item.profile.strength||permanent(sheet,'FOR')>=item.profile.strength;
export const proficiencyOk=(sheet:Sheet,item:Item)=>!item.profile.proficiency||trained(sheet,item.profile.proficiency);
// Requisitos e penalidades exatamente como o livro define (9.3/9.7/9.8).
// Nada é inventado: onde o livro só impõe requisito, a penalidade listada é a dele.
export function requirementStatus(sheet:Sheet,item:Item){
 const p=item.profile,forOk=strengthOk(sheet,item),profOk=proficiencyOk(sheet,item);
 const penalties:string[]=[];
 if(p.slot==='Armadura'||p.category==='Armaduras'){
  if(!forOk)penalties.push('FOR insuficiente (9.7): −2 no acerto, −2 m de deslocamento, +1 PE por movimento convencional e sem propriedades benéficas.');
  if(!profOk)penalties.push('Sem proficiência de armadura (9.3): −2 m de deslocamento e +1 PE por movimento convencional (não duplica a penalidade equivalente de FOR).');
 }else if(p.category==='Escudos'){
  if(!forOk)penalties.push('FOR insuficiente (9.8): sem benefícios defensivos nem ofensivos do escudo.');
  if(!profOk)penalties.push('Sem proficiência em Escudos (9.3): sem bônus de CA, Defesa Total ou Aparar.');
 }else if(p.damage){
  if(!forOk)penalties.push(`FOR insuficiente: ataque convencional impedido (exige FOR ${p.strength}).`);
  if(!profOk)penalties.push('Sem proficiência (9.3): −3 no acerto e sem propriedades que exigem treinamento.');
 }
 return {strengthRequired:p.strength,strengthOk:forOk,proficiency:p.proficiency,proficiencyOk:profOk,penalties};
}
// Propriedade utilizável agora: arma sem proficiência perde as especiais (9.3);
// armadura sem FOR perde as benéficas (9.7); escudo sem FOR/proficiência perde
// os benefícios (9.8). Características naturais de empunhadura permanecem.
export function usableProperty(sheet:Sheet,item:Item,name:string){
 if(!hasProperty(item,name))return false;
 const p=item.profile;
 if(p.category==='Armaduras')return strengthOk(sheet,item);
 if(p.category==='Escudos')return strengthOk(sheet,item)&&proficiencyOk(sheet,item);
 if(p.natural.some(n=>n===name||n.startsWith(`${name} `)))return true;
 return proficiencyOk(sheet,item);
}
// Fortalecimento (9.9) e propriedades passivas equivalentes: bônus por tipo,
// maior prevalece entre fontes equivalentes (acessório x fortalecimento).
const passivePropertyBonuses:Record<string,[string,number]>={'Vitalidade':['pv',10],'Vigor Espiritual':['pk',10],'Fôlego':['pe',2],'Mobilidade':['movement',2],'Proteção Física':['rdPhysical',2],'Proteção Espiritual':['rdEnergy',2],'Precisão Espiritual':['karmaAccuracy',1],'Concentração':['mentalResistance',2],'Percepção Espiritual':['karmaDetection',2]};
// Valor do atributo declarado nos parâmetros (INT_HALF=⌊INT/2⌋,
// INT_QUARTER=⌊INT/4⌋, demais atributo permanente integral).
export function abilityAttributeValue(sheet:Sheet,attribute:AbilityParams['attribute']):number{
 if(!attribute)return 0;
 if(attribute==='INT_HALF')return Math.floor(permanent(sheet,'INT')/2);
 if(attribute==='INT_QUARTER')return Math.floor(permanent(sheet,'INT')/4);
 return permanent(sheet,attribute);
}
// Bônus numéricos de uma habilidade parametrizada: stat pode listar vários
// destinos separados por vírgula (ex.: Fortificação rdPhysical,rdEnergy);
// rd/ca sem stat usam os destinos padrão. Valor = flat + atributo declarado.
export function abilityBonusEntries(sheet:Sheet,name:string,params:AbilityParams,groupPrefix:string):Bonus[]{
 let stats=params.stat.split(',').map(s=>s.trim()).filter(Boolean);
 if(params.effectKind==='ca'&&!stats.length)stats=['ca'];
 if(params.effectKind==='rd'&&(!stats.length||stats.includes('rd')))stats=['rdPhysical','rdEnergy'];
 const value=params.flat+abilityAttributeValue(sheet,params.attribute);
 return stats.map(stat=>({source:name,stat,value,group:`${groupPrefix}:${stat}`}));
}
function drawbackEntry(name:string,params:AbilityParams):Bonus[]{
 return params.drawbackStat&&params.drawbackValue<0
  ?[{source:name,stat:params.drawbackStat,value:params.drawbackValue,group:`ability-drawback:${name}:${params.drawbackStat}`}]
  :[];
}
export function equipmentBonuses(sheet:Sheet,items:Item[],state:CombatState):Bonus[]{
 const all:Bonus[]=[...state.bonuses,...(state.strengthening?.bonuses??[])];
 const add=(i:Item,stat:string,value:number,group:string)=>all.push({source:i.profile.name,stat,value,group});
 for(const i of items.filter(i=>i.slot&&functional(i)&&!i.thrown)){const p=i.profile;
  if(i.quality==='Mágica'&&p.category==='Acessórios'&&!i.bound)continue;
  if(p.category==='Armaduras'||p.slot==='Armadura'){
   // CA/RD da armadura valem mesmo sem requisito; deslocamento sofre −2 m uma
   // única vez (FOR ou proficiência, sem duplicar penalidade equivalente).
   const movementPenalty=strengthOk(sheet,i)&&proficiencyOk(sheet,i)?0:2;
   add(i,'ca',p.ca,'armor');add(i,'rdPhysical',p.rdPhysical,'armor');add(i,'rdEnergy',p.rdEnergy,'armor');
   add(i,'movement',p.movement-movementPenalty,'armor');
   if(usableProperty(sheet,i,'Silenciosa'))add(i,'skill:Furtividade:movimento',2,'accessory:skill:Furtividade:movimento');
   if(hasProperty(i,'Incômoda'))add(i,'skill:Furtividade:movimento',-2,'armor');
  }
  if(p.category==='Escudos'&&strengthOk(sheet,i)&&proficiencyOk(sheet,i)){
   add(i,'ca',p.ca,'shield');add(i,'movement',p.movement,'shield');
   if(state.fortified===i.id)add(i,'caRanged',2,'shield-fortification');
  }
  for(const b of p.bonuses){
   // Grupo por tipo de efeito; snapshots antigos trazem o grupo único 'accessory'.
   const group=b.group==='accessory'?`accessory:${b.stat}`:b.group;
   all.push({...b,source:p.name,group});
  }
  for(const [property,[stat,value]] of Object.entries(passivePropertyBonuses)){
   if(hasProperty(i,property)&&usableProperty(sheet,i,property))add(i,stat,value,`accessory:${stat}`);
  }
 }
 // Habilidades ativas (sustentadas/temporárias): bônus gravados na ativação,
 // grupo 'ability:<stat>' — entre ativas do mesmo stat prevalece o maior.
 for(const active of state.activeAbilities)all.push(...active.bonuses);
 // Passivas parametrizadas (7.5-D): bônus numéricos sobre a mesma
 // característica não acumulam — grupo 'ability-passive:<stat>', maior
 // prevalece via sumBonuses. Ônus em grupo próprio, sempre aplicado.
 for(const ability of sheet.progression?.abilities??[]){
  const params=ability.params;
  if(!params||params.type!=='passiva'||params.manualUse)continue;
  if(['bonus','rd','ca'].includes(params.effectKind))
   all.push(...abilityBonusEntries(sheet,ability.name,params,'ability-passive'));
  all.push(...drawbackEntry(ability.name,params));
 }
 return all;
}
export function skillBonus(sheet:Sheet,name:string,context=''){
 const row=skills.find(([n])=>n===name);if(!row)throw new Error('Perícia inválida.');
 const grade=sheet.progression?.skills[name]??(sheet.skills.includes(name)?1:0);
 const attribute=permanent(sheet,row[1]);
 const generic=sumBonuses(sheet.equipmentEffects??[],`skill:${name}`);
 const contextual=context?sumBonuses(sheet.equipmentEffects??[],`skill:${name}:${context}`):0;
 // Maior bônus equivalente prevalece (9.3); penalidade contextual soma ao bônus.
 const extra=generic>0&&contextual>0?Math.max(generic,contextual):generic+contextual;
 return {grade,attribute,training:grade*3,extra,total:attribute+grade*3+extra,attributeName:row[1],context};
}
export function structuralDamage(item:Item,damage:number,reduce=true){const amount=Math.max(0,Math.floor(damage)-(reduce?item.profile.rde:0));const spent=Math.min(item.dur,amount);return {...item,dur:item.dur-spent,pv:Math.max(0,item.pv-(amount-spent))};}
export function upgradeProfile(item:Item,quality:Item['quality'],chosenProperties:string[]=[]){if(!((item.quality==='Mundana'&&quality==='Ferro')||(item.quality==='Ferro'&&quality==='Mágica')))throw new Error('Aprimoramento permitido: Mundana → Ferro → Mágica.');const model=findModel(item.model_id);if(!model)throw new Error('Modelo indisponível.');const previous=item.profile.chosenProperties??[];const chosen=[...previous,...chosenProperties.filter(name=>!previous.includes(name))];const p=modelProfile(model,quality,item.material,chosen);return {...item,model_id:resolveModelId(item.model_id),quality,profile:{...p,loadedAmmunition:item.profile.loadedAmmunition},pv:Math.max(0,p.pv-(item.profile.pv-item.pv)),dur:Math.max(0,p.dur-(item.profile.dur-item.dur))};}
export function equipItem(sheet:Sheet,items:Item[],id:string,slot:string){const i=items.find(i=>i.id===id);if(!i||!functional(i))throw new Error('Equipamento destruído ou ausente.');if(i.thrown)throw new Error('Arma arremessada: recupere-a antes de equipar (9.6).');if(i.occupied)throw new Error('Equipamento ocupado contendo o alvo (Enredante).');if(i.quantity!==1)throw new Error('Divida a pilha antes de equipar.');const p=i.profile;
 if(p.slot==='Armadura'&&slot!=='Armadura')throw new Error('Escolha o espaço de armadura.');if(p.slot&&p.slot!=='Oito'&&p.slot!=='Armadura'&&p.slot!=='Anel esquerdo'&&p.slot!==slot)throw new Error('Espaço incompatível.');if(p.slot==='Anel esquerdo'&&!['Anel esquerdo','Anel direito'].includes(slot))throw new Error('Escolha um espaço de anel.');if(!p.slot&&!['Mão direita','Mão esquerda'].includes(slot))throw new Error('Item sem espaço compatível.');
 if(p.damage&&p.category!=='Escudos'&&p.strength>permanent(sheet,'FOR'))throw new Error(`Requisito: FOR ${p.strength}.`);
 const two=p.natural.some(n=>n.startsWith('Duas Mãos')||n.startsWith('Pesada'));const occupied=items.filter(x=>x.id!==id&&x.slot);
 if(occupied.some(x=>x.slot===slot))throw new Error('Espaço ocupado. Desequipe o item atual.');
 if(['Mão direita','Mão esquerda'].includes(slot)&&(two&&occupied.some(x=>x.slot.startsWith('Mão'))||occupied.some(x=>x.slot.startsWith('Mão')&&x.profile.natural.some(n=>n.startsWith('Duas Mãos')||n.startsWith('Pesada')))))throw new Error('As duas mãos precisam estar livres.');
 return items.map(x=>x.id===id?{...x,slot}:x);
}
export function bindItem(items:Item[],id:string){const i=items.find(x=>x.id===id);if(!i||i.quality!=='Mágica'||i.profile.category!=='Acessórios'||!functional(i))throw new Error('Vinculação exige acessório mágico funcional.');if(!i.bound&&items.filter(x=>x.bound&&functional(x)).length>=4)throw new Error('Limite de quatro acessórios mágicos vinculados.');return items.map(x=>x.id===id?{...x,bound:!x.bound}:x);}
export function migrateLegacy(sheet:Sheet):{items:Item[];unresolved:string[]}{const items:Item[]=[],unresolved:string[]=[];
 for(const row of sheet.inventory){
  const old=equipment.find(e=>e.id===row.id);
  if(old&&(row.id==='cm'||row.id==='cm-advanced'||row.id==='ingredients')){
   // Recursos genéricos do livro (CM/ingredientes): instância real em pilha,
   // sem fingir um componente específico que o jogador não escolheu.
   const baseName=row.id==='cm'?'Placa metálica':row.id==='cm-advanced'?'Circuito de Karma':'Farinha de trigo';
   const base=itemModels.find(m=>m.name===baseName);
   if(base){
    const generic=createItem(base,'Mundana');
    const units=row.id==='cm'?10:row.id==='cm-advanced'?2:50;
    generic.profile={...generic.profile,name:row.id==='cm'?'CM comum (genérico)':row.id==='cm-advanced'?'CM avançado (genérico)':'Ingrediente comum (genérico)',price:row.id==='cm'?0.4:row.id==='cm-advanced'?3:0.04};
    generic.quantity=units*row.quantity;
    generic.notes='Recurso genérico do conjunto de criação (9.15); detalhe específico definido com o mestre.';
    items.push(generic);
    continue;
   }
  }
  if(old){
   // Linha da lista antiga de criação: preserva a qualidade histórica da
   // ficha já criada, sem conversão retroativa para Mundana.
   const name=legacyNames[row.id];
   const model=itemModels.find(m=>m.name===name&&m.quality===old.quality)??itemModels.find(m=>m.name===name);
   if(!model){unresolved.push(`${row.quantity} × ${old.name}`);continue;}
   const quality=old.quality as Item['quality'];const first=createItem(model,quality);
   if(first.profile.pv>0){for(let n=0;n<row.quantity;n++)items.push(n===0?first:createItem(model,quality));}else items.push({...first,quantity:row.id==='arrows'?row.quantity*40:row.quantity});
   continue;
  }
  // Compra nova da criação pelo catálogo completo: sempre MUNDANA, com as
  // penalidades de categoria do perfil Mundano. Material comprado guarda o
  // próprio nome no campo material (qualidade e material separados).
  const model=findModel(row.id);
  if(!model){unresolved.push(`${row.quantity} × ${row.id}`);continue;}
  const material=model.category==='Materiais'?model.name:'';
  const first=createItem(model,'Mundana',material);
  if(first.profile.pv>0){for(let n=0;n<row.quantity;n++)items.push(n===0?first:createItem(model,'Mundana',material));}else items.push({...first,quantity:row.quantity*packQuantity(model)});
 }
 // Conjunto básico gratuito (9.18) também Mundano, como itens reais.
 const basicKit:[string,number][]=[['Mochila comum',1],['Saco de dormir',1],['Corda de cânhamo',1],['Cantil',1],['Pederneira',1],['Tocha',5],['Capa de Viagem',1],['Ração de viagem',5]];
 for(const [name,quantity] of basicKit){
  const model=itemModels.find(m=>m.name===name);
  if(!model){unresolved.push(`${quantity} × ${name} (conjunto básico)`);continue;}
  const first=createItem(model,'Mundana');
  if(first.profile.pv>0){for(let n=0;n<quantity;n++)items.push(n===0?first:createItem(model,'Mundana'));}else items.push({...first,quantity});
 }
 unresolved.push('1 × Conjunto de roupas comuns (conjunto básico, sem modelo no catálogo)');
 return {items,unresolved};
}
function variables(sheet:Sheet){return Object.fromEntries(attributes.map(a=>[a,permanent(sheet,a)]));}
const die=(sides:number)=>Math.floor(rollDice(`1d${sides}`).total);
const baseDice=(formula:string,multiplier=1)=>formula.replace(/(\d*)d(\d+)/g,(_,count:string,sides:string)=>`${Number(count||1)*multiplier}d${sides}`);
// Teste oposto (4.4): maior total vence; empate, maior modificador; persistindo, vence quem resiste.
function opposedTest(attackerModifier:number,defenderModifier:number){
 const attackerDie=die(20),defenderDie=die(20);
 const attackerTotal=attackerDie+attackerModifier,defenderTotal=defenderDie+defenderModifier;
 const success=attackerTotal>defenderTotal||(attackerTotal===defenderTotal&&attackerModifier>defenderModifier);
 return {success,attacker:{die:attackerDie,modifier:attackerModifier,total:attackerTotal},defender:{die:defenderDie,modifier:defenderModifier,total:defenderTotal}};
}
export function applySheetAction(original:Sheet,originalItems:Item[],originalState:CombatState,a:SheetAction,admin:boolean,now=Date.now(),wallet:CoinCounts|null=null){
 let sheet=structuredClone(original),state=combatStateSchema.parse(structuredClone(originalState)),items=applyItemFlags(structuredClone(originalItems),state);let details:Record<string,unknown>={reason:a.reason};let label=a.label||a.kind;
 const refresh=()=>{sheet.equipmentEffects=equipmentBonuses(sheet,items,state);sheet=normalizeResources(sheet,false);};refresh();let walletAfter:CoinCounts|null=wallet?coinCountsSchema.parse(wallet):null;let moneyDeltaNr=0;
 const resource=(key:'pv'|'pe'|'pk',delta:number)=>{const totals=resourceTotals(sheet);const current=sheet.resources??{pv:totals.pv,pe:totals.pe,pk:totals.pk};if(delta<0&&current[key]<-delta)throw new Error(`${key.toUpperCase()} insuficiente.`);sheet.resources={...current,[key]:Math.min(totals[key],Math.max(0,current[key]+delta))};};
 const find=()=>{const i=items.find(x=>x.id===a.itemId);if(!i)throw new Error('Item não encontrado.');return i;};
 const replace=(item:Item)=>{items=items.map(i=>i.id===item.id?item:i);};
 const spend=(id:string,n=1)=>{const i=items.find(i=>i.id===id);if(!i||i.quantity<n)throw new Error('Quantidade insuficiente.');if(i.slot)throw new Error('Desequipe antes de consumir ou remover.');items=i.quantity===n?items.filter(x=>x.id!==id):items.map(x=>x.id===id?{...x,quantity:x.quantity-n}:x);};
 if(state.pending&&!['confirm-attack'].includes(a.kind))throw new Error('Confirme o ataque pendente antes de outra ação.');
 if(state.totalDefense&&['attack','consume','reload','roll','parry','equip','unequip','resource','conditions','defense','move','property','maneuver','recover-thrown','release'].includes(a.kind))throw new Error('Defesa Total encerrou suas ações até o próximo turno.');
 // Espiritual (9.3): −1 PK em uma ativação compatível por turno, mínimo 1.
 const spiritualAvailable=()=>items.some(i=>i.slot&&functional(i)&&hasProperty(i,'Espiritual')&&!(i.quality==='Mágica'&&i.profile.category==='Acessórios'&&!i.bound))&&!state.used.includes('Espiritual');
 const pkCostPreview=(base:number)=>base>1&&spiritualAvailable()?Math.max(1,base-1):base;
 const chargePkActivation=(base:number)=>{const cost=pkCostPreview(base);if(cost<base)state.used.push('Espiritual');resource('pk',-cost);return cost;};
 if(a.kind==='initialize'){if(state.initialized)throw new Error('Inventário já integrado.');const m=migrateLegacy(sheet);items=m.items;state.initialized=true;details={unresolved:m.unresolved,imported:items.length};label='Inventário inicial integrado';}
 else if(a.kind==='resource'){if(!admin&&!a.reason.trim())throw new Error('Informe o motivo do ajuste.');const before=sheet.resources?.[a.resource]??resourceTotals(sheet)[a.resource];const final=a.target!==null?a.target:before+a.amount;if(final<0||final>resourceTotals(sheet)[a.resource])throw new Error('Valor fora dos limites do recurso.');resource(a.resource,final-before);details={resource:a.resource,before,after:final,reason:a.reason};label=`Ajuste de ${a.resource.toUpperCase()}`;}
 else if(a.kind==='permission'){if(!admin)throw new Error('Apenas o mestre altera a autorização.');state.allowModifiers=a.permission;label='Autorização de modificadores';}
 else if(a.kind==='modifier'){if(!admin&&!state.allowModifiers)throw new Error('O mestre não autorizou ajustes de máximos ou modificadores.');if(!admin&&!a.reason.trim())throw new Error('Informe a origem do ajuste.');state.bonuses=a.bonuses;details={before:originalState.bonuses,after:a.bonuses,reason:a.reason};}
 else if(a.kind==='add'){
  const model=findModel(a.modelId);if(!model)throw new Error('Selecione um item do catálogo.');
  if(model.category==='Aura'||a.quality==='Aura'||a.quality==='Ego')throw new Error('Aura e Ego são entidades conscientes: cadastro e vínculo pelo mestre na aba Equipamentos, nunca aquisição pelo catálogo/loja (9.10/9.11).');
  if(model.category==='Acessórios'&&a.quality!==model.quality)throw new Error('A qualidade do acessório segue seu perfil oficial.');
  const q=Math.max(1,a.amount);if(q>100)throw new Error('Adicione até 100 unidades por operação.');
  const material=model.category==='Materiais'?(a.material||model.name):a.material;
  const first=createItem(model,a.quality,material,crypto.randomUUID(),a.chosenProperties);
  let priceNr:number|null=null;
  if(a.acquisition==='buy'){
   if(!walletAfter)throw new Error('Carteira indisponível: aplique a migração 0011 para comprar descontando moedas.');
   const unitNr=priceToNr(first.profile.price);
   if(unitNr===null)throw new Error(`${model.name} não tem preço fechado no livro: compra exige valor definido pelo mestre; registre como aquisição sem compra.`);
   if(a.quality==='Mágica')throw new Error('Qualidade Mágica não tem preço fechado de loja no livro (faixa por raridade): aquisição com o mestre, registrada sem compra ou com ajuste manual da carteira.');
   if(a.chosenProperties.length)throw new Error('Propriedades escolhidas têm valor de referência próprio: feche o preço com o mestre e registre sem compra, ajustando a carteira.');
   priceNr=unitNr*q;
   const before=walletAfter;
   walletAfter=payCoins(before,priceNr);
   moneyDeltaNr=-priceNr;
   details={walletBefore:before,walletAfter,priceNr};
  }else if(!admin&&!a.reason.trim())throw new Error('Aquisição sem compra (loot/mestre) exige motivo/origem registrado.');
  if(first.profile.pv>0){for(let n=0;n<q;n++)items.push(n?createItem(model,a.quality,material,crypto.randomUUID(),a.chosenProperties):first);}else items.push({...first,quantity:q*packQuantity(model)});
  label=a.acquisition==='buy'?`Compra: ${model.name} (${formatTotalNr(priceNr??0)})`:`Aquisição sem compra: ${model.name}`;
  details={...details,quantity:q,quality:a.quality,material,chosenProperties:a.chosenProperties,acquisition:a.acquisition,reason:a.reason};
 }
 else if(a.kind==='money'){
  if(!walletAfter)throw new Error('Carteira indisponível: aplique a migração 0011 para editar moedas.');
  if(!a.coins)throw new Error('Informe a quantidade de cada moeda.');
  if(!admin&&!a.reason.trim())throw new Error('Alteração da carteira exige motivo.');
  const before=walletAfter;
  walletAfter=coinCountsSchema.parse(a.coins);
  moneyDeltaNr=totalNr(walletAfter)-totalNr(before);
  label=`Carteira: ${formatCoins(before)} → ${formatCoins(walletAfter)}`;
  details={walletBefore:before,walletAfter,moneyDeltaNr,reason:a.reason};
 }
 else if(a.kind==='remove'){const i=find();if(i.profile.entityId)throw new Error('Entidade Aura/Ego não é removida como item comum: desvínculo é cadastro do mestre (9.10/9.11).');spend(i.id,Math.max(1,a.amount));label=`Remoção: ${i.profile.name}`;details={item:i,quantity:a.amount,reason:a.reason};}
 else if(a.kind==='split'){const i=find();if(i.profile.entityId)throw new Error('Entidade Aura/Ego é única e não se divide em pilha (9.10/9.11).');if(i.slot||a.amount<1||a.amount>=i.quantity)throw new Error('Divisão inválida.');replace({...i,quantity:i.quantity-a.amount});items.push({...i,id:crypto.randomUUID(),quantity:a.amount});label=`Divisão: ${i.profile.name}`;}
 else if(a.kind==='equip'){const i=find();if(i.profile.entityKind==='ego'&&i.profile.entityForm==='humana')throw new Error('Ego em forma humana não é empunhado (CA 10, sem ataques convencionais salvo habilidades específicas, 9.11).');if(i.profile.entityKind==='ego'&&i.pv===0)throw new Error('Ego em Colapso não ataca, defende ou transmuta (9.11).');if(i.profile.entityKind==='aura'&&i.pv===0)throw new Error('Consciência da Aura extinta a 0 PV (9.10).');items=equipItem(sheet,items,a.itemId,a.slot);label=`Equipado: ${find().profile.name}`;}
 else if(a.kind==='unequip'){const i=find();if(i.occupied)throw new Error('Equipamento ocupado contendo o alvo: libere-o antes (Enredante).');replace({...i,slot:''});label=`Desequipado: ${i.profile.name}`;}
 else if(a.kind==='bind'){if(a.minutes<10)throw new Error('Vinculação exige 10 minutos.');items=bindItem(items,a.itemId);label=`Vinculação: ${find().profile.name}`;}
 else if(a.kind==='damage-item'){const i=find();if(a.amount<0)throw new Error('Dano deve ser positivo.');const after=structuralDamage(i,a.amount);replace({...after,bound:after.pv>0&&after.bound});details={before:i,after};label=`Dano estrutural: ${i.profile.name}`;}
 else if(a.kind==='repair'||a.kind==='upgrade'){const i=find();if(i.quality==='Aura'&&i.pv===0)throw new Error('Consciência da Aura extinta: reconstrução física não restaura consciência nem Propriedade de Aura (9.10).');if(!functional(i)||['Ego'].includes(i.quality))throw new Error('Item destruído ou Ego exige procedimento próprio (descanso do Ego, 9.11).');if(!a.tools||!a.installation)throw new Error('Confirme ferramentas e instalação adequadas.');const rank=skillBonus(sheet,'Ofício').grade;
  const min=a.kind==='upgrade'&&i.quality==='Ferro'?2:1;if(rank<min)throw new Error(`Ofício exige ${skillGrades[min]}.`);const quantity=a.kind==='upgrade'?i.quality==='Mundana'?(i.profile.proficiency==='Armas Médias'?20:i.profile.proficiency==='Armas Pesadas'?40:8):1:a.resource==='pv'?2:1;
  if(a.minutes<(a.kind==='upgrade'?i.quality==='Mundana'?120:240:a.resource==='pv'?30:10))throw new Error('Tempo de trabalho insuficiente.');const c=items.find(x=>x.id===a.componentId);if(!c||c.profile.category!=='Componentes'||c.quantity<quantity)throw new Error(`Selecione ${quantity} porções de material compatível.`);
  if(a.kind==='upgrade')upgradeProfile(i,i.quality==='Mundana'?'Ferro':'Mágica',a.chosenProperties);const check=rollDice('1d20 + INT + Treinamento', {...variables(sheet),TREINAMENTO:skillBonus(sheet,'Ofício').training});const dc=a.kind==='upgrade'?i.quality==='Mundana'?15:20:a.resource==='pv'?(i.quality==='Mundana'?10:i.quality==='Ferro'?15:20):10;
  const success=check.total>=dc;if(success){spend(c.id,quantity);if(a.kind==='upgrade')replace(upgradeProfile(i,i.quality==='Mundana'?'Ferro':'Mágica',a.chosenProperties));else replace({...i,[a.resource==='pv'?'pv':'dur']:Math.min(a.resource==='pv'?i.profile.pv:i.profile.dur,(a.resource==='pv'?i.pv:i.dur)+(a.resource==='pv'?5:10))});}
  details={check,dc,success,minutes:a.minutes,material:c.profile.name,quantity:success?quantity:0,before:i,after:items.find(x=>x.id===i.id)};label=`${a.kind==='upgrade'?'Aprimoramento':'Reparação'}: ${i.profile.name}`;
 }
 else if(a.kind==='roll'){
   const skill=skills.find(([name])=>name===a.label);
   let formula=a.formula,vars=variables(sheet);
   if(skill){
    // Contexto consome bônus situacionais (ex.: skill:Atletismo:escalada das
    // Botas de Escalada, skill:Furtividade:movimento de Silenciosa).
    const b=skillBonus(sheet,skill[0],a.context);
    formula=`1d20 + ${b.attributeName} + Treinamento + Modificador`;
    vars={...vars,TREINAMENTO:b.training,MODIFICADOR:b.extra};
    details={skill:skill[0],...b};
   }else if(['Resistência mental','Acerto de Karma','Detectar Karma'].includes(a.label)){
    // Bônus de Concentração/Precisão Espiritual/Percepção Espiritual (9.9):
    // a fonte do efeito define atributo/CD; o jogador declara o atributo.
    if(!a.attribute)throw new Error('Declare o atributo do teste (a fonte do efeito o define).');
    const stat=a.label==='Resistência mental'?'mentalResistance':a.label==='Acerto de Karma'?'karmaAccuracy':'karmaDetection';
    const extra=sumBonuses(sheet.equipmentEffects??[],stat);
    const training=a.label==='Detectar Karma'?skillBonus(sheet,'Percepção').training:0;
    formula=`1d20 + ${a.attribute} + Treinamento + Modificador`;
    vars={...vars,TREINAMENTO:training,MODIFICADOR:extra};
    details={test:a.label,attribute:a.attribute,attributeValue:permanent(sheet,a.attribute),training,extra,equipmentBonus:extra};
   }
   const result=rollDice(formula,vars);
   details={...details,...result,dc:a.target,success:a.target===null?null:result.total>=a.target};
   label=a.label||'Rolagem de dados';
  }
  else if(a.kind==='attack'){
   const i=find(),p=i.profile;
   if(isEgo(sheet))throw new Error('O ataque da Arma de Ego utiliza a ficha do portador.');
   if(i.thrown)throw new Error('Arma arremessada fora da mão: recupere-a antes de atacar (9.6).');
   if(i.occupied)throw new Error('Arma ocupada contendo o alvo (Enredante): libere-a antes de atacar.');
   if(p.entityKind==='ego'&&i.pv===0)throw new Error('Ego em Colapso não ataca (9.11); descanso longo encerra o Colapso.');if(p.entityKind==='aura'&&i.pv===0)throw new Error('Consciência da Aura extinta a 0 PV (9.10).');if(p.entityKind==='ego'&&p.entityForm==='humana')throw new Error('Forma humana do Ego não faz ataques convencionais salvo habilidades específicas (9.11).');if(!i.slot||!functional(i)||!p.damage)throw new Error('Equipe uma arma funcional.');
   if(p.category==='Escudos'&&!strengthOk(sheet,i))throw new Error('FOR insuficiente impede benefícios ofensivos do escudo (9.8).');
   if(p.category!=='Escudos'&&permanent(sheet,'FOR')<p.strength)throw new Error(`FOR mínima: ${p.strength}.`);
   if(a.cover==='total')throw new Error('Cobertura total impede ataque direto.');
   const ranged=p.category==='Armas à distância';
   // Arremessável (9.3/9.6): AGI no acerto e dano, alcance de arremesso; a arma
   // sai da mão na confirmação (acerto ou erro) e só volta por recuperação ou Retorno.
   const thrownUse=a.thrown||(ranged&&hasProperty(i,'Arremessável')&&!p.ammunition);
   if(a.thrown&&!hasProperty(i,'Arremessável'))throw new Error('Essa arma não é Arremessável.');
   const rangeLimit=thrownUse?thrownRangeOf(i):p.range;
   if(a.distance>rangeLimit)throw new Error('Alvo fora do alcance.');
   // Versátil (9.3): empunhadura com duas mãos usa o dado indicado; troca gratuita.
   let damageFormula=p.damage;
   if(a.versatileTwoHands){
    if(!hasProperty(i,'Versátil')||!versatileDamageOf(i))throw new Error('Essa arma não é Versátil.');
    if(thrownUse)throw new Error('Arremesso não usa empunhadura Versátil com duas mãos.');
    if(items.some(x=>x.id!==i.id&&x.slot.startsWith('Mão')))throw new Error('Versátil com duas mãos exige a outra mão livre.');
    damageFormula=versatileDamageOf(i);
   }
   const active=a.activation;
   const followUpKinds=['Ceifadora','Disparo Rápido','Transfixante'];
   const isFollowUp=Boolean(a.followUp&&followUpKinds.includes(active));
   if(followUpKinds.includes(active)&&!isFollowUp)throw new Error(`${active} é um ataque extra após o ataque convencional: declare followUp com a oportunidade aberta.`);
   if(isFollowUp){
    if(!hasProperty(i,active))throw new Error('Propriedade não disponível.');
    if(state.followUp?.kind!==active||state.followUp?.itemId!==i.id)throw new Error(`Sem oportunidade de ${active}: ela abre após o ataque convencional com esta arma.`);
    if(state.used.includes(active))throw new Error('Propriedade já utilizada neste turno.');
    if(active==='Ceifadora'&&!a.adjacentTarget)throw new Error('Ceifadora exige outro alvo adjacente ao original e ao alcance (adjacentTarget).');
    if(active==='Transfixante'&&!a.adjacentTarget)throw new Error('Transfixante exige criatura alinhada até 3 m atrás do alvo (adjacentTarget).');
   }
   // O uso determina a proficiência (9.3): arremessar exige Arremesso.
   const effectiveProficiency=thrownUse?'Arremesso':p.proficiency;
   const prof=!effectiveProficiency||trained(sheet,effectiveProficiency);
   const attribute=thrownUse||ranged||usableProperty(sheet,i,'Acrobática')?'AGI':'FOR';
   const armor=items.find(x=>x.slot==='Armadura'&&functional(x));
   const armorPenalty=armor&&!strengthOk(sheet,armor)?-2:0; // 9.7: sem FOR mínima, −2 no acerto
   const extra=sumBonuses(sheet.equipmentEffects??[],'accuracy');
   const bonus=permanent(sheet,attribute)+(prof?0:-3)+extra+armorPenalty+(active==='Disparo Rápido'&&isFollowUp?-2:0);
   let cost=isFollowUp?1:active==='Enredante'?3:state.inCombat&&usableProperty(sheet,i,'Veloz')&&!state.used.includes('attack')?1:2;
   let extraPeCost=0;
   if(active&&!isFollowUp&&!hasProperty(i,active))throw new Error('Propriedade não disponível.');
   if(active&&!prof)throw new Error('Propriedade exige proficiência.');
   if(active&&state.used.includes(active))throw new Error('Propriedade já utilizada neste turno.');
   if(active&&!isFollowUp&&!['Precisão','Devastadora','Investida','Condutora','Glacial','Trovejante','Impactante','Gancho','Enredante'].includes(active))throw new Error('Essa propriedade exige resolução contextual com o mestre.');
   if(active==='Precisão')cost+=1;
   if(active==='Devastadora'&&i.dur<2)throw new Error('Devastadora exige 2 DUR disponíveis.');
   if(active==='Investida'&&a.distance<3)throw new Error('Investida exige deslocamento de pelo menos 3 m.');
   if(['Condutora','Glacial','Trovejante'].includes(active)&&(sheet.resources?.pk??0)<pkCostPreview(2))throw new Error('PK insuficiente.');
   if(active==='Glacial'&&a.targetVigor===null)throw new Error('Glacial exige o VIG do alvo (targetVigor) para o teste oposto INT/VIG.');
   if(active==='Trovejante'&&!a.adjacentTarget)throw new Error('Trovejante exige outra criatura adjacente ao alvo (adjacentTarget).');
   if(active==='Impactante'){
    if(a.targetStrength===null)throw new Error('Impactante exige a FOR do alvo (targetStrength) para o oposto FOR/FOR.');
    extraPeCost=1; // 1 PE após o acerto; erro não cobra
   }
   if(active==='Gancho'){
    if(a.defenderAttribute==='FOR'&&a.targetStrength===null)throw new Error('Gancho exige a FOR do defensor (targetStrength).');
    if(a.defenderAttribute==='AGI'&&a.targetAgility===null)throw new Error('Gancho exige a AGI do defensor (targetAgility).');
    if(!a.sizeCompatible)throw new Error('Gancho exige declarar alvo dentro dos limites de tamanho (sizeCompatible).');
    extraPeCost=1;
   }
   if(active==='Enredante'&&a.targetAgility===null)throw new Error('Enredante exige a AGI do alvo (targetAgility) para o oposto AGI/AGI.');
   const counterattackUsed=state.counterattack&&!isFollowUp&&active!=='Enredante';
   if(counterattackUsed)cost=0;
   if((sheet.resources?.pe??0)<cost+extraPeCost)throw new Error('PE insuficiente.');
   let ammo=items.find(x=>x.id===a.ammunitionId);let ammunitionName='';
   const needsAmmo=!thrownUse&&active!=='Transfixante';
   if(needsAmmo&&p.ammunition&&!p.capacity){
    if(!ammo||ammo.quantity<1||!ammunitionCompatible(p,ammo.profile.name))throw new Error(`Munição necessária: ${p.ammunition} ou munição especial.`);
    ammunitionName=ammo.profile.name;
   }
   if(needsAmmo&&p.capacity){
    if(i.loaded<1)throw new Error('Recarregue a arma antes de atacar.');
    ammunitionName=p.loadedAmmunition||p.ammunition;
   }
   if(ammunitionName==='Condutora'&&(sheet.resources?.pk??0)<1)throw new Error('PK insuficiente para munição Condutora (1 PK cobrado no acerto).');
   const raw=die(20);
   const finalBonus=bonus+(active==='Precisão'?3:0);
   // Enredante substitui o ataque por oposto AGI/AGI: acerto resolve na confirmação.
   const hit=active==='Enredante'?null:a.target===null?null:raw===1?false:raw===20?true:raw+finalBonus>=a.target+(a.cover==='partial'?2:0);
   if(counterattackUsed)state.counterattack=false;
   state.followUp=null; // oportunidade consumida ou perdida neste ataque
   state.pending={itemId:i.id,roll:raw,dice:[raw],bonus:finalBonus,attribute,hit,critical:raw>=p.critical,activation:active,ammunitionId:p.capacity||!needsAmmo?'':ammo?.id??'',cost,ammunitionName,targetVigor:a.targetVigor,adjacentTarget:a.adjacentTarget,thrown:thrownUse,versatile:a.versatileTwoHands,damageFormula,followUp:isFollowUp?active:'',targetStrength:a.targetStrength,targetAgility:a.targetAgility,defenderAttribute:a.defenderAttribute,extraPeCost};
   details={...state.pending,output:`1d20: ${raw} + ${attribute}: ${permanent(sheet,attribute)} + proficiência: ${prof?0:-3} + modificadores: ${extra+armorPenalty+(active==='Precisão'?3:0)+(active==='Disparo Rápido'&&isFollowUp?-2:0)} = ${raw+finalBonus}`,weapon:p.name,target:a.target,range:rangeLimit,counterattackUsed,ammunitionName,armorPenalty,proficiency:effectiveProficiency};
   label=`Teste de ataque: ${p.name}`;
  }
  else if(a.kind==='confirm-attack'){
   const pending=state.pending;if(!pending)throw new Error('Nenhum ataque pendente.');
   const i=items.find(x=>x.id===pending.itemId);if(!i)throw new Error('Arma indisponível.');
   const p=i.profile;
   // Enredante (9.3): 3 PE substituem o ataque; oposto AGI/AGI; sucesso deixa
   // Preso e a arma ocupada (corpo a corpo) ou arremessada (Boleadeira).
   if(pending.activation==='Enredante'){
    resource('pe',-pending.cost);
    const test=opposedTest(pending.bonus,pending.targetAgility??0);
    let current=items.find(x=>x.id===i.id)??i;
    if(test.success)current=structuralDamage(current,1,false);
    if(pending.thrown)current={...current,slot:'',thrown:true};
    else if(test.success)current={...current,occupied:true};
    replace(current);
    state.used.push('Enredante','attack');state.pending=null;
    details={hit:test.success,success:test.success,condition:test.success?'Preso':null,opposed:test,damage:0,
     output:test.success?'Alvo Preso enquanto contido; arma ocupada.':'O alvo resistiu ao Enredante.',
     attack:pending,peCost:pending.cost,pkCost:0,thrown:pending.thrown,occupied:current.occupied};
    label=`Enredante: ${p.name}`;
   }else{
   const hit=pending.hit??a.hit;
   // Custos só na confirmação: PE (extra de Impactante/Gancho só no acerto),
   // munição (acerto ou erro) e DUR de Devastadora. Transfixante usa a mesma
   // munição do disparo original: sem novo consumo, com o mesmo desgaste.
   resource('pe',-(pending.cost+(hit?pending.extraPeCost:0)));
   if(pending.followUp!=='Transfixante'){
    if(p.capacity)replace({...i,loaded:i.loaded-1});
    else if(p.ammunition&&!pending.thrown)spend(pending.ammunitionId);
   }
   if(pending.activation==='Devastadora'){const current=items.find(x=>x.id===i.id)??i;replace({...current,dur:current.dur-2});}
   const ammoName=pending.ammunitionName||items.find(x=>x.id===pending.ammunitionId)?.profile.name||'';
   const ammoSpecial=(specialAmmunition as readonly string[]).includes(ammoName);
   const ammunition:Record<string,unknown>={name:ammoName,special:ammoSpecial,effect:null};
   let output='Ataque malsucedido.',damage=0,pkCost=0;
   const extraDetails:Record<string,unknown>={};
   if(hit){
    const formula=pending.damageFormula||p.damage;
    const base=rollDice(baseDice(formula,pending.critical?p.multiplier:1));
    const transfixante=pending.followUp==='Transfixante';
    const attr=transfixante?0:permanent(sheet,pending.attribute==='AGI'?'AGI':'FOR');
    let additional=transfixante?0:sumBonuses(sheet.equipmentEffects??[],'damage')+(usableProperty(sheet,i,'Poderosa')?2:0);
    const extras:string[]=[];
    if(!transfixante){
     if(pending.critical&&usableProperty(sheet,i,'Letal'))extras.push(formula);
     if(pending.activation==='Devastadora')extras.push('1d8');
     if(pending.activation==='Investida')extras.push('1d6');
     if(usableProperty(sheet,i,'Ígnea')&&!state.used.includes('Ígnea')){extras.push('1d6');state.used.push('Ígnea');}
     if(pending.activation==='Condutora'){pkCost+=chargePkActivation(2);extras.push('2d6');}
     if(state.retaliation&&!state.used.includes('Retaliação')){extras.push('1d6');state.used.push('Retaliação');extraDetails['retaliacao']={damage:'1d6 físico'};}
    }
    // Brutal: +3 se algum dado-base atingir o máximo natural, uma vez por ataque.
    let brutal=0;const sides=Number(formula.match(/d(\d+)/)?.[1]??0);
    const baseValues=((base.dice as {rolls?:{value:number}[]}[])?.[0]?.rolls??[]).map(r=>r.value);
    if(!transfixante&&usableProperty(sheet,i,'Brutal')&&sides>0&&baseValues.some(v=>v===sides))brutal=3;
    // Efeitos de munição especial no acerto (livro 9.6).
    let ignoreRD=usableProperty(sheet,i,'Penetrante')?2:0;let damageType=p.damageType;
    if(ammoName==='Perfurante'){ignoreRD=Math.max(ignoreRD,2);ammunition['effect']='Ignora 2 RD físico (não acumula com Penetrante).';}
    if(!transfixante){
     if(ammoName==='Serrilhada'){additional+=2;ammunition['effect']='+2 de dano físico.';}
     if(ammoName==='Impacto'){damageType='contundente';ammunition['effect']='Dano alterado para contundente.';}
     if(ammoName==='Incendiária'){extras.push('1d4');ammunition['effect']='+1d4 de dano de fogo.';}
     if(ammoName==='Condutora'){resource('pk',-1);pkCost+=1;extras.push('1d6');ammunition['effect']='1 PK, +1d6 de dano energético.';}
     if(ammoName==='Silvante')ammunition['effect']='Sinal sonoro ao atingir o alvo.';
     if(ammoName==='Corda')ammunition['effect']='Transporta corda de 15 m até o alvo.';
     if(ammoName==='Marcação')ammunition['effect']='Pigmento marca o alvo.';
    }
    // Glacial: 2 PK após acerto, oposto INT/VIG (desempate 4.4); sucesso Lento 1 turno do alvo.
    if(pending.activation==='Glacial'){
     if(pending.targetVigor===null)extraDetails['glacial']={pending:true,note:'Informe o VIG do alvo; PK não cobrado sem efeito.'};
     else{const cost=chargePkActivation(2);pkCost+=cost;
      const test=opposedTest(permanent(sheet,'INT'),pending.targetVigor);
      extraDetails['glacial']={success:test.success,condition:test.success?'Lento':null,duration:test.success?'1 turno do alvo':null,pkCost:cost,opposed:test};}
    }
    // Trovejante: 2 PK após acerto, 1d6 energético em outra criatura adjacente ao alvo.
    if(pending.activation==='Trovejante'){
     if(!pending.adjacentTarget)extraDetails['trovejante']={pending:true,note:'Sem criatura adjacente confirmada; PK não cobrado sem efeito.'};
     else{const cost=chargePkActivation(2);pkCost+=cost;const roll=rollDice('1d6');
      extraDetails['trovejante']={damage:roll.total,damageType:'energético',adjacentTarget:true,pkCost:cost,roll};}
    }
    // Impactante/Gancho: 1 PE após o acerto e oposto; sucesso empurra/puxa 2 m.
    if(pending.activation==='Impactante'){
     const test=opposedTest(permanent(sheet,'FOR'),pending.targetStrength??0);
     extraDetails['impactante']={success:test.success,pushMeters:test.success?2:0,peCost:1,opposed:test};
    }
    if(pending.activation==='Gancho'){
     const defenderValue=pending.defenderAttribute==='AGI'?pending.targetAgility??0:pending.targetStrength??0;
     const test=opposedTest(permanent(sheet,'FOR'),defenderValue);
     extraDetails['gancho']={success:test.success,pullMeters:test.success?2:0,peCost:1,defenderAttribute:pending.defenderAttribute,opposed:test};
    }
    const extraRoll=extras.length?rollDice(extras.join('+')):null;
    damage=base.total+attr+additional+brutal+(extraRoll?.total??0);
    output=`${base.output} + ${pending.attribute}: ${attr} + bônus: ${additional}${brutal?` + Brutal: ${brutal}`:''}${extraRoll?` + ${extraRoll.output}`:''} = ${damage}`;
    details={base,extraRoll,attribute:attr,additional,brutal,damage,damageType,critical:pending.critical,ignoreRD,demolishing:usableProperty(sheet,i,'Demolidora'),...extraDetails};
   }
   // Desgaste convencional só no acerto; arremesso sai da mão acerte ou erre,
   // salvo Retorno (volta à mão livre; sem mão livre, cai aos pés — 9.3).
   let current=items.find(x=>x.id===i.id)??i;
   if(hit)current=structuralDamage(current,1,false);
   let retorno:string|null=null;
   if(pending.thrown){
    if(usableProperty(sheet,i,'Retorno')){
     const handsBusy=items.filter(x=>x.id!==i.id&&x.slot.startsWith('Mão')).length;
     if(handsBusy<2){retorno='mão livre';}
     else{current={...current,slot:'',thrown:true};retorno='aos pés';}
    }else current={...current,slot:'',thrown:true};
   }
   replace(current);
   state.retaliation=false;
   if(pending.activation)state.used.push(pending.activation);
   state.used.push('attack');
   // Ataques extras não encadeiam: só abre oportunidade a partir de ataque convencional.
   let followUpAvailable:string|null=null;
   if(!pending.followUp&&!pending.thrown){
    if(hit&&usableProperty(sheet,i,'Ceifadora')&&!state.used.includes('Ceifadora'))followUpAvailable='Ceifadora';
    else if(hit&&usableProperty(sheet,i,'Transfixante')&&!state.used.includes('Transfixante'))followUpAvailable='Transfixante';
    else if(usableProperty(sheet,i,'Disparo Rápido')&&!state.used.includes('Disparo Rápido'))followUpAvailable='Disparo Rápido';
    if(followUpAvailable)state.followUp={kind:followUpAvailable,itemId:i.id};
   }
   state.pending=null;
   details={...details,hit,output,attack:pending,peCost:pending.cost+(hit?pending.extraPeCost:0),pkCost,ammunition,ammunitionId:pending.ammunitionId,durCost:(hit?1:0)+(pending.activation==='Devastadora'?2:0),thrown:pending.thrown,retorno,followUpAvailable};
   label=`${hit?'Acerto':'Erro'}: ${i.profile.name}`;
   }
  }
  else if(a.kind==='reload'){const i=find(),p=i.profile;if(!p.capacity)throw new Error('Essa arma não exige carregador.');
  if(p.name==='Besta de mão'&&items.filter(x=>x.slot.startsWith('Mão')).length>1)throw new Error('Recarga exige mão livre.');
  const ammo=items.find(x=>x.id===a.ammunitionId);
  if(!ammo||!ammunitionCompatible(p,ammo.profile.name))throw new Error(`Selecione ${p.ammunition} ou munição especial.`);
  const loadedName=p.loadedAmmunition||p.ammunition;
  if(i.loaded>0&&loadedName!==ammo.profile.name)throw new Error(`Carregador com ${loadedName}: esvazie antes de carregar ${ammo.profile.name}.`);
  const n=Math.min(ammo.quantity,p.capacity-i.loaded);if(n<1)throw new Error('Carregador cheio.');
  resource('pe',-1);spend(ammo.id,n);
  replace({...i,loaded:i.loaded+n,profile:{...i.profile,loadedAmmunition:ammo.profile.name}});
  label=`Recarga: ${p.name}`;
  details={ammunition:ammo.profile.name,special:(specialAmmunition as readonly string[]).includes(ammo.profile.name),quantity:n,loaded:i.loaded+n,peCost:1};}
 else if(a.kind==='consume'){const i=find(),p=i.profile;if(p.category!=='Consumíveis')throw new Error('Selecione um consumível.');if(state.conditions.includes('Enjoado'))throw new Error('Enjoado impede consumo voluntário.');const recovery=Object.keys(p.recover).length>0;state.recoveryTimes=state.recoveryTimes.filter(t=>now-t<600000);if(recovery&&(state.recoveryTimes.length>=2||state.inCombat&&state.recoveryCombat>=2))throw new Error('Limite de duas recuperações por combate e a cada 10 minutos.');let pe=state.inCombat?1:0,pk=0;const cost=p.description.match(/PE\/PK: (\d+)\/(\d+)/);if(cost){pe=Number(cost[1]);pk=Number(cost[2]);}const required=p.description.match(/INT: (\d+)/);if(required&&permanent(sheet,'INT')<Number(required[1]))throw new Error('INT insuficiente para o pergaminho.');if(p.description.includes('Custo e efeito:'))pe=Number(p.description.match(/Custo e efeito: (\d+) PE/)?.[1]??pe);resource('pe',-pe);resource('pk',-pk);spend(i.id);const recovered:Record<string,unknown>={};for(const [key,formula] of Object.entries(p.recover)){if(key!=='pv'&&key!=='pe'&&key!=='pk')continue;if(key==='pv'&&state.conditions.includes('Definhando')||key==='pk'&&state.conditions.includes('Drenado'))throw new Error('Condição impede essa recuperação.');const result=rollDice(formula,variables(sheet));resource(key,result.total);recovered[key]=result;}if(recovery){state.recoveryTimes.push(now);if(state.inCombat)state.recoveryCombat+=1;}if(p.description.includes('Duração:')){const duration=Number(p.description.match(/Duração: (\d+)/)?.[1]??0);state.strengthening={name:p.name,expires:state.turn+duration,bonuses:p.bonuses};}
  details={item:p.name,recovered,peCost:pe,pkCost:pk,effect:p.description};label=`Consumido: ${p.name}`;
 }
 else if(a.kind==='turn'){
  state.turn+=1;state.used=[];state.reaction=true;state.totalDefense='';state.counterattack=false;state.retaliation=false;state.repulsoraItem='';state.fortified='';state.followUp=null;
  if(state.strengthening&&state.strengthening.expires<=state.turn)state.strengthening=null;
  // Habilidades sustentadas/temporárias: manutenção PE/PK no início do turno
  // (PK de manutenção sem desconto de Espiritual, que é de ativação). Sem
  // saldo, a habilidade encerra sem saldo negativo. Depois, duração finita
  // decrementa e expira ao zerar; sustentada sem duração fixa não expira.
  const maintenance:Record<string,unknown>[]=[],endedAbilities:Record<string,unknown>[]=[],expiredAbilities:Record<string,unknown>[]=[],regen:Record<string,unknown>[]=[];
  const totals=resourceTotals(sheet);
  const current=()=>sheet.resources??{pv:totals.pv,pe:totals.pe,pk:totals.pk};
  for(const active of [...state.activeAbilities]){
   if(active.maintenancePe||active.maintenancePk){
    if(current().pe<active.maintenancePe||current().pk<active.maintenancePk){
     state.activeAbilities=state.activeAbilities.filter(x=>x!==active);
     endedAbilities.push({abilityId:active.abilityId,name:active.name,reason:'sem saldo para a manutenção',maintenancePe:active.maintenancePe,maintenancePk:active.maintenancePk});
     continue;
    }
    resource('pe',-active.maintenancePe);resource('pk',-active.maintenancePk);
    maintenance.push({abilityId:active.abilityId,name:active.name,peCost:active.maintenancePe,pkCost:active.maintenancePk});
   }
   // Regeneração sustentada: cura após a manutenção (primeira recuperação no
   // turno seguinte à ativação). Dados gravados na ativação como bônus
   // interno stat 'regen' (value=quantidade, group traz as faces).
   const regenEntry=active.bonuses.find(b=>b.stat==='regen');
   if(regenEntry&&regenEntry.value>0){
    const sides=Number(regenEntry.group.match(/d(\d+)$/)?.[1]??6);
    const ability=sheet.progression?.abilities.find(x=>x.id===active.abilityId||x.name===active.abilityId);
    const params=ability?(ability.params??techniqueUse(ability.kind,ability.name,ability.level)):null;
    const attributeValue=params?abilityAttributeValue(sheet,params.attribute):0;
    const roll=rollDice(`${regenEntry.value}d${sides}`);
    const rolled=Math.max(0,roll.total+attributeValue+(params?.flat??0));
    const before=current().pv;
    resource('pv',rolled);
    regen.push({abilityId:active.abilityId,name:active.name,roll,attributeValue,rolled,healed:current().pv-before,before,after:current().pv});
   }
   if(active.remainingTurns>0){
    active.remainingTurns-=1;
    if(active.remainingTurns<=0){
     state.activeAbilities=state.activeAbilities.filter(x=>x!==active);
     expiredAbilities.push({abilityId:active.abilityId,name:active.name});
    }
   }
  }
  details={turn:state.turn,maintenance,endedAbilities,expiredAbilities,regen};
  label='Início do turno';
 }
 else if(a.kind==='combat'){state.inCombat=a.inCombat;state.recoveryCombat=0;state.used=[];state.totalDefense='';state.reaction=true;state.counterattack=false;state.retaliation=false;state.repulsoraItem='';state.fortified='';state.followUp=null;label=a.inCombat?'Combate iniciado':'Combate encerrado';}
 else if(a.kind==='conditions'){state.conditions=a.conditions;label='Condições atualizadas';}
 else if(a.kind==='defense'){const i=find();if(i.profile.entityKind==='ego'&&i.pv===0)throw new Error('Ego em Colapso não defende; Colapso durante Defesa Total encerra a defesa (9.11).');if(i.profile.entityKind==='ego'&&i.profile.entityForm==='humana')throw new Error('Forma humana do Ego: CA 10, sem Defesa Total convencional salvo habilidades específicas (9.11).');if(i.profile.category!=='Escudos'||!i.slot||!functional(i)||!trained(sheet,'Escudos')||permanent(sheet,'FOR')<i.profile.strength)throw new Error('Defesa Total exige escudo funcional, proficiência e FOR suficiente.');if(!state.inCombat)throw new Error('Inicie o combate.');resource('pe',-4);state.totalDefense=i.id;label='Defesa Total';details={peCost:4,shield:i.profile.name,baluarte:usableProperty(sheet,i,'Baluarte')?{caBonus:2,appliesTo:'aliados adjacentes atrás do escudo contra ataques à distância',note:'Não soma cobertura equivalente ou maior (9.3).'}:null};}
 else if(a.kind==='parry'){const i=find();if(i.profile.entityKind==='ego'&&i.pv===0)throw new Error('Ego em Colapso não defende nem apara (9.11).');if(i.profile.entityKind==='ego'&&i.profile.entityForm==='humana')throw new Error('Forma humana do Ego não apara convencionalmente salvo habilidades específicas (9.11).');if(i.profile.entityKind==='aura'&&i.pv===0)throw new Error('Consciência da Aura extinta a 0 PV (9.10).');
  if(!i.slot||!functional(i)||!hasProperty(i,'Aparar')||!trained(sheet,i.profile.proficiency)||(i.profile.category==='Escudos'&&!strengthOk(sheet,i)))throw new Error('Aparar exige equipamento, proficiência e FOR compatíveis.');
  if(!state.reaction)throw new Error('Reação indisponível.');
  if(a.target===null)throw new Error('Informe o resultado do ataque adversário.');
  // Decisão definitiva do Emanuel: ataque crítico NÃO pode ser aparado.
  // Vale para qualquer crítico confirmado do ataque (margem da arma, ex.
  // 19-20), não só 20 natural; attackerNatural20 é aceito como sinônimo
  // legado. A recusa acontece antes de qualquer cobrança de Reação/PE.
  if(a.attackerCritical||a.attackerNatural20)throw new Error('Ataque crítico não pode ser aparado.');
  resource('pe',-3);state.reaction=false;
  {
   const roll=rollDice('1d20+AGI',variables(sheet));const success=roll.total>a.target;
   let wear=0,counterattackAvailable=false;
   if(success){wear=Math.max(1,(a.demolishing?16:8)-i.profile.rde);
    const after=structuralDamage(i,wear,false);replace(after);
    counterattackAvailable=functional(after);if(counterattackAvailable){state.counterattack=true;if(usableProperty(sheet,i,'Retaliação')&&!state.used.includes('Retaliação'))state.retaliation=true;if(usableProperty(sheet,i,'Repulsora')&&!state.used.includes('Repulsora'))state.repulsoraItem=i.id;}}
   details={...roll,success,target:a.target,peCost:3,reactionCost:1,wear,demolishing:a.demolishing,
    attackerCritical:false,counterattackAvailable};
  }
  label=`Aparar: ${i.profile.name}`;}
 else if(a.kind==='receive-damage'){
  // amount é o dano bruto informado. Sem applyRD, preserva o padrão atual (dano final digitado);
  // com applyRD, reduz pelo RD do tipo. Dano mental/veneno/sangramento/ignore-armor não é
  // interceptado pela Defesa Total, não sofre RD e não desgasta a armadura (livro 9.7).
  const grossDamage=Math.max(0,a.amount);let amount=grossDamage;const kind=a.damageKind;
  const physicalOrEnergy=kind==='physical'||kind==='energy';
  let shieldName:string|null=null,shieldStructural=0,shieldExcess:number|null=null;
  const shield=items.find(i=>i.id===state.totalDefense);
  let absorcao:Record<string,unknown>|null=null;
  // Barreira de habilidade ativa absorve antes do PV, e o excedente segue o
  // fluxo atual (escudo/RD/desgaste). Só dano físico/energético consome a
  // reserva: mental/veneno/sangramento/ignore-armor passam direto. Reserva
  // zerada pela absorção encerra aquela entrada ativa.
  let barrierAbsorbed=0;const barrierSources:Record<string,unknown>[]=[];
  if(physicalOrEnergy&&amount>0){
   for(const active of [...state.activeAbilities]){
    if(amount<=0)break;
    if(active.barrier<=0)continue;
    const absorbed=Math.min(active.barrier,amount);
    active.barrier-=absorbed;amount-=absorbed;barrierAbsorbed+=absorbed;
    const ended=active.barrier<=0;
    if(ended)state.activeAbilities=state.activeAbilities.filter(x=>x!==active);
    barrierSources.push({abilityId:active.abilityId,name:active.name,absorbed,remaining:active.barrier,ended});
   }
  }
  if(shield&&functional(shield)&&a.interceptable&&physicalOrEnergy){
   const rde=shield.profile.rde+(usableProperty(sheet,shield,'Reforçada')?2:0);
   shieldStructural=Math.max(0,amount*(a.demolishing?2:1)-rde);
   // Absorção de Impacto (9.8.8): primeiro ataque que acerta o escudo em
   // Defesa Total na rodada reduz 1d6 do dano estrutural após a RDE.
   if(usableProperty(sheet,shield,'Absorção de Impacto')&&!state.used.includes('Absorção de Impacto')){
    const roll=rollDice('1d6');const reduction=Math.min(roll.total,shieldStructural);
    shieldStructural-=reduction;state.used.push('Absorção de Impacto');
    absorcao={roll:roll.total,reduction,shield:shield.profile.name};
   }
   const excess=Math.max(0,shieldStructural-shield.dur-shield.pv);
   const after=structuralDamage(shield,shieldStructural,false);replace(after);
   amount=a.demolishing?Math.floor(excess/2):excess;shieldName=shield.profile.name;shieldExcess=amount;
   if(!functional(after))state.totalDefense='';
  }
  let rdApplied=0;let rdSources:Bonus[]=[];
  if(a.applyRD&&physicalOrEnergy&&amount>0){
   const stat=kind==='physical'?'rdPhysical':'rdEnergy';
   rdSources=(sheet.equipmentEffects??[]).filter(b=>b.stat===stat);
   rdApplied=Math.min(amount,Math.max(0,sumBonuses(sheet.equipmentEffects??[],stat)));
   amount-=rdApplied;
  }
  // Amortecedora/Isolante: −2 no primeiro ataque da rodada, após RD. O marcador em state.used
  // é limpo no início do turno do próprio personagem (aproximação da rodada, documentada).
  const armor=items.find(i=>i.slot==='Armadura'&&functional(i));
  const cushionProperty=kind==='physical'?'Amortecedora':kind==='energy'?'Isolante':null;
  let cushion:Record<string,unknown>|null=null;
  if(cushionProperty&&armor&&usableProperty(sheet,armor,cushionProperty)&&!state.used.includes(cushionProperty)&&amount>0){
   const reduction=Math.min(2,amount);amount-=reduction;state.used.push(cushionProperty);
   cushion={property:cushionProperty,reduction,armor:armor.profile.name};
  }
  // Absorvente (9.3): 2 PK reduzem 2d6 de dano energético recebido após o
  // RD, uma vez por rodada. Sem dano restante, nada é cobrado.
  let absorbent:Record<string,unknown>|null=null;
  if(a.absorbent){
   if(kind!=='energy')throw new Error('Absorvente só reduz dano energético.');
   const source=items.find(i=>i.slot&&functional(i)&&usableProperty(sheet,i,'Absorvente')&&!(i.quality==='Mágica'&&i.profile.category==='Acessórios'&&!i.bound));
   if(!source)throw new Error('Nenhum equipamento equipado com Absorvente (vinculado, se acessório mágico).');
   if(state.used.includes('Absorvente'))throw new Error('Absorvente já utilizada nesta rodada.');
   if(amount>0){
    const pkCost=chargePkActivation(2);
    const roll=rollDice('2d6');const reduction=Math.min(roll.total,amount);
    amount-=reduction;state.used.push('Absorvente');
    absorbent={source:source.profile.name,roll:roll.total,reduction,pkCost};
   }else absorbent={source:source.profile.name,roll:0,reduction:0,pkCost:0,note:'Sem dano restante: PK não cobrado.'};
  }
  const current=sheet.resources?.pv??resourceTotals(sheet).pv;
  sheet.resources={...(sheet.resources??{pv:current,pe:resourceTotals(sheet).pe,pk:resourceTotals(sheet).pk}),pv:Math.max(0,current-amount)};
  // Desgaste da armadura: metade do dano final pessoal (piso) − RDE; Demolidora usa o integral − RDE.
  let armorStructural=0;
  if(amount>0&&a.interceptable&&physicalOrEnergy&&armor){
   const structuralBase=a.demolishing?amount:Math.floor(amount/2);
   armorStructural=Math.max(0,structuralBase-armor.profile.rde);
   replace(structuralDamage(armor,structuralBase));
  }
  details={damageKind:kind,grossDamage,interceptable:a.interceptable,demolishing:a.demolishing,
   shield:shieldName,structural:shieldStructural,shieldStructural,excess:shieldExcess,shieldExcess,
   applyRD:a.applyRD,rdApplied,rdSources,cushion,absorcao,absorbent,barrierAbsorbed,barrierSources,personalDamage:amount,
   armor:armor?.profile.name??null,armorStructural,before:current,after:sheet.resources.pv};
  label='Dano recebido';}
  else if(a.kind==='recover-thrown'){
   // Recuperação (9.6): armas arremessadas são recuperadas individualmente
   // quando acessíveis — declaração do jogador/mestre, sem retorno automático.
   const i=find();
   if(!i.thrown)throw new Error('Esse item não está arremessado.');
   if(!a.adjacentTarget)throw new Error('Declare que a arma está acessível para recuperação (adjacentTarget).');
   const recovered={...i,thrown:false,slot:''};
   replace(recovered);
   if(a.slot)items=equipItem(sheet,items,i.id,a.slot);
   details={item:i.profile.name,accessible:true,equippedSlot:a.slot||null};
   label=`Recuperado: ${i.profile.name}`;
  }
  else if(a.kind==='release'){
   const i=find();
   if(!i.occupied)throw new Error('Esse equipamento não está ocupado.');
   replace({...i,occupied:false});
   details={item:i.profile.name,reason:a.reason};
   label=`Liberado: ${i.profile.name}`;
  }
  else if(a.kind==='move'){
   // Movimento convencional (5.9): 1 PE até o deslocamento; armadura sem FOR
   // ou sem proficiência +1 PE sem duplicar (9.3/9.7); Articulada: primeiro
   // movimento do combate gratuito (9.3). Mover encerra Fortificação.
   if(!state.inCombat)throw new Error('Movimento convencional é ação de combate: inicie o combate.');
   const movement=resourceTotals(sheet).movement;
   if(movement===null)throw new Error('Deslocamento da Arma de Ego segue a ficha do portador.');
   if(a.distance<=0||a.distance>movement)throw new Error(`Distância deve ser maior que zero e até o deslocamento (${movement} m).`);
   const armor=items.find(x=>x.slot==='Armadura'&&functional(x));
   const armorPenalty=armor&&!(strengthOk(sheet,armor)&&proficiencyOk(sheet,armor))?1:0;
   let cost=1+armorPenalty;let articulada=false;
   if(armor&&usableProperty(sheet,armor,'Articulada')&&!state.used.includes('Articulada')){
    cost=0;articulada=true;state.used.push('Articulada');
   }
   resource('pe',-cost);
   const fortificationEnded=Boolean(state.fortified);state.fortified='';
   details={distance:a.distance,movement,peCost:cost,armorPenalty:articulada?0:armorPenalty,articulada,fortificationEnded};
   label='Movimento';
  }
  else if(a.kind==='rest'){
   // Descansos (6.6): breve 30 min (PE total, metade dos PV máximos, sem PK);
   // longo 8 h (PV/PE/PK totais, −1 grau de Exaustão, 1 vez a cada 24 h).
   // Autorrestauradora +5 DUR e Recuperação +1d6 PV entram aqui (9.3/9.9).
   if(isEgo(sheet))throw new Error('Descanso da Arma de Ego segue regra própria (9.11), fora desta ação.');
   if(state.inCombat)throw new Error('Não é possível descansar em combate.');
   const totals=resourceTotals(sheet);
   const current=sheet.resources??{pv:totals.pv,pe:totals.pe,pk:totals.pk};
   const blockedPv=state.conditions.includes('Definhando');
   const blockedPk=state.conditions.includes('Drenado');
   if(a.restType==='short'){
    if(a.minutes<30)throw new Error('Descanso Breve exige 30 minutos de repouso (6.6).');
    let recovery:Record<string,unknown>|null=null;let pvGain=blockedPv?0:Math.floor(totals.pv/2);
    const source=items.find(i=>i.slot&&functional(i)&&hasProperty(i,'Recuperação')&&!(i.quality==='Mágica'&&i.profile.category==='Acessórios'&&!i.bound));
    if(source&&!blockedPv){const roll=rollDice('1d6');pvGain+=roll.total;recovery={source:source.profile.name,roll:roll.total};}
    sheet.resources={pv:Math.min(totals.pv,current.pv+pvGain),pe:totals.pe,pk:current.pk};
    details={restType:'short',minutes:a.minutes,pvRecovered:sheet.resources.pv-current.pv,peRecovered:totals.pe-current.pe,pkRecovered:0,recovery,blockedPv};
    label='Descanso Breve';
   }else{
    if(a.minutes<480)throw new Error('Descanso Longo exige 8 horas de repouso (6.6).');
    if(state.lastLongRest&&now-state.lastLongRest<86400000)throw new Error('Benefícios do Descanso Longo só uma vez a cada 24 horas (6.6).');
    sheet.resources={pv:blockedPv?current.pv:totals.pv,pe:totals.pe,pk:blockedPk?current.pk:totals.pk};
    const restored:string[]=[];
    items=items.map(i=>{
     if(functional(i)&&hasProperty(i,'Autorrestauradora')&&i.dur<i.profile.dur){
      restored.push(i.profile.name);
      return {...i,dur:Math.min(i.profile.dur,i.dur+5)};
     }
     return i;
    });
    const exhaustion=['Exaustão III','Exaustão II','Exaustão I'];
    const grade=exhaustion.find(g=>state.conditions.includes(g));
    if(grade){
     state.conditions=state.conditions.filter(c=>c!==grade);
     const lower=grade==='Exaustão III'?'Exaustão II':grade==='Exaustão II'?'Exaustão I':null;
     if(lower)state.conditions.push(lower);
    }
    state.lastLongRest=now;state.used=[];
    details={restType:'long',minutes:a.minutes,pvRecovered:sheet.resources.pv-current.pv,peRecovered:totals.pe-current.pe,pkRecovered:sheet.resources.pk-current.pk,autorrestauradora:restored,exhaustionReduced:grade??null,blockedPv,blockedPk};
    label='Descanso Longo';
   }
  }
  else if(a.kind==='aura-property'){
   // Propriedade de Aura (9.10): exige cooperação da consciência, declarada e
   // confirmada na mesa; usa recursos/atributos do portador e não concede
   // turno autônomo. Custo/efeito seguem o texto registrado da propriedade e
   // são resolvidos com o mestre — nada é cobrado automaticamente aqui.
   const i=find();
   if(i.quality!=='Aura'||!i.profile.entityId)throw new Error('Propriedade de Aura só existe em entidade Aura cadastrada pelo mestre (9.10).');
   if(i.pv===0)throw new Error('Consciência da Aura extinta a 0 PV: a propriedade não se manifesta (9.10).');
   if(!i.slot)throw new Error('Empunhe a Arma de Aura para declarar sua propriedade (qualquer personagem capaz pode empunhar o perfil convencional, 9.10).');
   if(!a.cooperation)throw new Error('A Propriedade de Aura exige cooperação da consciência (9.10): declare a intenção e confirme a cooperação antes de ativar.');
   if(!a.reason.trim())throw new Error('Declare como a Propriedade de Aura é ativada (motivo/contexto).');
   details={entityId:i.profile.entityId,auraProperty:i.profile.auraProperty,cooperation:true,declaration:a.reason,manual:true,note:'Custo, teste e efeito conforme a propriedade registrada, resolvidos com o mestre; recursos e atributos são do portador e não há turno autônomo (9.10).'};
   label=`Propriedade de Aura: ${i.profile.name}`;
  }
  else if(a.kind==='maneuver'){
   // Manobras (5.12) com bônus de propriedade: Desequilibrar 2 PE AGI/AGI e
   // Desarmar 3 PE AGI contra FOR/AGI do defensor. Tamanho segue com o mestre.
   const i=find();
   if(!i.slot||!functional(i))throw new Error('Equipe o equipamento da manobra.');
   if(a.label==='Desequilibrar'){
    if(!usableProperty(sheet,i,'Desequilibrante'))throw new Error('Desequilibrar com bônus exige Desequilibrante utilizável.');
    if(a.targetAgility===null)throw new Error('Informe a AGI do alvo (targetAgility).');
    resource('pe',-2);
    const test=opposedTest(permanent(sheet,'AGI')+2,a.targetAgility);
    details={maneuver:'Desequilibrar',property:'Desequilibrante',bonus:2,peCost:2,success:test.success,condition:test.success?'Desequilibrado':null,opposed:test};
    label=`Desequilibrar: ${i.profile.name}`;
   }else if(a.label==='Desarmar'){
    if(!usableProperty(sheet,i,'Desarmante'))throw new Error('Desarmar com bônus exige Desarmante utilizável.');
    const defenderValue=a.defenderAttribute==='AGI'?a.targetAgility:a.targetStrength;
    if(defenderValue===null)throw new Error(`Informe a ${a.defenderAttribute} do defensor.`);
    resource('pe',-3);
    const test=opposedTest(permanent(sheet,'AGI')+2,defenderValue);
    details={maneuver:'Desarmar',property:'Desarmante',bonus:2,peCost:3,success:test.success,defenderAttribute:a.defenderAttribute,opposed:test};
    label=`Desarmar: ${i.profile.name}`;
   }else throw new Error('Manobra não automatizada: resolver com o mestre, sem cobrança.');
  }
  else if(a.kind==='property'){
   const i=find();const name=a.activation;
   if(name==='Interposição'){
    if(i.profile.category!=='Escudos'||!i.slot||!functional(i)||!usableProperty(sheet,i,'Interposição'))throw new Error('Interposição exige escudo equipado com a propriedade utilizável.');
    if(!a.adjacentTarget)throw new Error('Declare o aliado adjacente interceptado (adjacentTarget).');
    if(a.target===null)throw new Error('Informe o resultado do ataque adversário.');
    if(a.amount<=0)throw new Error('Informe o dano do ataque interceptado.');
    if(!state.reaction)throw new Error('Reação indisponível.');
    resource('pe',-3);state.reaction=false;
    const ca=resourceTotals(sheet).ca;
    const hit=a.target>=ca;
    let structural=0,excess=0;
    if(hit){
     structural=Math.max(0,a.amount-i.profile.rde);
     excess=Math.max(0,structural-i.dur-i.pv);
     replace(structuralDamage(i,structural,false));
    }
    details={property:name,peCost:3,reactionCost:1,ca,attackerResult:a.target,hit,shield:i.profile.name,structural,excess,excessNote:excess?'Excedente além do escudo: o livro não define destino na Interposição — resolver com o mestre.':null};
    label=`Interposição: ${i.profile.name}`;
   }else if(name==='Fortificação'){
    if(i.profile.category!=='Escudos'||!i.slot||!functional(i)||!usableProperty(sheet,i,'Fortificação'))throw new Error('Fortificação exige escudo equipado com a propriedade utilizável.');
    resource('pe',-2);state.fortified=i.id;
    details={property:name,peCost:2,shield:i.profile.name,caRangedBonus:2,partialCoverBehind:true,until:'início do próximo turno ou mover'};
    label=`Fortificação: ${i.profile.name}`;
   }else if(name==='Espinhosa'){
    if(!i.slot||!functional(i)||!usableProperty(sheet,i,'Espinhosa'))throw new Error('Espinhosa exige armadura equipada com a propriedade utilizável.');
    if(!a.adjacentTarget)throw new Error('Declare que o agarrador teve sucesso (adjacentTarget).');
    if(state.used.includes('Espinhosa'))throw new Error('Espinhosa já utilizada nesta rodada.');
    const roll=rollDice('1d6');state.used.push('Espinhosa');
    details={property:name,damage:roll.total,damageType:'perfurante',roll};
    label=`Espinhosa: ${i.profile.name}`;
   }else if(name==='Repulsora'){
    if(state.repulsoraItem!==i.id)throw new Error('Repulsora só após Aparar bem-sucedido com este escudo, em vez do contra-ataque.');
    if(a.targetStrength===null)throw new Error('Informe a FOR do agressor (targetStrength).');
    if(state.used.includes('Repulsora'))throw new Error('Repulsora já utilizada nesta rodada.');
    resource('pe',-1);
    const test=opposedTest(permanent(sheet,'FOR'),a.targetStrength);
    state.used.push('Repulsora');state.repulsoraItem='';state.counterattack=false;state.retaliation=false;
    details={property:name,peCost:1,success:test.success,pushMeters:test.success?3:0,opposed:test};
    label=`Repulsora: ${i.profile.name}`;
   }else if(name==='Ocultável'){
    if(!hasProperty(i,'Ocultável'))throw new Error('Esse item não é Ocultável.');
    if(i.slot)throw new Error('Desequipe a arma para ocultá-la no corpo.');
    if(a.target===null)throw new Error('Informe a CD para ocultar a arma.');
    const b=skillBonus(sheet,'Ladinagem');
    const roll=rollDice('1d20 + AGI + Treinamento + Modificador',{...variables(sheet),TREINAMENTO:b.training,MODIFICADOR:3});
    details={property:name,skill:'Ladinagem',bonus:3,...roll,dc:a.target,success:roll.total>=a.target};
    label=`Ocultar: ${i.profile.name}`;
   }else if(name==='Ancorada'){
    if(!i.slot||!functional(i)||!usableProperty(sheet,i,'Ancorada'))throw new Error('Ancorada exige equipamento equipado com a propriedade utilizável.');
    if(a.attribute!=='FOR'&&a.attribute!=='AGI')throw new Error('Declare o atributo de resistência (FOR ou AGI).');
    if(a.targetModifier===null)throw new Error('Informe o modificador do atacante (targetModifier).');
    const test=opposedTest(a.targetModifier,permanent(sheet,a.attribute)+2);
    details={property:name,bonus:2,attribute:a.attribute,success:!test.success,opposed:test};
    label=`Ancorada: ${i.profile.name}`;
   }else if(name==='Flexível'){
    if(!i.slot||!functional(i)||!usableProperty(sheet,i,'Flexível'))throw new Error('Flexível exige armadura equipada com a propriedade utilizável.');
    if(!a.attribute)throw new Error('Declare o atributo do teste de escapar (a situação o define).');
    if(a.targetModifier===null)throw new Error('Informe o modificador de quem contém (targetModifier).');
    resource('pe',-2); // Escapar (5.12)
    const test=opposedTest(permanent(sheet,a.attribute)+2,a.targetModifier);
    if(test.success){
     if(state.conditions.includes('Imobilizado'))state.conditions=[...state.conditions.filter(c=>c!=='Imobilizado'),'Agarrado'];
     else state.conditions=state.conditions.filter(c=>c!=='Agarrado'&&c!=='Preso');
    }
    details={property:name,bonus:2,peCost:2,attribute:a.attribute,success:test.success,opposed:test,conditions:state.conditions};
    label=`Escapar (Flexível): ${i.profile.name}`;
   }else throw new Error('Propriedade manual/pendente: resolver com o mestre, sem cobrança.');
  }
  else if(a.kind==='ability'){
   // Uso de habilidade parametrizada (Única com params) ou técnica oficial
   // estruturada (Comum/Física). Legada sem params e sem técnica estruturada,
   // ou manualUse, nunca cobra automaticamente: uso manual com o mestre.
   const ability=(sheet.progression?.abilities??[]).find(x=>x.id===a.abilityId)
    ??(sheet.progression?.abilities??[]).find(x=>x.name===a.abilityId);
   if(!ability)throw new Error('Habilidade não encontrada na ficha.');
   const useLevel=a.useLevel||ability.level;
   if(useLevel>ability.level)throw new Error(`Nível ${useLevel} acima do aprendido (${ability.level}) em ${ability.name}.`);
   // Nível inferior de técnica oficial usa os custos próprios daquele nível;
   // no nível aprendido, params registrados prevalecem sobre o catálogo.
   const structured=techniqueUse(ability.kind,ability.name,useLevel);
   const params=(useLevel<ability.level&&structured)?structured:(ability.params??structured);
   if(!params)throw new Error(`${ability.name} não parametrizada — uso manual com o mestre, sem cobrança automática.`);
   if(params.manualUse)throw new Error(`${ability.name}: uso manual com o mestre, sem cobrança automática.`);
   if(params.type==='passiva')throw new Error(`${ability.name} é passiva: já está ativa, sem custo de ativação.`);
   // INT permanente mínima do nível usado (7.3): redução abaixo do mínimo
   // impede o uso sem apagar o conhecimento. Física não exige INT.
   if(ability.kind==='unique'||ability.kind==='karma'){
    const minimum=intelligenceMinimum[useLevel]??0;
    if(permanent(sheet,'INT')<minimum)throw new Error(`INT permanente ${permanent(sheet,'INT')} abaixo do mínimo ${minimum} para usar ${ability.name} no nível ${useLevel}.`);
   }
   const entersActive=params.type==='sustentada'||params.maintenancePe>0||params.maintenancePk>0
    ||params.durationTurns>0||['barreira','rd','ca','bonus'].includes(params.effectKind);
   if(entersActive&&state.activeAbilities.some(x=>x.abilityId===ability.id))
    throw new Error(`${ability.name} já está ativa: encerre-a antes de ativar de novo.`);
   if(params.reactionCost&&!state.reaction)throw new Error('Reação indisponível.');
   // Valida todos os saldos antes de debitar qualquer recurso.
   const totals=resourceTotals(sheet);
   const current=sheet.resources??{pv:totals.pv,pe:totals.pe,pk:totals.pk};
   if(current.pe<params.activationPe)throw new Error('PE insuficiente.');
   if(current.pk<pkCostPreview(params.activationPk))throw new Error('PK insuficiente.');
   resource('pe',-params.activationPe);
   const pkCost=params.activationPk>0?chargePkActivation(params.activationPk):0;
   if(params.reactionCost)state.reaction=false;
   const attributeValue=abilityAttributeValue(sheet,params.attribute);
   const effect:Record<string,unknown>={};
   let activeEntry:CombatState['activeAbilities'][number]|null=null;
   const registerActive=(bonuses:Bonus[],barrier=0)=>{
    activeEntry={abilityId:ability.id,name:ability.name,
     remainingTurns:params.type==='sustentada'?params.durationTurns:(params.durationTurns||1),
     barrier,maintenancePe:params.maintenancePe,maintenancePk:params.maintenancePk,bonuses};
    state.activeAbilities.push(activeEntry);
    effect['active']=activeEntry;
   };
   if(params.effectKind==='dano'&&params.type!=='sustentada'){
    const roll=params.diceCount>0?rollDice(`${params.diceCount}d${params.diceSides}`):null;
    const total=Math.max(0,(roll?.total??0)+attributeValue+params.flat);
    Object.assign(effect,{roll,diceTotal:roll?.total??0,attribute:params.attribute,attributeValue,flat:params.flat,total,damage:total,
     output:`${params.diceCount>0?`${params.diceCount}d${params.diceSides}: ${roll?.total}`:'sem dados'}${params.attribute?` + ${params.attribute}: ${attributeValue}`:''}${params.flat?` + fixo: ${params.flat}`:''} = ${total}`});
    if(params.maintenancePe>0||params.maintenancePk>0)registerActive(drawbackEntry(ability.name,params));
   }else if(params.effectKind==='cura'&&params.type!=='sustentada'){
    const roll=params.diceCount>0?rollDice(`${params.diceCount}d${params.diceSides}`):null;
    const rolled=Math.max(0,(roll?.total??0)+attributeValue+params.flat);
    const before=(sheet.resources??current).pv;
    resource('pv',rolled);
    const after=sheet.resources?.pv??before;
    Object.assign(effect,{roll,diceTotal:roll?.total??0,attribute:params.attribute,attributeValue,flat:params.flat,rolled,healed:after-before,before,after});
    if(params.maintenancePe>0||params.maintenancePk>0)registerActive(drawbackEntry(ability.name,params));
   }else if(params.effectKind==='cura'){
    // Sustentada: sem cura imediata; recupera no início dos turnos seguintes
    // após a manutenção. Dados gravados como bônus interno 'regen'.
    const bonuses:Bonus[]=[...drawbackEntry(ability.name,params)];
    if(params.diceCount>0)bonuses.push({source:ability.name,stat:'regen',value:params.diceCount,group:`ability:regen:d${params.diceSides}`});
    registerActive(bonuses);
    Object.assign(effect,{regen:{diceCount:params.diceCount,diceSides:params.diceSides,attribute:params.attribute,attributeValue},
     note:'Primeira recuperação no início do próximo turno, após a manutenção.'});
   }else if(['barreira','rd','ca','bonus'].includes(params.effectKind)){
    const bonuses=[...abilityBonusEntries(sheet,ability.name,params,'ability'),...drawbackEntry(ability.name,params)];
    const barrier=params.effectKind==='barreira'?Math.max(0,params.flat+attributeValue):0;
    registerActive(bonuses,barrier);
    Object.assign(effect,{bonuses,barrier,attribute:params.attribute,attributeValue,flat:params.flat});
    if(params.diceCount>0)Object.assign(effect,{dice:{count:params.diceCount,sides:params.diceSides},
     note:'Parcela em dados por acerto/uso registrada; rolagem com o mestre.'});
   }else{
    // condicao/manual parametrizado: cobra e registra; efeito narrativo
    // declarado, resolvido com o mestre. Sustentada entra ativa para a
    // manutenção ser cobrada nos turnos seguintes.
    if(entersActive){
     const bonuses=[...(params.stat?abilityBonusEntries(sheet,ability.name,params,'ability'):[]),...drawbackEntry(ability.name,params)];
     registerActive(bonuses);
    }
    Object.assign(effect,{manual:true,condition:params.condition||null,cd:params.cd||null,
     resistanceAttribute:params.resistanceAttribute||null,flat:params.flat,
     note:'Efeito declarado resolvido com o mestre; custos cobrados e uso registrado.'});
    if(params.effectKind==='dano')Object.assign(effect,{dice:{count:params.diceCount,sides:params.diceSides},
     note:'Dano sustentado por acerto/turno registrado; rolagem com o mestre.'});
   }
   const note=(params as {note?:string}).note;
   details={abilityId:ability.id,name:ability.name,kind:ability.kind,level:ability.level,useLevel,
    category:params.category,type:params.type,effectKind:params.effectKind,
    peCost:params.activationPe,pkCost,reactionCost:params.reactionCost,
    maintenancePe:params.maintenancePe,maintenancePk:params.maintenancePk,
    rangeM:params.rangeM,radiusM:params.radiusM,durationTurns:params.durationTurns,
    inReview:Boolean((params as {inReview?:boolean}).inReview),...(note?{techniqueNote:note}:{}),...effect};
   label=`Habilidade: ${ability.name}${ability.kind==='karma'?` ${['','I','II','III'][useLevel]??useLevel}`:''}`;
  }
  else if(a.kind==='end-ability'){
   const active=state.activeAbilities.find(x=>x.abilityId===a.abilityId)
    ??state.activeAbilities.find(x=>x.name===a.abilityId);
   if(!active)throw new Error('Habilidade não está ativa.');
   state.activeAbilities=state.activeAbilities.filter(x=>x!==active);
   details={abilityId:active.abilityId,name:active.name,ended:true,barrier:active.barrier};
   label=`Encerrar: ${active.name}`;
  }

 if(state.fortified&&!items.some(i=>i.id===state.fortified&&i.slot&&functional(i)))state.fortified='';
 refresh();items=items.map(i=>!functional(i)?{...i,bound:false}:i);state.thrownItems=items.filter(i=>i.thrown).map(i=>i.id);state.occupiedItems=items.filter(i=>i.occupied).map(i=>i.id);details={...details,resourcesBefore:original.resources,resourcesAfter:sheet.resources};return {sheet,items,state,details,label,wallet:walletAfter,moneyDeltaNr};
}

import { attributes,permanent,resourceTotals,normalizeResources,skills,isEgo,type Sheet } from './rules';
import { combatStateSchema,type CombatState,type Item,type Bonus,type SheetAction } from './combat-model';
import { itemModels,modelProfile,createItem,itemState,legacyNames } from './item-catalog';
import { equipment } from './equipment';
import { rollDice } from './dice';
export const skillGrades=['Destreinado','Treinado','Experiente','Expert'];
// Munições especiais do livro 9.6: qualquer arma com munição convencional aceita uma destas.
export const specialAmmunition=['Perfurante','Serrilhada','Impacto','Incendiária','Silvante','Condutora','Corda','Marcação'] as const;
export function ammunitionCompatible(profile:{ammunition:string},ammoName:string){
 return Boolean(profile.ammunition)&&(ammoName===profile.ammunition||(specialAmmunition as readonly string[]).includes(ammoName));
}
// Propriedades com efeito mecânico automatizado no backend. As demais são texto/manual:
// ativação voluntária fora da lista permitida é rejeitada sem cobrar custo (resolução com o mestre).
export const automatedProperties=['Pesada','Duas Mãos','Acrobática','Alcance','Poderosa','Brutal','Penetrante','Letal','Demolidora','Veloz','Devastadora','Investida','Aparar','Guarda Total','Reforçada','Precisão','Recarga','Repetidora','Amortecedora','Isolante','Incômoda','Ígnea','Glacial','Trovejante','Condutora'];
export const manualProperties=['Leve','Versátil','Arremessável','Ocultável','Ceifadora','Impactante','Desequilibrante','Desarmante','Gancho','Enredante','Guarda Aprimorada','Ancorada','Interposição','Baluarte','Disparo Rápido','Transfixante','Flexível','Silenciosa','Articulada','Revestida','Espinhosa','Retorno','Absorvente','Autorrestauradora','Espiritual','Repulsora','Absorção de Impacto','Fortificação','Retaliação','Exótica','Vitalidade','Vigor Espiritual','Fôlego','Mobilidade','Proteção Física','Proteção Espiritual','Precisão Espiritual','Concentração','Recuperação','Percepção Espiritual'];
export function propertyStatus(name:string):'automatizada'|'manual'{
 return automatedProperties.includes(name)?'automatizada':'manual';
}
export function sumBonuses(bonuses:Bonus[],stat:string){const groups=new Map<string,number>();for(const b of bonuses.filter(b=>b.stat===stat)){const prev=groups.get(b.group);groups.set(b.group,prev===undefined?b.value:Math.max(prev,b.value));}return [...groups.values()].reduce((n,v)=>n+v,0);}
export function functional(item:Item){return item.profile.pv===0||item.pv>0;}
export function trained(sheet:Sheet,prof:string){return sheet.proficiencies.includes(prof)||Boolean(sheet.progression?.proficiencies.includes(prof));}
export function equipmentBonuses(sheet:Sheet,items:Item[],state:CombatState):Bonus[]{
 const all:Bonus[]=[...state.bonuses,...(state.strengthening?.bonuses??[])];const add=(i:Item,stat:string,value:number,group:string)=>all.push({source:i.profile.name,stat,value,group});
 for(const i of items.filter(i=>i.slot&&functional(i))){const p=i.profile;if(i.quality==='Mágica'&&p.category==='Acessórios'&&!i.bound)continue;
  const qualified=(!p.strength||permanent(sheet,'FOR')>=p.strength)&&(!p.proficiency||trained(sheet,p.proficiency));
  if(p.slot==='Armadura'){add(i,'ca',p.ca,'armor');add(i,'rdPhysical',p.rdPhysical,'armor');add(i,'rdEnergy',p.rdEnergy,'armor');add(i,'movement',p.movement-(qualified?0:2),'armor');}
  if(p.category==='Escudos'&&qualified){add(i,'ca',p.ca,'shield');add(i,'movement',p.movement,'shield');}
  for(const b of p.bonuses)all.push({...b,source:p.name});
 }
 return all;
}
export function skillBonus(sheet:Sheet,name:string){const row=skills.find(([n])=>n===name);if(!row)throw new Error('Perícia inválida.');const grade=sheet.progression?.skills[name]??(sheet.skills.includes(name)?1:0);const attribute=permanent(sheet,row[1]);const extra=sumBonuses(sheet.equipmentEffects??[],`skill:${name}`);return {grade,attribute,training:grade*3,extra,total:attribute+grade*3+extra,attributeName:row[1]};}
export function structuralDamage(item:Item,damage:number,reduce=true){const amount=Math.max(0,Math.floor(damage)-(reduce?item.profile.rde:0));const spent=Math.min(item.dur,amount);return {...item,dur:item.dur-spent,pv:Math.max(0,item.pv-(amount-spent))};}
export function upgradeProfile(item:Item,quality:Item['quality']){if(!((item.quality==='Mundana'&&quality==='Ferro')||(item.quality==='Ferro'&&quality==='Mágica')))throw new Error('Aprimoramento permitido: Mundana → Ferro → Mágica.');const model=itemModels.find(m=>m.id===item.model_id);if(!model)throw new Error('Modelo indisponível.');const p=modelProfile(model,quality,item.material);return {...item,quality,profile:{...p,loadedAmmunition:item.profile.loadedAmmunition},pv:Math.max(0,p.pv-(item.profile.pv-item.pv)),dur:Math.max(0,p.dur-(item.profile.dur-item.dur))};}
export function equipItem(sheet:Sheet,items:Item[],id:string,slot:string){const i=items.find(i=>i.id===id);if(!i||!functional(i))throw new Error('Equipamento destruído ou ausente.');if(i.quantity!==1)throw new Error('Divida a pilha antes de equipar.');const p=i.profile;
 if(p.slot==='Armadura'&&slot!=='Armadura')throw new Error('Escolha o espaço de armadura.');if(p.slot&&p.slot!=='Armadura'&&p.slot!=='Anel esquerdo'&&p.slot!==slot)throw new Error('Espaço incompatível.');if(p.slot==='Anel esquerdo'&&!['Anel esquerdo','Anel direito'].includes(slot))throw new Error('Escolha um espaço de anel.');if(!p.slot&&!['Mão direita','Mão esquerda'].includes(slot))throw new Error('Item sem espaço compatível.');
 if(p.damage&&p.strength>permanent(sheet,'FOR'))throw new Error(`Requisito: FOR ${p.strength}.`);
 const two=p.natural.some(n=>n.startsWith('Duas Mãos')||n.startsWith('Pesada'));const occupied=items.filter(x=>x.id!==id&&x.slot);
 if(occupied.some(x=>x.slot===slot))throw new Error('Espaço ocupado. Desequipe o item atual.');
 if(['Mão direita','Mão esquerda'].includes(slot)&&(two&&occupied.some(x=>x.slot.startsWith('Mão'))||occupied.some(x=>x.slot.startsWith('Mão')&&x.profile.natural.some(n=>n.startsWith('Duas Mãos')||n.startsWith('Pesada')))))throw new Error('As duas mãos precisam estar livres.');
 return items.map(x=>x.id===id?{...x,slot}:x);
}
export function bindItem(items:Item[],id:string){const i=items.find(x=>x.id===id);if(!i||i.quality!=='Mágica'||i.profile.category!=='Acessórios'||!functional(i))throw new Error('Vinculação exige acessório mágico funcional.');if(!i.bound&&items.filter(x=>x.bound&&functional(x)).length>=4)throw new Error('Limite de quatro acessórios mágicos vinculados.');return items.map(x=>x.id===id?{...x,bound:!x.bound}:x);}
export function migrateLegacy(sheet:Sheet):{items:Item[];unresolved:string[]}{const items:Item[]=[],unresolved:string[]=[];
 for(const row of sheet.inventory){const name=legacyNames[row.id];const old=equipment.find(e=>e.id===row.id);const model=itemModels.find(m=>m.name===name&&(!old||m.quality===old.quality))??itemModels.find(m=>m.name===name);
  if(!model){unresolved.push(`${row.quantity} × ${old?.name??row.id}`);continue;}const quality=(old?.quality??model.quality) as Item['quality'];const first=createItem(model,quality);
  if(first.profile.pv>0){for(let n=0;n<row.quantity;n++)items.push(n===0?first:createItem(model,quality));}else items.push({...first,quantity:row.id==='arrows'?row.quantity*40:row.quantity});
 }
 // The free creation kit stays visible separately and is not silently duplicated.
 return {items,unresolved};
}
function variables(sheet:Sheet){return Object.fromEntries(attributes.map(a=>[a,permanent(sheet,a)]));}
const die=(sides:number)=>Math.floor(rollDice(`1d${sides}`).total);
const baseDice=(formula:string,multiplier=1)=>formula.replace(/(\d*)d(\d+)/g,(_,count:string,sides:string)=>`${Number(count||1)*multiplier}d${sides}`);
export function applySheetAction(original:Sheet,originalItems:Item[],originalState:CombatState,a:SheetAction,admin:boolean,now=Date.now()){
 let sheet=structuredClone(original),items=structuredClone(originalItems),state=combatStateSchema.parse(structuredClone(originalState));let details:Record<string,unknown>={reason:a.reason};let label=a.label||a.kind;
 const refresh=()=>{sheet.equipmentEffects=equipmentBonuses(sheet,items,state);sheet=normalizeResources(sheet,false);};refresh();
 const resource=(key:'pv'|'pe'|'pk',delta:number)=>{const totals=resourceTotals(sheet);const current=sheet.resources??{pv:totals.pv,pe:totals.pe,pk:totals.pk};if(delta<0&&current[key]<-delta)throw new Error(`${key.toUpperCase()} insuficiente.`);sheet.resources={...current,[key]:Math.min(totals[key],Math.max(0,current[key]+delta))};};
 const find=()=>{const i=items.find(x=>x.id===a.itemId);if(!i)throw new Error('Item não encontrado.');return i;};
 const replace=(item:Item)=>{items=items.map(i=>i.id===item.id?item:i);};
 const spend=(id:string,n=1)=>{const i=items.find(i=>i.id===id);if(!i||i.quantity<n)throw new Error('Quantidade insuficiente.');if(i.slot)throw new Error('Desequipe antes de consumir ou remover.');items=i.quantity===n?items.filter(x=>x.id!==id):items.map(x=>x.id===id?{...x,quantity:x.quantity-n}:x);};
 if(state.pending&&!['confirm-attack'].includes(a.kind))throw new Error('Confirme o ataque pendente antes de outra ação.');
 if(state.totalDefense&&['attack','consume','reload','roll','parry','equip','unequip','resource','conditions','defense'].includes(a.kind))throw new Error('Defesa Total encerrou suas ações até o próximo turno.');
 if(a.kind==='initialize'){if(state.initialized)throw new Error('Inventário já integrado.');const m=migrateLegacy(sheet);items=m.items;state.initialized=true;details={unresolved:m.unresolved,imported:items.length};label='Inventário inicial integrado';}
 else if(a.kind==='resource'){if(!a.reason.trim())throw new Error('Informe o motivo do ajuste.');const before=sheet.resources?.[a.resource]??resourceTotals(sheet)[a.resource];const final=a.target!==null?a.target:before+a.amount;if(final<0||final>resourceTotals(sheet)[a.resource])throw new Error('Valor fora dos limites do recurso.');resource(a.resource,final-before);details={resource:a.resource,before,after:final,reason:a.reason};label=`Ajuste de ${a.resource.toUpperCase()}`;}
 else if(a.kind==='permission'){if(!admin)throw new Error('Apenas o mestre altera a autorização.');state.allowModifiers=a.permission;label='Autorização de modificadores';}
 else if(a.kind==='modifier'){if(!admin&&!state.allowModifiers)throw new Error('O mestre não autorizou ajustes de máximos ou modificadores.');if(!a.reason.trim())throw new Error('Informe a origem do ajuste.');state.bonuses=a.bonuses;details={before:originalState.bonuses,after:a.bonuses,reason:a.reason};}
 else if(a.kind==='add'){const model=itemModels.find(m=>m.id===a.modelId);if(!model)throw new Error('Selecione um item do catálogo.');if(model.category==='Aura'||a.quality==='Aura'||a.quality==='Ego')throw new Error('Aura e Ego exigem cadastro específico pelo mestre, não aquisição convencional.');if(model.category==='Acessórios'&&a.quality!==model.quality)throw new Error('A qualidade do acessório segue seu perfil oficial.');const q=Math.max(1,a.amount);if(q>100)throw new Error('Adicione até 100 unidades por operação.');const first=createItem(model,a.quality,a.material);if(first.profile.pv>0){for(let n=0;n<q;n++)items.push(n?createItem(model,a.quality,a.material):first);}else items.push({...first,quantity:q});label=`Aquisição: ${model.name}`;details={quantity:q,quality:a.quality,material:a.material,reason:a.reason};}
 else if(a.kind==='remove'){const i=find();spend(i.id,Math.max(1,a.amount));label=`Remoção: ${i.profile.name}`;details={item:i,quantity:a.amount,reason:a.reason};}
 else if(a.kind==='split'){const i=find();if(i.slot||a.amount<1||a.amount>=i.quantity)throw new Error('Divisão inválida.');replace({...i,quantity:i.quantity-a.amount});items.push({...i,id:crypto.randomUUID(),quantity:a.amount});label=`Divisão: ${i.profile.name}`;}
 else if(a.kind==='equip'){items=equipItem(sheet,items,a.itemId,a.slot);label=`Equipado: ${find().profile.name}`;}
 else if(a.kind==='unequip'){const i=find();replace({...i,slot:''});label=`Desequipado: ${i.profile.name}`;}
 else if(a.kind==='bind'){if(a.minutes<10)throw new Error('Vinculação exige 10 minutos.');items=bindItem(items,a.itemId);label=`Vinculação: ${find().profile.name}`;}
 else if(a.kind==='damage-item'){const i=find();if(a.amount<0)throw new Error('Dano deve ser positivo.');const after=structuralDamage(i,a.amount);replace({...after,bound:after.pv>0&&after.bound});details={before:i,after};label=`Dano estrutural: ${i.profile.name}`;}
 else if(a.kind==='repair'||a.kind==='upgrade'){const i=find();if(!functional(i)||['Ego'].includes(i.quality))throw new Error('Item destruído ou Ego exige procedimento próprio.');if(!a.tools||!a.installation)throw new Error('Confirme ferramentas e instalação adequadas.');const rank=skillBonus(sheet,'Ofício').grade;
  const min=a.kind==='upgrade'&&i.quality==='Ferro'?2:1;if(rank<min)throw new Error(`Ofício exige ${skillGrades[min]}.`);const quantity=a.kind==='upgrade'?i.quality==='Mundana'?(i.profile.proficiency==='Armas Médias'?20:i.profile.proficiency==='Armas Pesadas'?40:8):1:a.resource==='pv'?2:1;
  if(a.minutes<(a.kind==='upgrade'?i.quality==='Mundana'?120:240:a.resource==='pv'?30:10))throw new Error('Tempo de trabalho insuficiente.');const c=items.find(x=>x.id===a.componentId);if(!c||c.profile.category!=='Componentes'||c.quantity<quantity)throw new Error(`Selecione ${quantity} porções de material compatível.`);
  const check=rollDice('1d20 + INT + Treinamento', {...variables(sheet),TREINAMENTO:skillBonus(sheet,'Ofício').training});const dc=a.kind==='upgrade'?i.quality==='Mundana'?15:20:a.resource==='pv'?(i.quality==='Mundana'?10:i.quality==='Ferro'?15:20):10;
  const success=check.total>=dc;if(success){spend(c.id,quantity);if(a.kind==='upgrade')replace(upgradeProfile(i,i.quality==='Mundana'?'Ferro':'Mágica'));else replace({...i,[a.resource==='pv'?'pv':'dur']:Math.min(a.resource==='pv'?i.profile.pv:i.profile.dur,(a.resource==='pv'?i.pv:i.dur)+(a.resource==='pv'?5:10))});}
  details={check,dc,success,minutes:a.minutes,material:c.profile.name,quantity:success?quantity:0,before:i,after:items.find(x=>x.id===i.id)};label=`${a.kind==='upgrade'?'Aprimoramento':'Reparação'}: ${i.profile.name}`;
 }
 else if(a.kind==='roll'){const skill=skills.find(([name])=>name===a.label);let formula=a.formula,vars=variables(sheet);if(skill){const b=skillBonus(sheet,skill[0]);formula=`1d20 + ${b.attributeName} + Treinamento + Modificador`;vars={...vars,TREINAMENTO:b.training,MODIFICADOR:b.extra};details={skill:skill[0],...b};}const result=rollDice(formula,vars);details={...details,...result,dc:a.target,success:a.target===null?null:result.total>=a.target};label=a.label||'Rolagem de dados';}
 else if(a.kind==='attack'){const i=find(),p=i.profile;if(isEgo(sheet))throw new Error('O ataque da Arma de Ego utiliza a ficha do portador.');if(!i.slot||!functional(i)||!p.damage)throw new Error('Equipe uma arma funcional.');if(permanent(sheet,'FOR')<p.strength)throw new Error(`FOR mínima: ${p.strength}.`);if(a.cover==='total')throw new Error('Cobertura total impede ataque direto.');if(a.distance>p.range)throw new Error('Alvo fora do alcance.');const ranged=p.category==='Armas à distância';const attribute=ranged||p.properties.includes('Acrobática')?'AGI':'FOR';
  const prof=trained(sheet,p.proficiency);const extra=sumBonuses(sheet.equipmentEffects??[],'accuracy');const bonus=permanent(sheet,attribute)+(prof?0:-3)+extra;let cost=state.inCombat&&p.properties.includes('Veloz')&&!state.used.includes('attack')?1:2;
  const active=a.activation;if(active&&!p.properties.includes(active))throw new Error('Propriedade não disponível.');if(active&&!prof)throw new Error('Propriedade exige proficiência.');if(active&&state.used.includes(active))throw new Error('Propriedade já utilizada neste turno.');if(active&&!['Precisão','Devastadora','Investida','Condutora','Glacial','Trovejante'].includes(active))throw new Error('Essa propriedade exige resolução contextual com o mestre.');if(active==='Precisão')cost+=1;if(active==='Devastadora'&&i.dur<2)throw new Error('Devastadora exige 2 DUR disponíveis.');if(active==='Investida'&&a.distance<3)throw new Error('Investida exige deslocamento de pelo menos 3 m.');if(['Condutora','Glacial','Trovejante'].includes(active)&&(sheet.resources?.pk??0)<2)throw new Error('PK insuficiente.');
  if(active==='Glacial'&&a.targetVigor===null)throw new Error('Glacial exige o VIG do alvo (targetVigor) para o teste oposto INT/VIG.');
  if(active==='Trovejante'&&!a.adjacentTarget)throw new Error('Trovejante exige outra criatura adjacente ao alvo (adjacentTarget).');
  const counterattackUsed=state.counterattack;if(counterattackUsed)cost=0;
  if((sheet.resources?.pe??0)<cost)throw new Error('PE insuficiente.');
  let ammo=items.find(x=>x.id===a.ammunitionId);let ammunitionName='';
  if(p.ammunition&&!p.capacity){if(!ammo||ammo.quantity<1||!ammunitionCompatible(p,ammo.profile.name))throw new Error(`Munição necessária: ${p.ammunition} ou munição especial.`);ammunitionName=ammo.profile.name;}
  if(p.capacity){if(i.loaded<1)throw new Error('Recarregue a arma antes de atacar.');ammunitionName=p.loadedAmmunition||p.ammunition;}
  if(ammunitionName==='Condutora'&&(sheet.resources?.pk??0)<1)throw new Error('PK insuficiente para munição Condutora (1 PK cobrado no acerto).');
  const raw=die(20);const finalBonus=bonus+(active==='Precisão'?3:0);const hit=a.target===null?null:raw===1?false:raw===20?true:raw+finalBonus>=a.target+(a.cover==='partial'?2:0);
  state.counterattack=false;state.pending={itemId:i.id,roll:raw,dice:[raw],bonus:finalBonus,attribute,hit,critical:raw>=p.critical,activation:active,ammunitionId:p.capacity?'':ammo?.id??'',cost,ammunitionName,targetVigor:a.targetVigor,adjacentTarget:a.adjacentTarget};details={...state.pending,output:`1d20: ${raw} + ${attribute}: ${permanent(sheet,attribute)} + proficiência: ${prof?0:-3} + modificadores: ${extra+(active==='Precisão'?3:0)} = ${raw+finalBonus}`,weapon:p.name,target:a.target,range:p.range,counterattackUsed,ammunitionName};label=`Teste de ataque: ${p.name}`;
 }
 else if(a.kind==='confirm-attack'){const pending=state.pending;if(!pending)throw new Error('Nenhum ataque pendente.');const i=items.find(x=>x.id===pending.itemId);if(!i)throw new Error('Arma indisponível.');
  const hit=pending.hit??a.hit;
  // Custos só na confirmação: PE, munição (convencional ou especial, acerto ou erro) e DUR de Devastadora.
  resource('pe',-pending.cost);
  if(i.profile.capacity)replace({...i,loaded:i.loaded-1});else if(i.profile.ammunition)spend(pending.ammunitionId);
  if(pending.activation==='Devastadora'){const current=items.find(x=>x.id===i.id)??i;replace({...current,dur:current.dur-2});}
  const ammoName=pending.ammunitionName||items.find(x=>x.id===pending.ammunitionId)?.profile.name||'';
  const ammoSpecial=(specialAmmunition as readonly string[]).includes(ammoName);
  const ammunition:Record<string,unknown>={name:ammoName,special:ammoSpecial,effect:null};
  let output='Ataque malsucedido.',damage=0,pkCost=0;
  if(hit){const p=i.profile;const base=rollDice(baseDice(p.damage,pending.critical?p.multiplier:1));
   const attr=permanent(sheet,pending.attribute==='AGI'?'AGI':'FOR');
   let additional=sumBonuses(sheet.equipmentEffects??[],'damage')+(p.properties.includes('Poderosa')?2:0);
   const extras:string[]=[];const extraDetails:Record<string,unknown>={};
   if(pending.critical&&p.properties.includes('Letal'))extras.push(p.damage);
   if(pending.activation==='Devastadora')extras.push('1d8');
   if(pending.activation==='Investida')extras.push('1d6');
   if(p.properties.includes('Ígnea')&&!state.used.includes('Ígnea')){extras.push('1d6');state.used.push('Ígnea');}
   if(pending.activation==='Condutora'){resource('pk',-2);pkCost+=2;extras.push('2d6');}
   // Brutal: +3 se algum dado-base atingir o máximo natural, uma vez por ataque.
   let brutal=0;const sides=Number(p.damage.match(/d(\d+)/)?.[1]??0);
   const baseValues=((base.dice as {rolls?:{value:number}[]}[])?.[0]?.rolls??[]).map(r=>r.value);
   if(p.properties.includes('Brutal')&&sides>0&&baseValues.some(v=>v===sides))brutal=3;
   // Efeitos de munição especial no acerto (livro 9.6).
   let ignoreRD=p.properties.includes('Penetrante')?2:0;let damageType=p.damageType;
   if(ammoName==='Perfurante'){ignoreRD=Math.max(ignoreRD,2);ammunition['effect']='Ignora 2 RD físico (não acumula com Penetrante).';}
   if(ammoName==='Serrilhada'){additional+=2;ammunition['effect']='+2 de dano físico.';}
   if(ammoName==='Impacto'){damageType='contundente';ammunition['effect']='Dano alterado para contundente.';}
   if(ammoName==='Incendiária'){extras.push('1d4');ammunition['effect']='+1d4 de dano de fogo.';}
   if(ammoName==='Condutora'){resource('pk',-1);pkCost+=1;extras.push('1d6');ammunition['effect']='1 PK, +1d6 de dano energético.';}
   if(ammoName==='Silvante')ammunition['effect']='Sinal sonoro ao atingir o alvo.';
   if(ammoName==='Corda')ammunition['effect']='Transporta corda de 15 m até o alvo.';
   if(ammoName==='Marcação')ammunition['effect']='Pigmento marca o alvo.';
   // Glacial: 2 PK após acerto, oposto INT/VIG; sucesso (estritamente maior) deixa Lento por 1 turno do alvo.
   if(pending.activation==='Glacial'){
    if(pending.targetVigor===null)extraDetails['glacial']={pending:true,note:'Informe o VIG do alvo; PK não cobrado sem efeito.'};
    else{resource('pk',-2);pkCost+=2;const attackerDie=die(20),targetDie=die(20);
     const attackerTotal=attackerDie+permanent(sheet,'INT'),targetTotal=targetDie+pending.targetVigor;
     const success=attackerTotal>targetTotal;
     extraDetails['glacial']={success,condition:success?'Lento':null,duration:success?'1 turno do alvo':null,pkCost:2,
      attacker:{die:attackerDie,int:permanent(sheet,'INT'),total:attackerTotal},
      target:{die:targetDie,vigor:pending.targetVigor,total:targetTotal}};}
   }
   // Trovejante: 2 PK após acerto, 1d6 energético em outra criatura adjacente ao alvo.
   if(pending.activation==='Trovejante'){
    if(!pending.adjacentTarget)extraDetails['trovejante']={pending:true,note:'Sem criatura adjacente confirmada; PK não cobrado sem efeito.'};
    else{resource('pk',-2);pkCost+=2;const roll=rollDice('1d6');
     extraDetails['trovejante']={damage:roll.total,damageType:'energético',adjacentTarget:true,pkCost:2,roll};}
   }
   const extraRoll=extras.length?rollDice(extras.join('+')):null;
   damage=base.total+attr+additional+brutal+(extraRoll?.total??0);
   output=`${base.output} + ${pending.attribute}: ${attr} + bônus: ${additional}${brutal?` + Brutal: ${brutal}`:''}${extraRoll?` + ${extraRoll.output}`:''} = ${damage}`;
   const current=items.find(x=>x.id===i.id)??i;replace(structuralDamage(current,1,false));
   details={base,extraRoll,attribute:attr,additional,brutal,damage,damageType,critical:pending.critical,ignoreRD,demolishing:p.properties.includes('Demolidora'),...extraDetails};
  }
  if(pending.activation)state.used.push(pending.activation);state.used.push('attack');state.pending=null;
  details={...details,hit,output,attack:pending,peCost:pending.cost,pkCost,ammunition,ammunitionId:pending.ammunitionId,durCost:(hit?1:0)+(pending.activation==='Devastadora'?2:0)};
  label=`${hit?'Acerto':'Erro'}: ${i.profile.name}`;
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
 else if(a.kind==='turn'){state.turn+=1;state.used=[];state.reaction=true;state.totalDefense='';state.counterattack=false;if(state.strengthening&&state.strengthening.expires<=state.turn)state.strengthening=null;label='Início do turno';}
 else if(a.kind==='combat'){state.inCombat=a.inCombat;state.recoveryCombat=0;state.used=[];state.totalDefense='';state.reaction=true;state.counterattack=false;label=a.inCombat?'Combate iniciado':'Combate encerrado';}
 else if(a.kind==='conditions'){state.conditions=a.conditions;label='Condições atualizadas';}
 else if(a.kind==='defense'){const i=find();if(i.profile.category!=='Escudos'||!i.slot||!functional(i)||!trained(sheet,'Escudos')||permanent(sheet,'FOR')<i.profile.strength)throw new Error('Defesa Total exige escudo funcional, proficiência e FOR suficiente.');if(!state.inCombat)throw new Error('Inicie o combate.');resource('pe',-4);state.totalDefense=i.id;label='Defesa Total';details={peCost:4,shield:i.profile.name};}
 else if(a.kind==='parry'){const i=find();
  if(!i.slot||!functional(i)||!i.profile.properties.includes('Aparar')||!trained(sheet,i.profile.proficiency))throw new Error('Aparar exige equipamento e proficiência compatíveis.');
  if(!state.reaction)throw new Error('Reação indisponível.');
  if(a.target===null)throw new Error('Informe o resultado do ataque adversário.');
  // 20 natural: sem resolução do mestre, nada é cobrado (regra em revisão no livro 9.8.6).
  if(a.attackerNatural20&&a.parryResolution==='manual')throw new Error('Aparar contra 20 natural exige resolução do mestre: informe parryResolution allow ou deny.');
  resource('pe',-3);state.reaction=false;
  if(a.attackerNatural20&&a.parryResolution==='deny'){
   details={success:false,deniedByMaster:true,attackerNatural20:true,target:a.target,peCost:3,reactionCost:1,counterattackAvailable:false};
  }else{
   const roll=rollDice('1d20+AGI',variables(sheet));const success=roll.total>a.target;
   let wear=0,counterattackAvailable=false;
   if(success){wear=Math.max(1,(a.demolishing?16:8)-i.profile.rde);
    const after=structuralDamage(i,wear,false);replace(after);
    counterattackAvailable=functional(after);if(counterattackAvailable)state.counterattack=true;}
   details={...roll,success,target:a.target,peCost:3,reactionCost:1,wear,demolishing:a.demolishing,
    attackerNatural20:a.attackerNatural20,counterattackAvailable,
    pendingNatural20:a.attackerNatural20?'Resolução do mestre: allow.':'Interação com crítico natural 20 depende de confirmação do mestre.'};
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
  if(shield&&functional(shield)&&a.interceptable&&physicalOrEnergy){
   const rde=shield.profile.rde+(shield.profile.properties.includes('Reforçada')?2:0);
   shieldStructural=Math.max(0,amount*(a.demolishing?2:1)-rde);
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
  if(cushionProperty&&armor?.profile.properties.includes(cushionProperty)&&!state.used.includes(cushionProperty)&&amount>0){
   const reduction=Math.min(2,amount);amount-=reduction;state.used.push(cushionProperty);
   cushion={property:cushionProperty,reduction,armor:armor.profile.name};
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
   applyRD:a.applyRD,rdApplied,rdSources,cushion,personalDamage:amount,
   armor:armor?.profile.name??null,armorStructural,before:current,after:sheet.resources.pv};
  label='Dano recebido';}
 refresh();items=items.map(i=>!functional(i)?{...i,bound:false}:i);details={...details,resourcesBefore:original.resources,resourcesAfter:sheet.resources};return {sheet,items,state,details,label};
}

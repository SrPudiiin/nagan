import { z } from 'zod';
import catalog from './catalog.json';
import weaponProfiles from './weapon-profiles.json';
import { equipment, mutationOptions } from './equipment';
import { progressionSchema } from './progression-model';
import { bonusSchema } from './combat-model';
import { findModel, creationAvailability, modelProfile } from './item-catalog';
export const races = catalog.races;
export const classes = catalog.classes;
export { weaponProfiles };
export const attributes = ['FOR','AGI','VIG','INT','ESP','COR'] as const;
export type Attribute = typeof attributes[number];
export const attributeNames: Record<Attribute,string> = {FOR:'Força',AGI:'Agilidade',VIG:'Vigor',INT:'Inteligência',ESP:'Espírito',COR:'Coração'};
export const skills = [
 ['Atletismo','FOR'],['Acrobacia','AGI'],['Furtividade','AGI'],['Ladinagem','AGI'],['Resistência','VIG'],['Percepção','INT'],['Investigação','INT'],['Sobrevivência','INT'],['Conhecimento','INT'],['Ofício','INT'],['Medicina','INT'],['Diplomacia','COR'],['Enganação','COR'],['Intimidação','COR'],['Atuação','COR'],['Conhecimento de Karma','INT'],['Vontade','COR'],
] as const;
export const proficiencies = ['Armas Leves','Armas Médias','Armas Pesadas','Armas à Distância','Arremesso','Armas Exóticas','Combate Desarmado','Armaduras Leves','Armaduras Médias','Armaduras Pesadas','Escudos'];
export const identityFields = ['name','player','portrait','age','height','weight','gender','appearance','personality','story','continent','birthplace','ideals','goals','fears','bonds','titles','languages','campaign'] as const;
const text = z.string().max(10000).default('');
const identitySchema = z.object({name:z.string().max(120).default(''),player:text,portrait:z.string().max(2048).default(''),age:text,height:text,weight:text,gender:text,appearance:text,personality:text,story:text,continent:text,birthplace:text,ideals:text,goals:text,fears:text,bonds:text,titles:text,languages:text,campaign:text});
const pointsSchema = z.object({FOR:z.number().int().min(0).max(4),AGI:z.number().int().min(0).max(4),VIG:z.number().int().min(0).max(4),INT:z.number().int().min(0).max(4),ESP:z.number().int().min(0).max(4),COR:z.number().int().min(0).max(4)});
export const sheetSchema = z.object({
 identity:identitySchema, race:z.string().max(30),heritage:z.string().max(30),racialChoices:z.array(z.enum(attributes)).max(2),
 points:pointsSchema, mutation:text, mutationOrigin:text, intendedClass:z.string().max(120),specialization:z.string().max(120),classIdentity:text,
 skills:z.array(z.string().max(120)).max(6),proficiencies:z.array(z.string().max(120)).max(3),
 power:z.object({name:text,concept:text,origin:text,appearance:text,purpose:text,limits:text,identity:text}),
 inventory:z.array(z.object({id:z.string().max(120),quantity:z.number().int().min(1).max(999)})).max(300),
 // Ajuste permanente de atributo feito pelo ADM (sem gastar PA/PT): soma ao
 // permanente além de pontos+racial+progressão. Só o backend grava (server
 // function de ADM); salvar a ficha comum preserva o valor anterior.
 adminAttributes:z.object({FOR:z.number().int().min(-20).max(20).default(0),AGI:z.number().int().min(-20).max(20).default(0),VIG:z.number().int().min(-20).max(20).default(0),INT:z.number().int().min(-20).max(20).default(0),ESP:z.number().int().min(-20).max(20).default(0),COR:z.number().int().min(-20).max(20).default(0)}).optional(),
 // Dinheiro inicial da criação em NR, recalculado pelo servidor ao finalizar
 // e lido pelo trigger da carteira (migração 0011). Não é saldo editável.
 initialCashNr:z.number().int().min(0).max(1000000).optional(),
 ego:z.object({weaponForm:text,humanForm:text,bearer:text,intrinsicPower:text,profile:z.string().max(120).default('')}),
 resources:z.object({pv:z.number().int().nonnegative(),pe:z.number().int().nonnegative(),pk:z.number().int().nonnegative()}).nullable(),
 step:z.number().int().min(0).max(9),
 progression:progressionSchema.optional(),
 equipmentEffects:z.array(bonusSchema).optional(),
});
export type Sheet = z.infer<typeof sheetSchema>;
export function emptySheet(player=''):Sheet {
 return {identity:identitySchema.parse({player}),race:'',heritage:'',racialChoices:[],points:{FOR:0,AGI:0,VIG:0,INT:0,ESP:0,COR:0},mutation:'',mutationOrigin:'',intendedClass:'',specialization:'',classIdentity:'',skills:[],proficiencies:[],power:{name:'',concept:'',origin:'',appearance:'',purpose:'',limits:'',identity:''},inventory:[],ego:{weaponForm:'',humanForm:'',bearer:'',intrinsicPower:'',profile:''},resources:null,step:0};
}
export const getRace = (s:Sheet) => races.find(r=>r.id===s.race);
export const getHeritage = (s:Sheet) => getRace(s)?.heritages.find(h=>h.id===s.heritage);
export const isEgo = (s:Sheet) => s.race==='13';
export const skillCount = (s:Sheet) => s.race==='0'?6:5;
export const pointTotal = (s:Sheet) => attributes.reduce((n,a)=>n+s.points[a],0);
export function racialBonus(s:Sheet,a:Attribute) {const race=getRace(s);return (race?.choice?s.racialChoices:race?.bonuses)?.includes(a)?1:0;}
export function permanent(s:Sheet,a:Attribute) {return isEgo(s)?0:s.points[a]+racialBonus(s,a)+(s.progression?.attributes[a]??0)+(s.adminAttributes?.[a]??0);}
export function resourceTotals(s:Sheet){
 const vig=permanent(s,'VIG'),esp=permanent(s,'ESP'),agi=permanent(s,'AGI'),forc=permanent(s,'FOR');
 const racialPV=s.race==='4'||s.race==='5'?5:0;
 const racialPK=s.race==='8'?10:s.race==='9'&&s.heritage==='1'&&s.mutation==='Núcleo Expandido'?5:0;
 const profile=weaponProfiles.find(p=>p.name===s.ego.profile);
  const bonus=(stat:string)=>{const groups=new Map<string,number>();for(const b of s.equipmentEffects??[]){if(b.stat===stat)groups.set(b.group,Math.max(groups.get(b.group)??-Infinity,b.value));}return [...groups.values()].reduce((n,v)=>n+v,0);};
  const stage=s.progression?.egoStage??'';const egoBonus=/III|Desperto/.test(stage)?{pv:50,dur:70,rde:3}:/II|Pré-Liberação/.test(stage)?{pv:25,dur:40,rde:2}:{pv:10,dur:20,rde:1};
  return {pv:Math.max(0,(isEgo(s)?profile?profile.pv+egoBonus.pv:0:30+5*vig+racialPV)+bonus('pv')),pe:isEgo(s)?0:Math.max(0,Math.floor(9+1.5*vig)+bonus('pe')),pk:Math.max(0,(isEgo(s)?5:5*esp+racialPK)+bonus('pk')),ca:(isEgo(s)?10:10+agi)+bonus('ca'),movement:isEgo(s)?null:Math.max(0,5+agi/2+bonus('movement')),load:isEgo(s)?null:20+5*forc,initiative:isEgo(s)?null:agi,racialPV,racialPK,dur:isEgo(s)&&profile?profile.dur+egoBonus.dur:null,rde:isEgo(s)&&profile?profile.rde+egoBonus.rde:null,rdPhysical:bonus('rdPhysical'),rdEnergy:bonus('rdEnergy')};
}
// Custo da criação em NR inteiro: modelos do catálogo pagam o preço MUNDANO
// (compra de criação sempre Mundana); linhas legadas da lista antiga de 36
// itens mantêm o preço histórico, sem conversão retroativa de fichas prontas.
export function creationRowPriceNr(id:string):number|null{
 const legacy=equipment.find(e=>e.id===id);
 if(legacy)return Math.round(legacy.price*100);
 const model=findModel(id);
 if(!model)return null;
 return creationAvailability(model).priceNr;
}
export function equipmentCostNr(s:Sheet) {return s.inventory.reduce((sum,row)=>sum+(creationRowPriceNr(row.id)??0)*row.quantity,0);}
export function equipmentCost(s:Sheet) {return equipmentCostNr(s)/100;}
export function money(s:Sheet) {const spentNr=equipmentCostNr(s);const remainingNr=3000-spentNr;const cashNr=500+Math.min(1000,Math.max(0,remainingNr));return {spent:spentNr/100,remaining:remainingNr/100,cash:cashNr/100,spentNr,remainingNr,cashNr};}
export function validateSheet(s:Sheet):string[]{
 const errors:string[]=[]; const race=getRace(s);
 if(!s.identity.name.trim())errors.push('Informe o nome do personagem.');
 if(s.identity.portrait&&!/^https:\/\//.test(s.identity.portrait))errors.push('O retrato precisa de um endereço HTTPS.');
 if(!race)errors.push('Escolha uma raça.');
 if(!getHeritage(s))errors.push('Escolha uma herança.');
 if(race?.choice&&(new Set(s.racialChoices).size!==2||s.racialChoices.length!==2))errors.push('Escolha dois atributos raciais distintos.');
 if(!isEgo(s)&&attributes.some(a=>permanent(s,a)>20))errors.push('Atributos permanentes não podem ultrapassar 20.');
  if(!isEgo(s)&&pointTotal(s)!==13)errors.push('Distribua exatamente 13 pontos de atributo.');
 if(isEgo(s)&&pointTotal(s)!==0)errors.push('Armas de Ego não distribuem atributos.');
 if(s.race==='9'&&!(mutationOptions[s.heritage]??[]).includes(s.mutation))errors.push('Escolha uma manifestação da mutação.');
 if(new Set(s.skills).size!==skillCount(s)||s.skills.some(k=>!skills.some(([name])=>name===k)))errors.push(`Escolha ${skillCount(s)} perícias distintas.`);
 if(new Set(s.proficiencies).size!==3||s.proficiencies.some(p=>!proficiencies.includes(p)))errors.push('Escolha três proficiências distintas.');
 if(s.intendedClass&&!classes.some(c=>c.name===s.intendedClass))errors.push('Escolha uma classe oficial.');
 if(s.intendedClass==='Arma de Ego'&&!isEgo(s))errors.push('A classe Arma de Ego é exclusiva dessa raça.');
 if(s.specialization&&!classes.find(c=>c.name===s.intendedClass)?.specializations.includes(s.specialization))errors.push('A especialização precisa pertencer à classe pretendida.');
 for(const row of s.inventory){
  if(equipment.some(e=>e.id===row.id))continue;
  const model=findModel(row.id);
  if(!model){errors.push('Há equipamento fora do catálogo.');continue;}
  const availability=creationAvailability(model);
  if(!availability.purchasable)errors.push(`${model.name}: ${availability.reason}`);
  else if(['Armaduras','Escudos'].includes(model.category)&&!isEgo(s)){
   const required=modelProfile(model,'Mundana').strength;
   if(required>permanent(s,'FOR'))errors.push(`${model.name} exige FOR ${required}.`);
  }
 }
 if(equipmentCostNr(s)>3000)errors.push('O equipamento supera o orçamento de 30 Sóis.');
 if(s.inventory.some(r=>r.id==='full')&&!isEgo(s)&&permanent(s,'FOR')<4)errors.push('A Armadura Completa exige FOR 4.');
 if(isEgo(s)&&(!s.ego.weaponForm.trim()||!s.ego.humanForm.trim()||!s.ego.intrinsicPower.trim()))errors.push('Defina as duas formas e o Poder Intrínseco da Arma de Ego.');
 if(isEgo(s)&&!weaponProfiles.some(p=>p.name===s.ego.profile))errors.push('Escolha o perfil original da Arma de Ego.');
 return errors;
}
export function normalizeResources(s:Sheet,first:boolean):Sheet {
 const max=resourceTotals(s); const current=s.resources;
 return {...s,resources:{pv:first?max.pv:Math.min(current?.pv??max.pv,max.pv),pe:first?max.pe:Math.min(current?.pe??max.pe,max.pe),pk:first?max.pk:Math.min(current?.pk??max.pk,max.pk)}};
}

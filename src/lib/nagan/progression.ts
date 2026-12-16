import { z } from 'zod';
import { attributes,permanent,skills,proficiencies,isEgo,classes,type Sheet } from './rules';
import { attributeCost,levelCost,intelligenceMinimum,classHearts,physicalRanges,progressionSchema,type Progression } from './progression-model';
import techniques from './techniques.json';
export { techniques };
export const investmentSchema=z.object({kind:z.enum(['attribute','skill','proficiency','physical','karma','unique','class','ego']),name:z.string().trim().min(1).max(120),target:z.number().int().min(1).max(20),description:z.string().max(10000).default(''),cost:z.number().int().min(1).max(9).optional(),complexity:z.enum(['Simples','Intermediária','Avançada','Excepcional']).optional()});
export type Investment=z.infer<typeof investmentSchema>;
export function planInvestment(sheet:Sheet,input:Investment){
 const state=progressionSchema.parse(sheet.progression??{}); const next:Progression=structuredClone(state);let pa=0,pt=0,current=0,approval=false,requirement='';
 if(input.kind==='attribute'){
  const a=attributes.find(a=>a===input.name);if(!a||isEgo(sheet))throw new Error('Atributo convencional indisponível.');current=permanent(sheet,a);pa=attributeCost(current,input.target);next.attributes[a]=(state.attributes[a]??0)+input.target-current;
 }else if(input.kind==='skill'){
  if(!skills.some(([name])=>name===input.name))throw new Error('Perícia inválida.');current=state.skills[input.name]??(sheet.skills.includes(input.name)?1:0);if(input.target!==current+1)throw new Error('Evolua somente para o próximo grau de perícia.');pt=levelCost('skill',current,input.target);next.skills[input.name]=input.target;
 }else if(input.kind==='proficiency'){
  if(!proficiencies.includes(input.name))throw new Error('Proficiência inválida.');if(sheet.proficiencies.includes(input.name)||state.proficiencies.includes(input.name))throw new Error('Proficiência já adquirida.');pt=2;next.proficiencies.push(input.name);
 }else if(input.kind==='class'){
  if(isEgo(sheet))throw new Error('Armas de Ego seguem estágios próprios.');if(!classes.some(c=>c.name===sheet.intendedClass))throw new Error('Escolha uma classe pretendida.');current=state.classGrade;const min=classHearts[input.target];if(min===undefined||input.target!==current+1)throw new Error('Solicite o próximo grau de classe.');requirement=`COR ${min} e aprovação narrativa`;if(permanent(sheet,'COR')<min)throw new Error(`Coração permanente mínimo: ${min}.`);next.classGrade=input.target;approval=true;
 }else if(input.kind==='ego'){
  if(!isEgo(sheet)||!input.description.trim())throw new Error('Descreva o desenvolvimento da Arma de Ego.');next.egoStage=input.name;approval=true;
 }else {
  const known=state.abilities.find(a=>a.kind===input.kind&&a.name===input.name);current=known?.level??0;let description=input.description;let id=known?.id??input.name;const official=techniques.find(t=>t.kind===input.kind&&t.name===input.name);
  if(input.kind==='physical'){
   if(known)throw new Error('Técnica física já adquirida.');if(official){pt=official.cost;description=official.description;id=official.id;}else{const range=input.complexity?physicalRanges[input.complexity]:null;if(!range||input.cost===undefined||input.cost<range[0]||input.cost>range[1])throw new Error('Defina complexidade e custo dentro da faixa.');pt=input.cost;approval=true;}
  }else{
   if(input.kind==='karma'&&!official)throw new Error('Selecione uma técnica oficial de Karma.');pt=levelCost(input.kind,current,input.target);const min=intelligenceMinimum[input.target];if(min===undefined||permanent(sheet,'INT')<min)throw new Error(`Inteligência permanente mínima: ${min??'inválida'}.`);requirement=`INT ${min}`;
   if(input.kind==='unique'){approval=true;if(input.target===5&&state.abilities.some(a=>a.kind==='unique'&&a.level===5&&a.name!==input.name))throw new Error('Cada personagem pode possuir apenas uma habilidade Pico.');if(!description.trim())throw new Error('Descreva a habilidade para aprovação.');}else if(official){description=official.description;id=official.id;}
  }
  next.abilities=next.abilities.filter(a=>!(a.kind===input.kind&&a.name===input.name));next.abilities.push({id,kind:input.kind,name:input.name,level:input.kind==='physical'?1:input.target,description,cost:(known?.cost??0)+pt,...(input.complexity?{complexity:input.complexity}:{})});
 }
 return {state:next,pa,pt,current,target:input.target,approval,requirement};
}

import { z } from 'zod';
import { attributes,permanent,skills,proficiencies,isEgo,classes,type Sheet } from './rules';
import { attributeCost,levelCost,intelligenceMinimum,classHearts,physicalRanges,progressionSchema,type Progression } from './progression-model';
import { abilityParamsSchema,type AbilityParams } from './power-model';
import techniques from './techniques.json';
export { techniques };
// Criação de poder híbrida (cap. 7): `params` estruturado opcional. Sem
// params = texto livre/legado (mode free implícito, uso manual); com params
// = criação guiada, gravada na habilidade para uso/aprovação informada.
export const investmentSchema=z.object({kind:z.enum(['attribute','skill','proficiency','physical','karma','unique','class','ego']),name:z.string().trim().min(1).max(120),target:z.number().int().min(1).max(20),description:z.string().max(10000).default(''),cost:z.number().int().min(1).max(9).optional(),complexity:z.enum(['Simples','Intermediária','Avançada','Excepcional']).optional(),params:abilityParamsSchema.optional()});
export type Investment=z.infer<typeof investmentSchema>;
// Normaliza params guiados: Condicional exige Lei Particular (7.5-B/F);
// Invocação/Criação são uso manual nesta rodada (sem motor de entidades).
function normalizeParams(params:AbilityParams|undefined):AbilityParams|undefined{
 if(!params)return undefined;
 const p=abilityParamsSchema.parse(params);
 if(p.category==='Condicional'&&!p.particularLaw.trim())throw new Error('Habilidade Condicional exige a Lei Particular (condição e consequência) para aprovação.');
 if(p.category==='Invocação'||p.category==='Criação')p.manualUse=true;
 return p;
}
const sameParams=(a:AbilityParams|undefined,b:AbilityParams|undefined)=>JSON.stringify(a?abilityParamsSchema.parse(a):null)===JSON.stringify(b?abilityParamsSchema.parse(b):null);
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
  // Params só valem para Única e Física personalizada. Técnica oficial
  // (Karma/Física) ignora params enviados: a versão oficial estruturada é
  // outra frente; a descrição oficial continua sendo a fonte.
  let params:AbilityParams|undefined;
  if(input.kind==='unique'&&known&&input.target===current){
   // Edição pós-aprovação no mesmo nível (inclui legado preencher params
   // depois): PT 0 sempre, nome/nível/PT acumulado preservados. Só texto
   // (params iguais/ausentes) dispensa aprovação; params novos/alterados
   // voltam ao mestre. Sem reexigir INT: conhecimento não se perde.
   const edited=normalizeParams(input.params);
   const paramsChanged=edited!==undefined&&!sameParams(edited,known.params);
   approval=paramsChanged;pt=0;requirement=paramsChanged?'Aprovação dos parâmetros':'Edição de texto';
   description=description.trim()?description:known.description;
   params=paramsChanged?edited:known.params;
  }else if(input.kind==='physical'){
   if(known)throw new Error('Técnica física já adquirida.');if(official){pt=official.cost;description=official.description;id=official.id;}else{const range=input.complexity?physicalRanges[input.complexity]:null;if(!range||input.cost===undefined||input.cost<range[0]||input.cost>range[1])throw new Error('Defina complexidade e custo dentro da faixa.');pt=input.cost;approval=true;params=normalizeParams(input.params);}
  }else{
   if(input.kind==='karma'&&!official)throw new Error('Selecione uma técnica oficial de Karma.');pt=levelCost(input.kind,current,input.target);const min=intelligenceMinimum[input.target];if(min===undefined||permanent(sheet,'INT')<min)throw new Error(`Inteligência permanente mínima: ${min??'inválida'}.`);requirement=`INT ${min}`;
   // Pico (nível 5) segue o mesmo fluxo guiado/livre, regras atuais intactas.
   if(input.kind==='unique'){approval=true;if(input.target===5&&state.abilities.some(a=>a.kind==='unique'&&a.level===5&&a.name!==input.name))throw new Error('Cada personagem pode possuir apenas uma habilidade Pico.');if(!description.trim())throw new Error('Descreva a habilidade para aprovação.');params=normalizeParams(input.params)??known?.params;}else if(official){description=official.description;id=official.id;}
  }
  next.abilities=next.abilities.filter(a=>!(a.kind===input.kind&&a.name===input.name));next.abilities.push({id,kind:input.kind,name:input.name,level:input.kind==='physical'?1:input.target,description,cost:(known?.cost??0)+pt,...(input.complexity?{complexity:input.complexity}:known?.complexity?{complexity:known.complexity}:{}),...(params?{params}:{})});
 }
 return {state:next,pa,pt,current,target:input.target,approval,requirement};
}

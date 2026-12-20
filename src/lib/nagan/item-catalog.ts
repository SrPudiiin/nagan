import catalog from './equipment-catalog.json';
import { profileSchema,type ItemProfile,type Item, type Bonus,qualities } from './combat-model';
export { catalog };
export const itemModels=catalog.models;
export type Model=typeof itemModels[number];
// Materiais (9.4) também são itens compráveis/registráveis: entram nas listas
// como modelos da categoria Materiais, sem inflar a contagem dos 494 modelos
// de equipamento. A instância nasce como componente utilizável em
// fabricação/reparação/aprimoramento; qualidade e material seguem separados
// (o material comprado vai no campo material da instância).
export const materialModels:Model[]=catalog.materials.map(m=>({
 id:m.id,
 name:m.name,
 category:'Materiais',
 section:m.section,
 group:`Material ${m.tier}`,
 original:m.original,
 quality:'Mundana',
 priceText:(m.original as Record<string,string>)['Preço por UM']??(m.original as Record<string,string>)['Preço de referência']??'',
 legacyId:m.legacyId,
}) as unknown as Model);
export const allCatalogModels:Model[]=[...itemModels,...materialModels];
// Decisão do Emanuel: Aura e Ego NÃO são itens catalogados. As listas de
// catálogo (criação, inventário/adicionar, loja) usam listedCatalogModels,
// sem a categoria Aura (9 modelos) e sem qualidade Aura/Ego. allCatalogModels
// continua existindo só internamente (findModel/resolução de instâncias e
// entidades já existentes), nunca como lista exibida/comprável.
export const listedCatalogModels:Model[]=allCatalogModels.filter(m=>m.category!=='Aura'&&m.quality!=='Aura'&&m.quality!=='Ego');
// Fase 4: IDs estáveis do livro (seção+categoria+nome). IDs antigos do bundle
// continuam legíveis via legacyId/idMap (snapshots e instâncias pré-0008).
export const legacyIdMap:Record<string,string>=catalog.idMap;
export function resolveModelId(id:string):string{return legacyIdMap[id]??id;}
export function findModel(id:string):Model|undefined{const stable=resolveModelId(id);return allCatalogModels.find(m=>m.id===stable||m.legacyId===id);}
// 54 propriedades de equipamento (9.3 + 9.8.8) separadas das 10 de
// fortalecimento (9.9): categorias distintas, sem duplicar contagem.
export const equipmentProperties=catalog.properties;
export const strengtheningProperties=catalog.strengtheningProperties;
export const allProperties=[...equipmentProperties,...strengtheningProperties];
export const catalogMaterials=catalog.materials;
export type MaterialTier='convencional'|'mágico'|'lendário';
export function materialByName(name:string){return catalogMaterials.find(m=>m.name===name);}
export function validateMaterial(name:string){if(!name)return undefined;const material=materialByName(name);if(!material)throw new Error(`Material fora do livro (9.4): ${name}. Use um dos 21 materiais catalogados.`);return material;}
// Classificação para os tetos por qualidade (9.1/9.9/9.10/9.12).
// Naturais (empunhadura, alcance, limitações como Incômoda/Exótica) e as
// capacidades inerentes de escudo (Aparar/Guarda Total, 9.8) não ocupam
// espaço especial. Fortalecimento conta como sobrenatural.
export const naturalPropertyNames=['Leve','Pesada','Versátil','Duas Mãos','Acrobática','Alcance','Arremessável','Ocultável','Exótica','Incômoda','Recarga','Repetidora'];
export const supernaturalPropertyNames=equipmentProperties.filter(p=>p.group==='Propriedades sobrenaturais').map(p=>p.name);
export const strengtheningPropertyNames=strengtheningProperties.map(p=>p.name);
export const basePropertyName=(name:string)=>name.replace(/\*$/,'').replace(/ (?:\d+ m|\(\d+\)|(?:\d+)?d\d+)$/,'').trim();
export type PropertyKind='natural'|'especial'|'sobrenatural'|'fortalecimento'|'aura'|'desconhecida';
export function propertyKind(name:string,category='',all:string[]=[]):PropertyKind{
 const base=basePropertyName(name);
 if((base==='Aparar'||base==='Guarda Total')&&(category==='Escudos'||all.some(p=>basePropertyName(p)==='Guarda Total')))return 'natural';
 if(naturalPropertyNames.includes(base))return 'natural';
 if(supernaturalPropertyNames.includes(base))return 'sobrenatural';
 if(strengtheningPropertyNames.includes(base))return 'fortalecimento';
 if(equipmentProperties.some(p=>p.name===base))return 'especial';
 return 'desconhecida';
}
export const qualityLimits:Record<Item['quality'],{special:number;supernatural:number;composition:number;aura:number|null}> ={
 Mundana:{special:1,supernatural:0,composition:0,aura:0},
 Ferro:{special:3,supernatural:0,composition:0,aura:0},
 'Mágica':{special:3,supernatural:2,composition:2,aura:0},
 Aura:{special:3,supernatural:0,composition:2,aura:1},
 Ego:{special:3,supernatural:2,composition:2,aura:0},
};
export function countProperties(properties:string[],category=''){
 const kinds=properties.map(p=>propertyKind(p,category,properties));
 return {special:kinds.filter(k=>k==='especial').length,
  supernatural:kinds.filter(k=>k==='sobrenatural'||k==='fortalecimento').length,
  natural:kinds.filter(k=>k==='natural').length};
}
// Tetos por qualidade aplicados de verdade. Ego tem regras próprias
// (entidade, frente seguinte): aqui só não se bloqueia o perfil base.
export function validateQualityLimits(input:{quality:Item['quality'];properties:string[];category?:string;auraProperty?:string;compositionEffects?:number}){
 const {quality,properties}=input;const category=input.category??'';
 const counts=countProperties(properties,category);const limits=qualityLimits[quality];
 const composition=input.compositionEffects??0;
 if(quality==='Ego')return counts;
 if(counts.special>limits.special)throw new Error(`${quality}: no máximo ${limits.special} ${limits.special===1?'propriedade especial':'propriedades especiais'} (perfil já tem ${counts.special}).`);
 if(counts.supernatural>limits.supernatural)throw new Error(limits.supernatural===0?`${quality} não admite propriedade sobrenatural/fortalecimento.`:`${quality}: no máximo ${limits.supernatural} propriedades sobrenaturais/fortalecimento (perfil já tem ${counts.supernatural}).`);
 if(composition>limits.composition)throw new Error(limits.composition===0?`${quality} não recebe efeito especial de material/composição (9.4).`:`${quality}: no máximo ${limits.composition} efeitos de material especial/composição.`);
 if(quality==='Aura'&&!input.auraProperty)throw new Error('Aura exige exatamente 1 Propriedade de Aura (9.10).');
 if(quality!=='Aura'&&input.auraProperty)throw new Error('Propriedade de Aura só existe em qualidade Aura (9.10).');
 return counts;
}
// Escolha só onde o livro permite variação (criação/aprimoramento genérico):
// propriedade do catálogo, compatível com a categoria, dentro do teto.
// Naturais vêm do modelo; consumível/componente/munição têm perfil fixo.
const choosableGroups:Record<string,string[]> ={
 'Armas corpo a corpo':['Propriedades ofensivas','Propriedades táticas','Propriedades defensivas','Propriedades sobrenaturais'],
 'Armas à distância':['Propriedades ofensivas','Propriedades à distância','Propriedades sobrenaturais'],
 'Armaduras':['Propriedades de armadura','Propriedades defensivas','Propriedades sobrenaturais'],
 'Escudos':['Propriedades defensivas','Propriedades adicionais de escudo','Propriedades sobrenaturais'],
 'Equipamentos mágicos':['Propriedades ofensivas','Propriedades táticas','Propriedades defensivas','Propriedades de armadura','Propriedades adicionais de escudo','Propriedades à distância','Propriedades sobrenaturais'],
 'Acessórios':['Propriedades sobrenaturais'],
 'Equipamentos gerais':[],
 'Aura':[],
};
export function choosableProperties(model:Model,quality:Item['quality'],current:string[]=[]):string[]{
 if(quality==='Aura'||quality==='Ego')return [];
 const groups=choosableGroups[model.category]??[];
 const names=equipmentProperties.filter(p=>groups.includes(p.group)).map(p=>p.name);
 // Fortalecimento (9.9) só em objeto mágico/acessório/ferramenta mágica.
 if(quality==='Mágica'&&['Acessórios','Equipamentos mágicos','Equipamentos gerais','Armaduras','Escudos'].includes(model.category))names.push(...strengtheningPropertyNames);
 return names.filter(name=>!current.some(p=>basePropertyName(p)===name));
}
export function validateChosenProperties(model:Model,quality:Item['quality'],chosen:string[],current:string[]){
 const allowed=choosableProperties(model,quality,current);
 for(const name of chosen){
  if(!allProperties.some(p=>p.name===name))throw new Error(`Propriedade fora do catálogo do livro: ${name}.`);
  if(current.some(p=>basePropertyName(p)===name))throw new Error(`Propriedade já está no perfil do modelo: ${name}.`);
  if(!allowed.includes(name))throw new Error(`Propriedade ${name} não é escolha válida para ${model.category} em qualidade ${quality}.`);
 }
 if(new Set(chosen).size!==chosen.length)throw new Error('Propriedade escolhida duplicada.');
}
export function price(text:string):number|null {if(!text.trim())return null;if(/\d\s*[–—-]\s*\d/.test(text))return null;let total=0,found=false;for(const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*(LU|SL|LI|NR)?/g)){const n=Number(m[1]?.replace(',','.'));total+=n*(m[2]==='LU'?100:m[2]==='LI'?.1:m[2]==='NR'?.01:1);found=true;}return found?Math.round(total*100)/100:null;}
const numeric=(text:string)=>Number(text.replace('−','-').replace(',','.').replace(/[^\d.\-]/g,''))||0;
const values=(text:string)=>text.split('/').map(numeric);
const naturalNames=[...naturalPropertyNames,'FOR'];
export function lowerDice(formula:string){return formula.replace(/d(\d+)/g,(_,n:string)=>`d${({4:4,6:4,8:6,10:8,12:10} as Record<number,number>)[Number(n)]??4}`);}
// Bônus de acessório/mágico extraídos do texto de Efeito (9.12). O grupo é por
// TIPO de efeito (accessory:<stat>): bônus equivalentes não somam (duas
// Vitalidades, dois +CA de acessório), bônus distintos coexistem e
// armadura/escudo somam com acessório (grupos armor/shield separados).
function effectBonuses(text:string,source:string):Bonus[]{
 const b:Bonus[]=[];const push=(stat:string,value:number)=>b.push({source,stat,value,group:`accessory:${stat}`});
 for(const [stat,pattern] of [['pv',/\+?(\d+) PV m[áa]ximos/],['pk',/\+?(\d+) PK m[áa]ximos/],['pe',/\+?(\d+) PE m[áa]ximos/],['ca',/\+?(\d+) CA/],['rdPhysical',/\+?(\d+) RD f[íi]sico/],['rdEnergy',/\+?(\d+) RD energ[ée]tico/],['movement',/\+(\d+) m(?:\s+deslocamento)?\b/],['accuracy',/\+?(\d+) acerto convencional/],['damage',/\+?(\d+) dano f[íi]sico convencional/]] as const){
  const m=text.match(pattern);if(m?.[1]&&!/\d+ PK[,;]/.test(text))push(stat,Number(m[1]));}
 if(/furtividade em movimento/i.test(text)&&text.includes('+2'))push('skill:Furtividade:movimento',2);
 else if(/Furtividade/.test(text)&&text.includes('+2'))push('skill:Furtividade',2);
 if(/\+2 escalada/.test(text))push('skill:Atletismo:escalada',2);
 return b;
}
// Propriedades cujo efeito está descrito no texto de Efeito de itens mágicos e
// acessórios (9.9/9.12), sem o nome da propriedade no perfil: inferidas para o
// backend aplicar a regra da propriedade correspondente.
export function inferredProperties(effect:string):string[]{
 const found:string[]=[];
 if(/Retorno à mão livre/.test(effect))found.push('Retorno');
 if(/reduz 2d6 energético após RD/.test(effect))found.push('Absorvente');
 if(/\+5 DUR no descanso longo/.test(effect))found.push('Autorrestauradora');
 if(/−1 PK ativação/.test(effect))found.push('Espiritual');
 if(/\+1d6 PV por descanso breve/.test(effect))found.push('Recuperação');
 if(/\+2 resistência mental/.test(effect))found.push('Concentração');
 if(/\+1 acerto Karma/.test(effect))found.push('Precisão Espiritual');
 return found;
}
export function modelProfile(model:Model,quality:Item['quality']=model.quality as Item['quality'],material='',chosenProperties:string[]=[]):ItemProfile{
 const materialDef=validateMaterial(material);
 if(materialDef&&materialDef.tier!=='convencional'&&!['Mágica','Aura','Ego'].includes(quality))throw new Error(`Material ${materialDef.tier} (${material}) só concede efeito em qualidade Mágica/Aura (9.4); ${quality} não recebe efeito especial de composição.`);
 const o=model.original as Record<string,string>;const desc=Object.entries(o).map(([k,v])=>`${k}: ${v}`).join('\n');const structural=o['PV/DUR/RDE']??'';const [pv=0,dur=0,rde=0]=values(structural);const damageText=o['Dano / crítico']??o['Dano / crítico / alcance']??'';const damage=damageText.match(/(?:\d+)?d\d+/)?.[0]??'';const crit=damageText.match(/(\d+)(?:[–-]20)?\s*[×x]\s*(\d+)/);const propText=o['Propriedades']??o['Propriedades especiais']??o['Propriedades e requisitos']??'';let properties=propText.split(/,\s*|;\s*/).filter(Boolean);const natural=properties.filter(p=>naturalNames.some(n=>p.startsWith(n)));if(quality==='Mundana')properties=properties.filter(p=>natural.includes(p)||p.includes('*'));properties=properties.map(p=>p.replace('*',''));
 const [ca=0,rdPhysical=0,rdEnergy=0]=values(o['CA/RD-F/RD-E']??o['CA']??'');const [strength=0,movement=0]=values(o['FOR/MOV']??'');let slot='';let proficiency='';const category=model.category;let hp=pv,du=dur,rd=rde;
 if(category==='Armas corpo a corpo')proficiency=model.group.includes('leves')?'Armas Leves':model.group.includes('médias')?'Armas Médias':model.group.includes('pesadas')?'Armas Pesadas':'Armas Exóticas';
 if(category==='Armas à distância')proficiency=/Dardo|Azagaia|Shuriken|Chakram|Boleadeira/.test(model.name)?'Arremesso':propText.includes('Exótica')?'Armas Exóticas':'Armas à Distância';
 if(category==='Armaduras'){slot='Armadura';proficiency=model.name.includes('(L)')?'Armaduras Leves':model.name.includes('(M)')?'Armaduras Médias':'Armaduras Pesadas';}
 if(category==='Escudos'){proficiency='Escudos';properties.push('Aparar','Guarda Total');}
 if(category==='Acessórios'){const structs:Record<string,number[]>={Cabeça:[15,25,1],Pescoço:[10,20,1],Costas:[20,35,0],Pulsos:[20,30,2],Cintura:[20,35,1],Anel:[10,20,2],Pés:[25,40,1]};const space=Object.keys(o).find(k=>k in structs)??'';slot=space==='Anel'?'Anel esquerdo':space;const base=structs[space];if(base){hp=(base[0]??0)+(quality==='Mundana'?-5:quality==='Mágica'?5:0);du=(base[1]??0)+(quality==='Mundana'?-10:quality==='Mágica'?10:0);rd=(base[2]??0)+(quality==='Mundana'?-1:quality==='Mágica'?1:0);}}
 if(quality==='Mundana'&&['Armas corpo a corpo','Armas à distância','Armaduras','Escudos'].includes(category)){hp=Math.max(5,hp-10);du=Math.max(5,du-15);rd=Math.max(0,rd-1);}
 if(category==='Equipamentos gerais'&&/Ferramentas profissionais|Instrumentos artísticos/.test(model.group)){slot='Ferramenta';hp=25+(quality==='Ferro'?5:0);du=40+(quality==='Ferro'?15:0);rd=2+(quality==='Ferro'?1:0);}
 const mat=materialDef;const mo=mat?.original as Record<string,string>|undefined;const delta=values(mo?.['Δ PV / DUR / RDE']??'');hp+=delta[0]??0;du+=delta[1]??0;rd+=delta[2]??0;
 // Efeitos de material mágico/lendário (9.4): mecânicos claros aplicados;
 // os demais ficam narrativos/manuais, sem cobrança automática.
 let materialEffect='';let materialManual=false;let compositionEffects=0;const materialBonuses:Bonus[]=[];
 if(mat&&mat.tier!=='convencional'){compositionEffects=1;materialEffect=mo?.['Efeito compatível']??mo?.['Aplicação individual']??'';
  const grant=(property:string)=>{if(!properties.includes(property))properties.push(property);};
  if(mat.name==='Adamantita'){hp+=15;du+=10;rd+=2;}
  else if(mat.name==='Mithril'){du+=10;}
  else if(mat.name==='Ignarium'){if(category==='Armaduras')materialBonuses.push({source:mat.name,stat:'rdFire',value:3,group:'material:rdFire'});else grant('Ígnea');}
  else if(mat.name==='Cryonita'){if(category==='Armaduras')materialBonuses.push({source:mat.name,stat:'rdIce',value:3,group:'material:rdIce'});else grant('Glacial');}
  else if(mat.name==='Voltarium'){if(category.startsWith('Armas'))grant('Trovejante');else materialManual=true;}
  else if(mat.name==='Madeira Espiritual')grant('Autorrestauradora');
  else if(mat.name==='Seda Espectral')grant('Absorvente');
  else materialManual=true; // Etherium (escolha), Cristal, Vitalium e lendários: análise própria/manual.
 }
 const recover:Record<string,string>='recover' in model?model.recover as Record<string,string>:{};if(model.group==='Combinada'||o['Combinada']){for(const m of (o['Recuperação']??'').matchAll(/(\d+d\d+|\d+)\s*(PV|PE|PK)/g)){const key=m[2]?.toLowerCase();if(key&&m[1])recover[key]=m[1];}}
 const p=profileSchema.parse({name:model.name,category:category==='Materiais'?'Componentes':category,section:model.section,description:desc,damage:quality==='Mundana'?lowerDice(damage):damage,damageType:damageText.match(/d\d+\s+([CPI/]+)/)?.[1]??'',critical:crit?.[1]?Number(crit[1]):20,multiplier:crit?.[2]?Number(crit[2]):2,range:numeric(o['Alc. m']??''),pv:Math.max(hp>0?5:0,hp),dur:Math.max(du>0?5:0,du),rde:Math.max(0,rd),ca:Math.max(0,ca-(quality==='Mundana'?1:0)),rdPhysical:Math.max(0,rdPhysical-(quality==='Mundana'?1:0)),rdEnergy:Math.max(0,rdEnergy-(quality==='Mundana'?1:0)),movement,strength:strength||numeric(propText.match(/FOR (\d+)/)?.[1]??'')||(propText.includes('Pesada')?(/Machado duplo|Martelo Grande/.test(model.name)?4:3):0),proficiency,properties,natural,slot,recover,thrownRange:Number(propText.match(/Arremessável (\d+) m/)?.[1]??(category==='Armas à distância'&&propText.includes('Arremessável')?numeric(o['Alc. m']??''):0)),versatileDamage:(()=>{const v=propText.match(/Versátil ((?:\d+)?d\d+)/)?.[1]??'';return quality==='Mundana'&&v?lowerDice(v):v;})(),bonuses:[...effectBonuses(o['Efeito']??'',model.name),...materialBonuses],chosenProperties:[...chosenProperties],materialEffect,materialManual,compositionEffects,price:price(model.priceText.includes('/')?(quality==='Mundana'?model.priceText.split('/')[0]??'':model.priceText.split('/')[1]??''):model.priceText),provisional:model.section==='9.5'});
 for(const property of inferredProperties(o['Efeito']??''))if(!p.properties.includes(property))p.properties.push(property);
 if(category==='Armas à distância'&&proficiency!=='Arremesso'){p.ammunition=/Grande arco/.test(model.name)?'Flechas grandes':/Arco/i.test(model.name)?'Flechas':/Besta repetidora/.test(model.name)?'Virotes de repetição':/Besta pesada/.test(model.name)?'Virotes pesados':/Besta/.test(model.name)?'Virotes':/Funda/.test(model.name)?'Pedras':/Estilingue/.test(model.name)?'Esferas metálicas':/Zarabatana/.test(model.name)?'Dardos de zarabatana':'Projéteis mecânicos';p.capacity=Number(propText.match(/Repetidora \((\d+)\)/)?.[1]??(propText.includes('Recarga')?1:0));}
 if(category==='Escudos'){p.damage=quality==='Mundana'?'1d4':/Bastião/.test(model.name)?'1d10':/Torre|Pavês|Guardião|Espinhoso/.test(model.name)?'1d8':/Duelo|Reforçado|Heráldico|Cavalaria/.test(model.name)?'1d6':'1d4';if(quality==='Mundana')p.damage=lowerDice(/Bastião/.test(model.name)?'1d10':/Torre|Pavês|Guardião|Espinhoso/.test(model.name)?'1d8':/Duelo|Reforçado|Heráldico|Cavalaria/.test(model.name)?'1d6':'1d4');p.range=1;}
 if(category==='Equipamentos mágicos'&&o['Base / material']){const [base,matName]=o['Base / material'].split(' / ');const wantedCategory=o['Escudo']?'Escudos':o['Armadura']?'Armaduras':'';const normal=itemModels.find(m=>(!wantedCategory||m.category===wantedCategory)&&(m.name.replace(/ \([LMP]\)$/,'').toLowerCase()===base?.toLowerCase()||base==='Completa'&&m.name.startsWith('Armadura Completa')));if(normal){const inherited=modelProfile(normal,'Mágica',matName??'');Object.assign(p,{...inherited,name:model.name,category:inherited.category,section:model.section,description:desc,price:price(model.priceText),chosenProperties:[...chosenProperties],compositionEffects:Math.max(p.compositionEffects,inherited.compositionEffects),materialEffect:p.materialEffect||inherited.materialEffect,materialManual:p.materialManual||inherited.materialManual});const effect=o['Efeito']??'';for(const field of ['pv','dur','rde'] as const){const match=effect.match(new RegExp(`${field.toUpperCase()} (\\d+)`));if(match?.[1])p[field]=Number(match[1]);}const caMatch=effect.match(/CA \+(\d+)/);if(caMatch?.[1])p.ca=Number(caMatch[1]);const rdMatch=effect.match(/RD-F (\d+)/);if(rdMatch?.[1])p.rdPhysical=Number(rdMatch[1]);const forMatch=effect.match(/FOR (\d+)/);if(forMatch?.[1])p.strength=Number(forMatch[1]);const movMatch=effect.match(/MOV (−?\d+)/);if(movMatch?.[1])p.movement=Number(movMatch[1].replace('−','-'));for(const property of catalog.properties)if(effect.includes(property.name+':')&&!p.properties.includes(property.name))p.properties.push(property.name);for(const property of inferredProperties(effect))if(!p.properties.includes(property))p.properties.push(property);}}
 if(category==='Aura'){const auraName=model.name.split(' / ')[0]??model.name;const rule=catalog.rules.find(r=>r.section==='9.10'&&r.text.startsWith(`${auraName} —`));p.auraProperty=rule?.text??auraName;}
 if(chosenProperties.length){validateChosenProperties(model,quality,chosenProperties,p.properties);for(const name of chosenProperties)if(!p.properties.includes(name))p.properties.push(name);}
 if(material==='Mithril'&&p.strength>0)p.strength-=1;
 validateQualityLimits({quality,properties:p.properties,category:p.category,auraProperty:p.auraProperty,compositionEffects:p.compositionEffects});
 return p;
}
export function createItem(model:Model,quality:Item['quality'],material='',id=crypto.randomUUID(),chosenProperties:string[]=[]):Item{if(!qualities.includes(quality))throw new Error('Qualidade inválida.');const profile=modelProfile(model,quality,material,chosenProperties);return {id,model_id:model.id,quality,material,quantity:1,profile,pv:profile.pv,dur:profile.dur,slot:'',bound:false,thrown:false,occupied:false,loaded:0,notes:''};}
export const legacyNames:Record<string,string>={sword:'Espada Longa',mail:'Cota de Malha (M)',buckler:'Broquel (L)',heraldic:'Heráldico (M)',full:'Armadura Completa (P)',spear:'Lança',katana:'Katana',leather:'Couro (L)',silent:'Botas Silenciosas',bow:'Arco longo',dagger:'Adaga',arrows:'Flechas',quiver:'Aljava',scope:'Luneta',martial:'Vestimenta Marcial (L)',bracelets:'Braceletes de Treinamento',climb:'Botas de Escalada',life:'Poção Vida Comum','life-small':'Poção Vida Menor',stamina:'Poção Estamina Comum','stamina-small':'Poção Estamina Menor',karma:'Poção Karma Comum',engineering:'Engenharia',smith:'Ferraria',cooking:'Culinária','first-aid':'Kit de primeiros socorros (Ferro)','scroll-heal':'Cura Espiritual','scroll-projectile':'Projétil de Karma','scroll-light':'Luz Espiritual',investigation:'Investigação',thieves:'Ladinagem',glass:'Lupa',smoke:'Esfera de Fumaça'};
export function itemState(item:Item){return item.profile.pv>0&&item.pv===0?'Destruído':item.pv<item.profile.pv||item.profile.dur>0&&item.dur===0?'Danificado':item.dur<item.profile.dur?'Desgastado':'Íntegro';}
// Compra na criação (decisão do Emanuel sobre 9.18): a lista mostra TODOS os
// modelos do catálogo + materiais, mas toda compra nasce MUNDANA, com preço
// Mundano e penalidades de categoria do perfil Mundano. Modelos cuja
// qualidade oficial é Mágica/Aura não viram compra Mundana genérica (efeito
// sobrenatural não existe em Mundana, 9.1): ficam listados e sinalizados
// para autorização/cadastro do mestre. Sem preço no livro, idem.
export type CreationAvailability={purchasable:boolean;reason:string;priceSl:number|null;priceNr:number|null};
export function creationAvailability(model:Model):CreationAvailability{
 if(model.category==='Aura')return {purchasable:false,reason:'Arma de Aura é entidade consciente: vínculo narrativo pelo mestre (9.10), não compra.',priceSl:null,priceNr:null};
 if(model.quality==='Mágica')return {purchasable:false,reason:'Qualidade oficial Mágica: fora da compra Mundana da criação; aquisição com autorização do mestre.',priceSl:null,priceNr:null};
 if(model.category==='Equipamentos gerais'&&model.quality==='Ferro')return {purchasable:false,reason:'Variante Ferro de ferramenta/instrumento (9.13): na criação compre a variante Mundana do mesmo item.',priceSl:null,priceNr:null};
 let profile:ItemProfile;
 try{profile=modelProfile(model,'Mundana');}catch(e){return {purchasable:false,reason:e instanceof Error?e.message:'Perfil Mundano indisponível.',priceSl:null,priceNr:null};}
 if(profile.price===null)return {purchasable:false,reason:'Sem preço fechado no livro: valor definido pelo mestre.',priceSl:null,priceNr:null};
 return {purchasable:true,reason:'',priceSl:profile.price,priceNr:Math.round(profile.price*100)};
}
export const creationCatalog:Model[]=listedCatalogModels;

// Munição convencional é vendida em pacote (9.6): preço é do pacote e a
// instância nasce com a quantidade real de unidades.
export function packQuantity(model:Model):number{
 const raw=(model.original as Record<string,string>)['Quantidade'];
 const parsed=raw?Number.parseInt(raw,10):NaN;
 return Number.isFinite(parsed)&&parsed>0?parsed:1;
}

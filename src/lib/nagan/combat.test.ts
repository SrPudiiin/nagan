import { describe,it,expect,vi,afterEach } from 'vitest';
import { emptySheet,resourceTotals,normalizeResources } from './rules';
import { combatStateSchema,actionSchema,type Item } from './combat-model';
import { itemModels,createItem } from './item-catalog';
import { structuralDamage,upgradeProfile,equipmentBonuses,equipItem,bindItem,applySheetAction,skillBonus,sumBonuses,specialAmmunition,propertyStatus,manualProperties,ammunitionCompatible } from './combat';
import { rollDice } from './dice';
function sheet(){const s=emptySheet();s.race='1';s.points={FOR:4,AGI:4,VIG:2,INT:3,ESP:3,COR:0};s.proficiencies=['Armas Médias','Armaduras Médias','Escudos'];s.resources={pv:30,pe:12,pk:15};s.skills=['Atletismo'];return s;}
function item(name:string,quality:Item['quality']='Ferro'){const m=itemModels.find(m=>m.name===name);if(!m)throw new Error(name);return createItem(m,quality);}
const act=(kind:string,extra:Record<string,unknown>={})=>actionSchema.parse({kind,sheetId:crypto.randomUUID(),requestId:crypto.randomUUID(),version:1,...extra});
describe('Inventário e combate integrados',()=>{
 it('Espada Longa Mundana preserves model but reduces d10 to d8 and 30/40/3 to 20/25/2',()=>{const a=item('Espada Longa','Mundana'),b=item('Espada Longa');expect(a.model_id).toBe(b.model_id);expect(a.profile.damage).toBe('d8');expect([a.profile.pv,a.profile.dur,a.profile.rde]).toEqual([20,25,2]);expect(a.profile.properties).toContain('Aparar');expect(a.profile.properties).not.toContain('Poderosa');expect(b.profile.properties).toContain('Poderosa');});
 it('quality does not imply a material',()=>{expect(item('Espada Longa').material).toBe('');});
 it('RDE reduces direct damage then DUR absorbs before PV',()=>{const i=item('Espada Longa');const a=structuralDamage(i,50);expect(a.dur).toBe(0);expect(a.pv).toBe(23);});
 it('zero DUR is functional until structural PV are lost',()=>{const i=item('Espada Longa');i.dur=0;expect(equipItem(sheet(),[i],i.id,'Mão direita')[0]?.slot).toBe('Mão direita');});
 it('upgrade preserves 5 lost PV as 25 of 30',()=>{const i=item('Espada Longa','Mundana');i.pv=15;const a=upgradeProfile(i,'Ferro');expect(a.pv).toBe(25);expect(a.dur).toBe(40);});
 it('conventional upgrades cannot create Aura',()=>{expect(()=>upgradeProfile(item('Espada Longa'),'Aura')).toThrow();});
 it('two identical weapons have independent IDs and integrity',()=>{const a=item('Espada Longa'),b=item('Espada Longa');a.dur=15;expect(a.id).not.toBe(b.id);expect(b.dur).toBe(40);});
 it('one main armor occupies its own slot',()=>{const a=item('Cota de Malha (M)'),b=item('Brigandina (M)');const equipped=equipItem(sheet(),[a,b],a.id,'Armadura');expect(()=>equipItem(sheet(),equipped,b.id,'Armadura')).toThrow('ocupado');});
 it('armor 2 plus shield 2 plus accessory 1 apply to CA and disappear on unequip',()=>{const s=sheet(),a=item('Cota de Malha (M)'),b=item('Heráldico (M)'),c=item('Proteção','Mágica');a.slot='Armadura';b.slot='Mão esquerda';c.slot='Anel esquerdo';c.bound=true;s.equipmentEffects=equipmentBonuses(s,[a,b,c],combatStateSchema.parse({}));expect(resourceTotals(s).ca).toBe(20);b.slot='';s.equipmentEffects=equipmentBonuses(s,[a,b,c],combatStateSchema.parse({}));expect(resourceTotals(s).ca).toBe(18);});
 it('two shield bonuses use only the largest',()=>{const s=sheet(),a=item('Heráldico (M)'),b=item('Broquel (L)');a.slot='Mão esquerda';b.slot='Mão direita';s.equipmentEffects=equipmentBonuses(s,[a,b],combatStateSchema.parse({}));expect(resourceTotals(s).ca).toBe(17);});
 it('four magic accessories can bind but fifth is rejected',()=>{const items=Array.from({length:5},()=>item('Proteção','Mágica'));let current=items;for(const i of items.slice(0,4))current=bindItem(current,i.id);const fifth=items[4];if(!fifth)throw new Error('missing');expect(()=>bindItem(current,fifth.id)).toThrow('quatro');});
 it('max PV equipment bonuses do not heal current and removing clamps excess',()=>{const s=sheet(),i=item('Amuleto da Vitalidade','Mágica');i.slot='Pescoço';i.bound=true;s.equipmentEffects=equipmentBonuses(s,[i],combatStateSchema.parse({}));expect(resourceTotals(s).pv).toBe(50);expect(normalizeResources(s,false).resources?.pv).toBe(30);s.resources={pv:48,pe:12,pk:15};s.equipmentEffects=[];expect(normalizeResources(s,false).resources?.pv).toBe(40);});
 it('training +3 is replaced with +6 and then +9',()=>{const s=sheet();expect(skillBonus(s,'Atletismo').training).toBe(3);s.progression={attributes:{},skills:{Atletismo:2},proficiencies:[],abilities:[],classGrade:0,egoStage:''};expect(skillBonus(s,'Atletismo').training).toBe(6);s.progression.skills['Atletismo']=3;expect(skillBonus(s,'Atletismo').training).toBe(9);});
 it('confirmed successful longsword attack spends 2 PE and 1 DUR with FOR damage',()=>{const s=sheet(),i=item('Espada Longa');i.slot='Mão direita';const state=combatStateSchema.parse({pending:{itemId:i.id,roll:15,dice:[15],bonus:4,attribute:'FOR',hit:true,critical:false,activation:'',ammunitionId:'',cost:2}});const a=applySheetAction(s,[i],state,act('confirm-attack'),false);expect(a.sheet.resources?.pe).toBe(10);expect(a.items[0]?.dur).toBe(39);expect(a.details['attribute']).toBe(4);expect(Number(a.details['damage'])).toBeGreaterThanOrEqual(7);});
 it('missed attack does not apply conventional DUR wear',()=>{const s=sheet(),i=item('Espada Longa');i.slot='Mão direita';const state=combatStateSchema.parse({pending:{itemId:i.id,roll:2,dice:[2],bonus:4,attribute:'FOR',hit:false,critical:false,activation:'',ammunitionId:'',cost:2}});const a=applySheetAction(s,[i],state,act('confirm-attack'),false);expect(a.items[0]?.dur).toBe(40);});
 it('consuming potion decreases quantity and recovers without exceeding max',()=>{const s=sheet(),i=item('Poção Vida Comum','Mundana');i.quantity=2;const a=applySheetAction(s,[i],combatStateSchema.parse({}),act('consume',{itemId:i.id}),false);expect(a.items[0]?.quantity).toBe(1);expect(a.sheet.resources?.pv).toBeGreaterThan(30);expect(a.sheet.resources?.pv).toBeLessThanOrEqual(40);});
 it('third recovery in ten minutes is rejected',()=>{const i=item('Poção Vida Comum','Mundana');expect(()=>applySheetAction(sheet(),[i],combatStateSchema.parse({recoveryTimes:[100,200]}),act('consume',{itemId:i.id}),false,1000)).toThrow('duas');});
 it('Aparar requires a result strictly above the enemy attack',()=>{const s=sheet(),i=item('Espada Longa');i.slot='Mão direita';const a=applySheetAction(s,[i],combatStateSchema.parse({}),act('parry',{itemId:i.id,target:100}),false);expect(a.details['success']).toBe(false);expect(a.sheet.resources?.pe).toBe(9);expect(a.state.reaction).toBe(false);});
 it('Defesa Total spends 4 PE and prevents further attacks',()=>{const s=sheet(),i=item('Heráldico (M)');i.slot='Mão esquerda';const a=applySheetAction(s,[i],combatStateSchema.parse({inCombat:true}),act('defense',{itemId:i.id}),false);expect(a.sheet.resources?.pe).toBe(8);expect(a.state.totalDefense).toBe(i.id);expect(()=>applySheetAction(a.sheet,a.items,a.state,act('roll',{formula:'1d20'}),false)).toThrow('encerrou');});
 it('Ego stage II and III replace stage I rather than adding',()=>{const s=sheet();s.race='13';s.ego.profile='Katana';s.progression={attributes:{},skills:{},proficiencies:[],abilities:[],classGrade:0,egoStage:'II — Pré-Liberação'};expect([resourceTotals(s).pv,resourceTotals(s).dur,resourceTotals(s).rde]).toEqual([55,75,4]);s.progression.egoStage='III — Desperto';expect([resourceTotals(s).pv,resourceTotals(s).dur,resourceTotals(s).rde]).toEqual([80,105,5]);});
 it('random dice produce bounded non-fixed totals and reject oversized requests',()=>{const values=Array.from({length:30},()=>rollDice('1d20 + FOR',{FOR:4}).total);expect(values.every(v=>v>=5&&v<=24)).toBe(true);expect(new Set(values).size).toBeGreaterThan(1);expect(()=>rollDice('101d20')).toThrow('100');});
});

describe('Fases 2–3: Defesa Total, Aparar, RD, propriedades e munição especial',()=>{
 afterEach(()=>vi.restoreAllMocks());
 // rollDice usa crypto.getRandomValues: valor v produz dado v%sides+1 (v<lados => v+1).
 const fixedDie=(v:number)=>vi.spyOn(globalThis.crypto,'getRandomValues')
  .mockImplementation(((arr:Int32Array)=>{arr.fill(v);return arr;}) as never);
 const armed=(name:string,quality:Item['quality']='Ferro')=>{const i=item(name,quality);i.slot='Mão direita';return i;};
 const ammo=(name:string,quantity:number)=>{const i=item(name);i.quantity=quantity;return i;};

 it('Defesa Total bloqueia equipar, recurso, condições, repetir e Aparar até o próximo turno',()=>{
  const s=sheet(),shield=item('Heráldico (M)');shield.slot='Mão esquerda';const sword=item('Espada Longa');
  const a=applySheetAction(s,[shield,sword],combatStateSchema.parse({inCombat:true}),act('defense',{itemId:shield.id}),false);
  expect(a.details['peCost']).toBe(4);expect(a.details['shield']).toBe('Heráldico (M)');
  for(const action of [
   act('equip',{itemId:sword.id,slot:'Mão direita'}),
   act('unequip',{itemId:shield.id}),
   act('resource',{resource:'pv',amount:-1,reason:'teste'}),
   act('conditions',{conditions:['Lento']}),
   act('defense',{itemId:shield.id}),
   act('parry',{itemId:shield.id,target:10}),
  ])expect(()=>applySheetAction(a.sheet,a.items,a.state,action,false)).toThrow('encerrou');
  const next=applySheetAction(a.sheet,a.items,a.state,act('turn'),false);
  expect(next.state.totalDefense).toBe('');
 });
 it('Defesa Total absorve no escudo e só o excedente atinge o portador',()=>{
  const s=sheet(),shield=item('Heráldico (M)');shield.slot='Mão esquerda';
  const a=applySheetAction(s,[shield],combatStateSchema.parse({inCombat:true}),act('defense',{itemId:shield.id}),false);
  const hit=applySheetAction(a.sheet,a.items,a.state,act('receive-damage',{amount:40}),false);
  expect(hit.details['personalDamage']).toBe(0);
  expect(hit.items[0]?.dur).toBe(65-(40-3));expect(hit.sheet.resources?.pv).toBe(30);
  const big=applySheetAction(a.sheet,a.items,a.state,act('receive-damage',{amount:130}),false);
  expect(big.details['grossDamage']).toBe(130);expect(big.details['shieldExcess']).toBe(12);
  expect(big.details['personalDamage']).toBe(12);expect(big.sheet.resources?.pv).toBe(18);
  expect(big.state.totalDefense).toBe('');
  const demolishing=applySheetAction(a.sheet,a.items,a.state,act('receive-damage',{amount:60,demolishing:true}),false);
  expect(demolishing.details['shieldStructural']).toBe(117);
  expect(demolishing.details['personalDamage']).toBe(1);
 });
 it('Aparar com sucesso cobra Reação+3 PE, desgasta e libera contra-ataque gratuito',()=>{
  const s=sheet(),sword=armed('Espada Longa');
  const a=applySheetAction(s,[sword],combatStateSchema.parse({}),act('parry',{itemId:sword.id,target:0}),false);
  expect(a.details['success']).toBe(true);expect(a.sheet.resources?.pe).toBe(9);
  expect(a.state.reaction).toBe(false);expect(a.items[0]?.dur).toBe(35);
  expect(a.details['counterattackAvailable']).toBe(true);expect(a.state.counterattack).toBe(true);
  const attack=applySheetAction(a.sheet,a.items,a.state,act('attack',{itemId:sword.id}),false);
  expect(attack.state.pending?.cost).toBe(0);expect(attack.state.counterattack).toBe(false);
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack',{hit:true}),false);
  expect(confirm.sheet.resources?.pe).toBe(9);expect(confirm.items[0]?.dur).toBe(34);
 });
 it('Aparar empatado falha e os custos são gastos',()=>{
  fixedDie(9); // 1d20=10, +AGI 5 (4+racial) = 15
  const s=sheet(),sword=armed('Espada Longa');
  const a=applySheetAction(s,[sword],combatStateSchema.parse({}),act('parry',{itemId:sword.id,target:15}),false);
  expect(a.details['success']).toBe(false);expect(a.sheet.resources?.pe).toBe(9);
  expect(a.items[0]?.dur).toBe(40);expect(a.state.counterattack).toBe(false);
 });
 it('Aparar contra 20 natural: manual não cobra, deny cobra e falha, allow usa a regra normal',()=>{
  const s=sheet(),sword=armed('Espada Longa');
  expect(()=>applySheetAction(s,[sword],combatStateSchema.parse({}),
   act('parry',{itemId:sword.id,target:24,attackerNatural20:true}),false)).toThrow('resolução do mestre');
  expect(s.resources?.pe).toBe(12);
  const denied=applySheetAction(s,[sword],combatStateSchema.parse({}),
   act('parry',{itemId:sword.id,target:24,attackerNatural20:true,parryResolution:'deny'}),false);
  expect(denied.details['success']).toBe(false);expect(denied.sheet.resources?.pe).toBe(9);
  expect(denied.state.reaction).toBe(false);expect(denied.items[0]?.dur).toBe(40);
  const allowed=applySheetAction(s,[sword],combatStateSchema.parse({}),
   act('parry',{itemId:sword.id,target:0,attackerNatural20:true,parryResolution:'allow'}),false);
  expect(allowed.details['success']).toBe(true);expect(allowed.state.counterattack).toBe(true);
 });
 it('dano recebido com applyRD reduz pelo RD físico e Amortecedora só uma vez',()=>{
  const s=sheet(),armor=item('Cota de Malha (M)');armor.slot='Armadura';
  const first=applySheetAction(s,[armor],combatStateSchema.parse({}),
   act('receive-damage',{amount:20,applyRD:true}),false);
  expect(first.details['rdApplied']).toBe(2);
  expect((first.details['cushion'] as {reduction:number}).reduction).toBe(2);
  expect(first.details['personalDamage']).toBe(16);expect(first.sheet.resources?.pv).toBe(14);
  expect(first.details['armorStructural']).toBe(6);expect(first.items[0]?.dur).toBe(44);
  const second=applySheetAction(first.sheet,first.items,first.state,
   act('receive-damage',{amount:20,applyRD:true}),false);
  expect(second.details['cushion']).toBeNull();expect(second.details['personalDamage']).toBe(18);
 });
 it('dano energético usa RD energético e Isolante; sem applyRD o padrão é preservado',()=>{
  const s=sheet(),armor=item('Lamelar (M)');armor.slot='Armadura';
  const energy=applySheetAction(s,[armor],combatStateSchema.parse({}),
   act('receive-damage',{amount:10,damageKind:'energy',applyRD:true}),false);
  expect(energy.details['rdApplied']).toBe(1);expect(energy.details['personalDamage']).toBe(7);
  const cota=item('Cota de Malha (M)');cota.slot='Armadura';
  const plain=applySheetAction(sheet(),[cota],combatStateSchema.parse({}),
   act('receive-damage',{amount:20}),false);
  expect(plain.details['rdApplied']).toBe(0);expect(plain.details['personalDamage']).toBe(18);
 });
 it('dano mental e ignore-armor não interceptam, não sofrem RD nem desgastam armadura',()=>{
  const s=sheet(),armor=item('Cota de Malha (M)');armor.slot='Armadura';
  const shield=item('Heráldico (M)');shield.slot='Mão esquerda';
  const defense=applySheetAction(s,[armor,shield],combatStateSchema.parse({inCombat:true}),
   act('defense',{itemId:shield.id}),false);
  const mental=applySheetAction(defense.sheet,defense.items,defense.state,
   act('receive-damage',{amount:10,damageKind:'mental',applyRD:true}),false);
  expect(mental.details['personalDamage']).toBe(10);expect(mental.details['rdApplied']).toBe(0);
  expect(mental.items.find(i=>i.id===shield.id)?.dur).toBe(65);
  expect(mental.items.find(i=>i.id===armor.id)?.dur).toBe(50);
  const ignore=applySheetAction(sheet(),[armor],combatStateSchema.parse({}),
   act('receive-damage',{amount:10,damageKind:'ignore-armor',applyRD:true}),false);
  expect(ignore.details['personalDamage']).toBe(10);expect(ignore.items[0]?.dur).toBe(50);
 });
 it('Demolidora desgasta a armadura pelo dano integral menos RDE',()=>{
  const s=sheet(),armor=item('Brigandina (M)');armor.slot='Armadura';
  const a=applySheetAction(s,[armor],combatStateSchema.parse({}),
   act('receive-damage',{amount:20,demolishing:true}),false);
  expect(a.details['armorStructural']).toBe(17);expect(a.items[0]?.dur).toBe(33);
  const normal=applySheetAction(sheet(),[armor],combatStateSchema.parse({}),
   act('receive-damage',{amount:20}),false);
  expect(normal.details['armorStructural']).toBe(7);
 });
 it('Glacial exige VIG do alvo, cobra 2 PK no acerto e registra o oposto INT/VIG',()=>{
  fixedDie(14); // d20=15; oposto 15+INT 3=18 contra 15+VIG 2=17
  const s=sheet(),katana=armed('Katana do Inverno','Mágica');
  expect(()=>applySheetAction(s,[katana],combatStateSchema.parse({}),
   act('attack',{itemId:katana.id,activation:'Glacial',target:5}),false)).toThrow('VIG do alvo');
  const attack=applySheetAction(s,[katana],combatStateSchema.parse({}),
   act('attack',{itemId:katana.id,activation:'Glacial',target:5,targetVigor:2}),false);
  expect(attack.sheet.resources?.pk).toBe(15);
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack'),false);
  expect(confirm.sheet.resources?.pk).toBe(13);
  const glacial=confirm.details['glacial'] as {success:boolean;condition:string};
  expect(glacial.success).toBe(true);expect(glacial.condition).toBe('Lento');
  const missState=combatStateSchema.parse({pending:{itemId:katana.id,roll:2,dice:[2],bonus:4,
   attribute:'FOR',hit:false,critical:false,activation:'Glacial',ammunitionId:'',cost:2,targetVigor:2}});
  const miss=applySheetAction(sheet(),[katana],missState,act('confirm-attack'),false);
  expect(miss.sheet.resources?.pk).toBe(15);
 });
 it('Trovejante exige criatura adjacente e rola 1d6 energético no acerto',()=>{
  fixedDie(14); // d20=15 acerta; 1d6=3
  const s=sheet();s.proficiencies.push('Armas à Distância');
  const bow=armed('Arco da Tempestade','Mágica'),arrows=ammo('Flechas',5);
  expect(()=>applySheetAction(s,[bow,arrows],combatStateSchema.parse({}),
   act('attack',{itemId:bow.id,ammunitionId:arrows.id,activation:'Trovejante',target:5}),false))
   .toThrow('adjacente');
  const attack=applySheetAction(s,[bow,arrows],combatStateSchema.parse({}),
   act('attack',{itemId:bow.id,ammunitionId:arrows.id,activation:'Trovejante',target:5,adjacentTarget:true}),false);
  expect(attack.items.find(i=>i.id===arrows.id)?.quantity).toBe(5);
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack'),false);
  expect(confirm.sheet.resources?.pk).toBe(13);
  expect(confirm.items.find(i=>i.id===arrows.id)?.quantity).toBe(4);
  const trovejante=confirm.details['trovejante'] as {damage:number;damageType:string};
  expect(trovejante.damage).toBe(3);expect(trovejante.damageType).toBe('energético');
 });
 it('munição Serrilhada e Incendiária aplicam efeito e só descontam na confirmação',()=>{
  fixedDie(14); // d10=5, 1d4=3
  const s=sheet();s.proficiencies.push('Armas à Distância');
  const bow=armed('Arco longo'),serrated=ammo('Serrilhada',2);
  const attack=applySheetAction(s,[bow,serrated],combatStateSchema.parse({}),
   act('attack',{itemId:bow.id,ammunitionId:serrated.id,target:5}),false);
  expect(attack.items.find(i=>i.id===serrated.id)?.quantity).toBe(2);
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack'),false);
  expect(confirm.items.find(i=>i.id===serrated.id)?.quantity).toBe(1);
  expect(confirm.details['damage']).toBe(5+5+2);
  expect(confirm.details['ammunition']).toMatchObject({name:'Serrilhada',special:true});
  const incendiary=ammo('Incendiária',1);
  const attack2=applySheetAction(s,[bow,incendiary],combatStateSchema.parse({}),
   act('attack',{itemId:bow.id,ammunitionId:incendiary.id,target:5}),false);
  const confirm2=applySheetAction(attack2.sheet,attack2.items,attack2.state,act('confirm-attack'),false);
  expect(confirm2.details['damage']).toBe(5+5+3);
 });
 it('Perfurante não acumula com Penetrante; Impacto e Silvante registram o efeito',()=>{
  fixedDie(14);
  const s=sheet();s.proficiencies.push('Armas Exóticas','Armas à Distância');
  const bow=armed('Arco composto'),piercing=ammo('Perfurante',1);
  const attack=applySheetAction(s,[bow,piercing],combatStateSchema.parse({}),
   act('attack',{itemId:bow.id,ammunitionId:piercing.id,target:5}),false);
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack'),false);
  expect(confirm.details['ignoreRD']).toBe(2);
  const longbow=armed('Arco longo'),impact=ammo('Impacto',1);
  const attack2=applySheetAction(s,[longbow,impact],combatStateSchema.parse({}),
   act('attack',{itemId:longbow.id,ammunitionId:impact.id,target:5}),false);
  const confirm2=applySheetAction(attack2.sheet,attack2.items,attack2.state,act('confirm-attack'),false);
  expect(confirm2.details['damageType']).toBe('contundente');
  const whistling=ammo('Silvante',1);
  const attack3=applySheetAction(s,[longbow,whistling],combatStateSchema.parse({}),
   act('attack',{itemId:longbow.id,ammunitionId:whistling.id,target:5}),false);
  const confirm3=applySheetAction(attack3.sheet,attack3.items,attack3.state,act('confirm-attack'),false);
  expect((confirm3.details['ammunition'] as {effect:string}).effect).toContain('Sinal sonoro');
 });
 it('munição Condutora cobra 1 PK só no acerto e exige PK no disparo',()=>{
  fixedDie(14); // 1d6=3
  const s=sheet();s.proficiencies.push('Armas à Distância');
  const bow=armed('Arco longo'),conductive=ammo('Condutora',1);
  const attack=applySheetAction(s,[bow,conductive],combatStateSchema.parse({}),
   act('attack',{itemId:bow.id,ammunitionId:conductive.id,target:5}),false);
  expect(attack.sheet.resources?.pk).toBe(15);
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack'),false);
  expect(confirm.sheet.resources?.pk).toBe(14);expect(confirm.details['damage']).toBe(5+5+3);
  const poor=sheet();poor.proficiencies.push('Armas à Distância');poor.resources={pv:30,pe:12,pk:0};
  const conductive2=ammo('Condutora',1);
  expect(()=>applySheetAction(poor,[bow,conductive2],combatStateSchema.parse({}),
   act('attack',{itemId:bow.id,ammunitionId:conductive2.id,target:5}),false)).toThrow('PK insuficiente');
 });
 it('recarga especial em repetidora grava loadedAmmunition e o desconto é do carregador',()=>{
  fixedDie(14); // d8=7
  const s=sheet();s.proficiencies.push('Armas Exóticas');
  const crossbow=armed('Besta repetidora'),serrated=ammo('Serrilhada',6),bolts=ammo('Virotes de repetição',10);
  const reload=applySheetAction(s,[crossbow,serrated,bolts],combatStateSchema.parse({}),
   act('reload',{itemId:crossbow.id,ammunitionId:serrated.id}),false);
  const loaded=reload.items.find(i=>i.id===crossbow.id);
  expect(loaded?.loaded).toBe(4);expect(loaded?.profile.loadedAmmunition).toBe('Serrilhada');
  expect(reload.items.find(i=>i.id===serrated.id)?.quantity).toBe(2);
  expect(()=>applySheetAction(reload.sheet,reload.items,reload.state,
   act('reload',{itemId:crossbow.id,ammunitionId:bolts.id}),false)).toThrow('esvazie');
  const attack=applySheetAction(reload.sheet,reload.items,reload.state,
   act('attack',{itemId:crossbow.id,target:5}),false);
  expect(attack.state.pending?.ammunitionName).toBe('Serrilhada');
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack'),false);
  expect(confirm.items.find(i=>i.id===crossbow.id)?.loaded).toBe(3);
  expect(confirm.items.find(i=>i.id===serrated.id)?.quantity).toBe(2);
  expect(confirm.details['damage']).toBe(7+5+2);
 });
 it('Brutal soma +3 apenas quando um dado-base atinge o máximo',()=>{
  const s=sheet();s.proficiencies.push('Armas Leves');
  const glove=armed('Manopla');
  fixedDie(5); // d20=6 acerta CA 5; d6=6 máximo
  const attack=applySheetAction(s,[glove],combatStateSchema.parse({}),
   act('attack',{itemId:glove.id,target:5}),false);
  const confirm=applySheetAction(attack.sheet,attack.items,attack.state,act('confirm-attack'),false);
  expect(confirm.details['brutal']).toBe(3);expect(confirm.details['damage']).toBe(6+4+3);
  vi.restoreAllMocks();fixedDie(3); // d20=4 acerta; d6=4
  const attack2=applySheetAction(s,[glove],combatStateSchema.parse({}),
   act('attack',{itemId:glove.id,target:5}),false);
  const confirm2=applySheetAction(attack2.sheet,attack2.items,attack2.state,act('confirm-attack'),false);
  expect(confirm2.details['brutal']).toBe(0);expect(confirm2.details['damage']).toBe(4+4);
 });
 it('bônus equivalentes de acessórios não somam; stats e origens distintas somam',()=>{
  const s=sheet();
  const amulet1=item('Amuleto da Vitalidade','Mágica');amulet1.slot='Pescoço';amulet1.bound=true;
  const amulet2=item('Amuleto da Vitalidade','Mágica');amulet2.slot='Costas';amulet2.bound=true;
  const ring=item('Proteção','Mágica');ring.slot='Anel esquerdo';ring.bound=true;
  const effects=equipmentBonuses(s,[amulet1,amulet2,ring],combatStateSchema.parse({}));
  expect(sumBonuses(effects,'pv')).toBe(10);expect(sumBonuses(effects,'ca')).toBe(1);
  const armor=item('Cota de Malha (M)');armor.slot='Armadura';
  const mantle=item('Manto do Refúgio','Mágica');mantle.slot='Costas';mantle.bound=true;
  const rdEffects=equipmentBonuses(s,[armor,mantle],combatStateSchema.parse({}));
  expect(sumBonuses(rdEffects,'rdPhysical')).toBe(4);
  expect(rdEffects.filter(b=>b.stat==='rdPhysical').map(b=>b.source))
   .toEqual(expect.arrayContaining(['Cota de Malha (M)','Manto do Refúgio']));
 });
 it('contrato: munições especiais, status de propriedades e compatibilidade',()=>{
  expect(specialAmmunition).toHaveLength(8);
  expect(propertyStatus('Glacial')).toBe('automatizada');
  expect(propertyStatus('Amortecedora')).toBe('automatizada');
  expect(propertyStatus('Ceifadora')).toBe('automatizada');expect(propertyStatus('Guarda Aprimorada')).toBe('manual');
  expect(manualProperties).toContain('Revestida');
  const bow=item('Arco longo');
  expect(ammunitionCompatible(bow.profile,'Flechas')).toBe(true);
  expect(ammunitionCompatible(bow.profile,'Serrilhada')).toBe(true);
  expect(ammunitionCompatible(bow.profile,'Virotes')).toBe(false);
  expect(ammunitionCompatible(item('Espada Longa').profile,'Serrilhada')).toBe(false);
 });
});

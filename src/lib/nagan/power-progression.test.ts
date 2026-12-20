import { describe,it,expect } from 'vitest';
import { emptySheet } from './rules';
import { emptyProgression } from './progression-model';
import { planInvestment,investmentSchema } from './progression';
import { referenceParams } from './power-model';

function sheet(intBonus=0){
 const s=emptySheet();s.race='1';s.heritage='0';
 s.points={FOR:4,AGI:1,VIG:2,INT:4,ESP:1,COR:1};
 s.progression=emptyProgression();
 if(intBonus)s.progression.attributes['INT']=intBonus;
 s.power={name:'Julgamento',concept:'Tribunal de Karma',origin:'',appearance:'',purpose:'Julgar',limits:'',identity:''};
 return s;
}
const input=(kind:string,name:string,target=1,extra:Record<string,unknown>={})=>investmentSchema.parse({kind,name,target,...extra});

describe('Criação de poder — progressão/aprovação (Frente A)',()=>{
 it('guiado grava params na Única e mantém aprovação/PT',()=>{
  const params=referenceParams(1,'Ofensiva');
  const p=planInvestment(sheet(),input('unique','Golpe do Juiz',1,{description:'Dano concentrado.',params}));
  expect(p.approval).toBe(true);expect(p.pt).toBe(2);
  expect(p.state.abilities[0]?.params).toEqual(params);
  expect(p.state.abilities[0]?.params?.category).toBe('Ofensiva');
 });
 it('livre sem params continua texto livre/legado',()=>{
  const p=planInvestment(sheet(),input('unique','Luz',1,{description:'Protege um aliado.'}));
  expect(p.approval).toBe(true);expect(p.pt).toBe(2);
  expect(p.state.abilities[0]?.params).toBeUndefined();
 });
 it('Condicional guiada sem Lei Particular é barrada; com lei passa',()=>{
  const semLei=referenceParams(2,'Condicional');
  expect(()=>planInvestment(sheet(),input('unique','Cópia',2,{description:'Copia.',params:semLei}))).toThrow('Lei Particular');
  const comLei={...semLei,particularLaw:'Só após convencer o Juiz; sem repetir contra o alvo na cena.'};
  const p=planInvestment(sheet(),input('unique','Cópia',2,{description:'Copia.',params:comLei}));
  expect(p.state.abilities[0]?.params?.particularLaw).toContain('Juiz');
 });
 it('Invocação e Criação forçam manualUse',()=>{
  for(const category of ['Invocação','Criação'] as const){
   const params={...referenceParams(1,category),manualUse:false};
   const p=planInvestment(sheet(),input('unique',`Poder ${category}`,1,{description:'Manual.',params}));
   expect(p.state.abilities[0]?.params?.manualUse).toBe(true);
  }
 });
 it('edição só de texto no mesmo nível: PT 0, sem aprovação, params e custo preservados',()=>{
  const s=sheet();const params=referenceParams(2,'Curativa');
  s.progression!.abilities=[{id:'cura',kind:'unique',name:'Cura do Juiz',level:2,description:'Antiga.',cost:5,params}];
  const semParams=planInvestment(s,input('unique','Cura do Juiz',2,{description:'Nova descrição.'}));
  expect(semParams.pt).toBe(0);expect(semParams.approval).toBe(false);
  expect(semParams.state.abilities[0]).toMatchObject({level:2,description:'Nova descrição.',cost:5});
  expect(semParams.state.abilities[0]?.params).toEqual(params);
  const mesmosParams=planInvestment(s,input('unique','Cura do Juiz',2,{description:'Outra.',params}));
  expect(mesmosParams.pt).toBe(0);expect(mesmosParams.approval).toBe(false);
 });
 it('legado preencher params depois: PT 0, com aprovação, custo preservado',()=>{
  const s=sheet();
  s.progression!.abilities=[{id:'legado',kind:'unique',name:'Luz Antiga',level:2,description:'Texto livre aprovado.',cost:5}];
  const p=planInvestment(s,input('unique','Luz Antiga',2,{description:'Texto livre aprovado.',params:referenceParams(2,'Defensiva')}));
  expect(p.pt).toBe(0);expect(p.approval).toBe(true);
  expect(p.state.abilities[0]).toMatchObject({level:2,cost:5});
  expect(p.state.abilities[0]?.params?.category).toBe('Defensiva');
 });
 it('edição de params existentes no mesmo nível volta ao mestre com PT 0',()=>{
  const s=sheet();const params=referenceParams(1,'Ofensiva');
  s.progression!.abilities=[{id:'golpe',kind:'unique',name:'Golpe',level:1,description:'Dano.',cost:2,params}];
  const p=planInvestment(s,input('unique','Golpe',1,{description:'Dano.',params:{...params,diceCount:params.diceCount+2}}));
  expect(p.pt).toBe(0);expect(p.approval).toBe(true);
  expect(p.state.abilities[0]?.cost).toBe(2);
 });
 it('Pico (nível 5) guiado segue o mesmo fluxo com params',()=>{
  const params=referenceParams(5,'Ofensiva');
  const p=planInvestment(sheet(5),input('unique','Imugi',5,{description:'Dragão colossal.',params}));
  expect(p.approval).toBe(true);expect(p.pt).toBe(25);
  expect(p.state.abilities[0]).toMatchObject({level:5,cost:25});
  expect(p.state.abilities[0]?.params).toEqual(params);
 });
 it('Física personalizada pode gravar params; oficial ignora params',()=>{
  const custom=planInvestment(sheet(),input('physical','Postura do Juiz',1,{description:'Guarda.',complexity:'Simples',cost:2,params:referenceParams(1,'Defensiva')}));
  expect(custom.approval).toBe(true);
  expect(custom.state.abilities[0]?.params?.category).toBe('Defensiva');
  const official=planInvestment(sheet(),input('physical','Golpe Preciso',1,{params:referenceParams(1,'Ofensiva')}));
  expect(official.approval).toBe(false);
  expect(official.state.abilities[0]?.params).toBeUndefined();
 });
 it('Técnica oficial de Karma ignora params enviados',()=>{
  const p=planInvestment(sheet(),input('karma','Cura de Karma',1,{params:referenceParams(1,'Curativa')}));
  expect(p.state.abilities[0]?.params).toBeUndefined();
 });
});

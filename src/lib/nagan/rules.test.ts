import { describe,it,expect } from 'vitest';
import { emptySheet,resourceTotals,normalizeResources,validateSheet,money,skillCount,permanent,sheetSchema,races,classes } from './rules';
function ready(){const s=emptySheet();s.identity.name='Teste';s.race='1';s.heritage='0';s.points={FOR:2,AGI:2,VIG:3,INT:2,ESP:2,COR:2};s.skills=['Atletismo','Acrobacia','Furtividade','Percepção','Vontade'];s.proficiencies=['Armas Leves','Armaduras Leves','Escudos'];return s;}
describe('Nagan creation rules — editorial 0.19',()=>{
 it('requires exactly 13 distributed points',()=>{const s=ready();expect(validateSheet(s)).toEqual([]);s.points.FOR=1;expect(validateSheet(s)).toContain('Distribua exatamente 13 pontos de atributo.');});
 it('rejects more than four distributed points per attribute',()=>{const s=ready();s.points.FOR=5;expect(sheetSchema.safeParse(s).success).toBe(false);});
 it('adds racial bonuses without spending creation points',()=>{const s=ready();expect(permanent(s,'AGI')).toBe(3);expect(permanent(s,'INT')).toBe(3);expect(validateSheet(s)).toEqual([]);});
 it('requires distinct human racial choices',()=>{const s=ready();s.race='0';s.racialChoices=['VIG','VIG'];expect(validateSheet(s)).toContain('Escolha dois atributos raciais distintos.');});
 it('calculates PV as 30 + 5 VIG',()=>{expect(resourceTotals(ready()).pv).toBe(45);});
 it('floors PE = 9 + 1.5 VIG',()=>{expect(resourceTotals(ready()).pe).toBe(13);});
 it('calculates PK as 5 ESP',()=>{expect(resourceTotals(ready()).pk).toBe(10);});
 it('automatically grants Angelical Second Core plus racial ESP',()=>{const s=ready();s.race='8';expect(resourceTotals(s).pk).toBe(25);});
 it('automatically grants Oni Corpo de Guerra',()=>{const s=ready();s.race='4';expect(resourceTotals(s).pv).toBe(50);});
 it('automatically grants Ogre Corpo Inquebrantável',()=>{const s=ready();s.race='5';expect(resourceTotals(s).pv).toBe(55);});
 it('only grants mutation PK for selected expanded core',()=>{const s=ready();s.race='9';s.heritage='1';s.mutation='Núcleo Expandido';expect(resourceTotals(s).pk).toBe(15);s.mutation='Núcleo Cristalizado';expect(resourceTotals(s).pk).toBe(10);});
 it('calculates CA = 10 + AGI',()=>{expect(resourceTotals(ready()).ca).toBe(13);});
 it('calculates movement = 5 + AGI/2',()=>{expect(resourceTotals(ready()).movement).toBe(6.5);});
 it('calculates load = 20 + 5 FOR',()=>{expect(resourceTotals(ready()).load).toBe(30);});
 it('requires five trained skills except six for humans',()=>{const s=ready();expect(skillCount(s)).toBe(5);s.race='0';expect(skillCount(s)).toBe(6);});
 it('requires three free proficiencies',()=>{const s=ready();s.proficiencies.pop();expect(validateSheet(s)).toContain('Escolha três proficiências distintas.');});
 it('retains 5 initial Sols and converts at most 10 of 30 unused Sols',()=>{const s=ready();expect(money(s).cash).toBe(15);s.inventory=[{id:'sword',quantity:3}];expect(money(s)).toEqual({spent:24,remaining:6,cash:11,spentNr:2400,remainingNr:600,cashNr:1100});});
 it('rejects equipment above 30 Sols',()=>{const s=ready();s.inventory=[{id:'sword',quantity:4}];expect(validateSheet(s)).toContain('O equipamento supera o orçamento de 30 Sóis.');});
 it('does not restore current resources when maximum increases',()=>{const s=ready();s.resources={pv:10,pe:4,pk:3};s.points.VIG=4;expect(normalizeResources(s,false).resources).toEqual({pv:10,pe:4,pk:3});});
 it('Ego weapons have no conventional attributes or stamina',()=>{const s=emptySheet();s.race='13';expect(resourceTotals(s).pe).toBe(0);expect(resourceTotals(s).pk).toBe(5);expect(permanent(s,'VIG')).toBe(0);});
 it('Ego Katana begins with profile integrity plus stage I bonuses',()=>{const s=emptySheet();s.race='13';s.ego.profile='Katana';expect(resourceTotals(s).pv).toBe(40);expect(resourceTotals(s).dur).toBe(55);expect(resourceTotals(s).rde).toBe(3);});
 it('restricts Ego class to Ego race',()=>{const s=ready();s.intendedClass='Arma de Ego';expect(validateSheet(s)).toContain('A classe Arma de Ego é exclusiva dessa raça.');});
 it('imports all 14 races and 9 classes with source text',()=>{expect(races.length).toBe(14);expect(classes.length).toBe(9);expect(races.find(r=>r.name==='Angelicais')?.traits).toContain('SEGUNDO NÚCLEO');});
});

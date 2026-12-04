import { describe, expect, it } from 'vitest';
import { prepareRankingNPCs, rankingNPCSettingsSchema } from './ranking-npcs';

const settings = rankingNPCSettingsSchema.parse({eventId:'12345678-1234-4234-8234-123456789abc',count:100,min:10,max:500,distribution:'Uniforme',continents:['Gedon'],races:['Humano'],classes:['Guerreiro'],narrative:true});
const catalogs = {races:['Humano'],classes:['Guerreiro']};
const npc = {name:'Aria',title:'Sentinela',race:'Humano',class_name:'Guerreiro',continent:'Gedon',description:'Protege os viajantes de Gedon.'};
describe('NPC generation and public ranking publication', () => {
  it('accepts 100 NPCs in one generation and rejects values above the bound', () => {
    expect(rankingNPCSettingsSchema.safeParse(settings).success).toBe(true);
    for (const count of [0,101,1.5]) expect(rankingNPCSettingsSchema.safeParse({...settings,count}).success).toBe(false);
    expect(prepareRankingNPCs({npcs:Array.from({length:100},(_,i)=>({...npc,name:`Sentinela ${i}`}))},settings,catalogs,()=>0.5)).toHaveLength(100);
  });
  it('prepares every generated NPC for immediate official public ranking', () => {
    expect(prepareRankingNPCs({npcs:[npc]}, {...settings,count:1}, catalogs,()=>0)[0]).toMatchObject({name:'Aria',recognized:true,listed:true,unranker:false,status:'active',pr:10});
  });
  it('preserves the selected PR range and distribution', () => {
    const output={npcs:[npc]};
    expect(prepareRankingNPCs(output,{...settings,count:1},catalogs,()=>0.999999)[0]?.pr).toBe(500);
    expect(prepareRankingNPCs(output,{...settings,count:1,distribution:'Concentrada na base'},catalogs,()=>0.5)[0]?.pr).toBe(132);
    expect(prepareRankingNPCs(output,{...settings,count:1,distribution:'Concentrada no topo'},catalogs,()=>0.5)[0]?.pr).toBe(378);
  });
  it('rejects invalid or incomplete generations before any publication', () => {
    expect(()=>prepareRankingNPCs({npcs:[npc]},settings,catalogs,()=>0)).toThrow('Quantidade incorreta');
    expect(()=>prepareRankingNPCs({npcs:[{...npc,race:'Inventada'}]},{...settings,count:1},catalogs,()=>0)).toThrow('Catálogo inválido');
    expect(()=>prepareRankingNPCs({npcs:[npc,{...npc,name:'ARIA'}]},{...settings,count:2},catalogs,()=>0)).toThrow('nomes repetidos');
  });
  it('honors the narrative selection without changing ranking eligibility', () => {
    expect(prepareRankingNPCs({npcs:[npc]},{...settings,count:1,narrative:false},catalogs,()=>0)[0]).toMatchObject({description:'',listed:true,recognized:true});
  });
});
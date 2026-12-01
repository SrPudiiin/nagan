import { describe,it,expect } from 'vitest';
import { rankingTitle,projectedRanking,evaluationSchema,rankingChangeSchema } from './ranking';
import { rankCharacters } from './player-rules';
const rows=[{id:'a',pr:100,position:1,registration:1,listed:true,recognized:true,unranker:false},{id:'b',pr:90,position:2,registration:2,listed:true,recognized:true,unranker:false}];
describe('Ranking Mundial — PR',()=>{
 it('projects all evaluated changes simultaneously',()=>expect(projectedRanking(rows,[{id:'a',delta:-20},{id:'b',delta:30}]).map(r=>[r.id,r.pr,r.position])).toEqual([['a',80,2],['b',120,1]]));
 it('clamps accumulated PR to zero',()=>expect(projectedRanking(rows,[{id:'b',delta:-100}])[1]?.pr).toBe(0));
 it('preserves former positions on new ties',()=>expect(projectedRanking(rows,[{id:'b',delta:10}])[1]?.position).toBe(2));
 it('uses registration order for new tied participants',()=>expect(rankCharacters([{id:'b',pr:5,position:null,registration:2},{id:'a',pr:5,position:null,registration:1}])[0]?.id).toBe('a'));
 it('requires recognized Player before official ranking',()=>expect(projectedRanking([{...rows[0],id:'x',pr:100,position:null,registration:1,listed:true,recognized:false,unranker:false}],[])[0]?.position).toBe(null));
 it('assigns Rank 1 only to first position',()=>expect(rankingTitle(true,false,1)).toBe('Rank 1'));
 it('assigns High Ranker up to position 10',()=>expect(rankingTitle(true,false,10)).toBe('High Ranker'));
 it('assigns Ranker from 11 through 100',()=>{expect(rankingTitle(true,false,11)).toBe('Ranker');expect(rankingTitle(true,false,100)).toBe('Ranker');});
 it('does not assign Unranker merely for falling outside ranking',()=>expect(rankingTitle(true,false,101)).toBe('Player'));
 it('uses admin Unranker flag',()=>expect(rankingTitle(true,true,null)).toBe('Unranker'));
 it('rejects AI scores beyond -100/+100',()=>{for(const delta of [-101,101,1.5])expect(evaluationSchema.safeParse({evaluations:[{id:'12345678-1234-4234-8234-123456789abc',delta,reason:'Contribuição',contribution:'Ajudou'}]}).success).toBe(false);});
 it('accepts exceptional +/-100 AI values as integers',()=>{for(const delta of [-100,100])expect(evaluationSchema.safeParse({evaluations:[{id:'12345678-1234-4234-8234-123456789abc',delta,reason:'Contribuição',contribution:'Ajudou'}]}).success).toBe(true);});
 it('discards direct numeric position input',()=>expect(rankingChangeSchema.parse({name:'Teste',pr:5,position:1})).not.toHaveProperty('position'));
});

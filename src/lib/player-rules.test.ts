import { describe, it, expect } from 'vitest';
import { recordSchema, rankCharacters, resourcePercent } from './player-rules';
describe('Player rules', () => {
  it('ranks exclusively by PR regardless of Karma',()=>{expect(rankCharacters([{id:'a',pr:10,karma:999,position:1,registration:1},{id:'b',pr:50,karma:0,position:2,registration:2}]).map(r=>r.id)).toEqual(['b','a']);});
  it('preserves previous positions for tied PR',()=>{expect(rankCharacters([{id:'a',pr:50,position:2,registration:1},{id:'b',pr:50,position:1,registration:2}])[0]?.id).toBe('b');});
  it('displays proportional HP', () => { expect(resourcePercent(25,100)).toBe(25); });
  it('displays proportional MANA', () => { expect(resourcePercent(30,60)).toBe(50); });
  it('rejects HP above maximum', () => { expect(recordSchema.safeParse({kind:'character',name:'Test',hp_current:101,hp_max:100}).success).toBe(false); });
  it('rejects MANA above maximum', () => { expect(recordSchema.safeParse({kind:'character',name:'Test',mana_current:101,mana_max:100}).success).toBe(false); });
  it('requires a floor number for Tower', () => { expect(recordSchema.safeParse({kind:'floor',name:'Test'}).success).toBe(false); });
});
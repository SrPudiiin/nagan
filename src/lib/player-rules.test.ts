import { describe, it, expect } from 'vitest';
import { recordSchema, rankCharacters, resourcePercent } from './player-rules';
describe('Player rules', () => {
  it('ranks by descending KARMA', () => { expect(rankCharacters([{id:'a',karma:10,manual_rank:null},{id:'b',karma:50,manual_rank:null}]).map(r=>r.id)).toEqual(['b','a']); });
  it('honors a manual ranking position', () => { expect(rankCharacters([{id:'a',karma:10,manual_rank:1},{id:'b',karma:50,manual_rank:null}])[0]?.id).toBe('a'); });
  it('displays proportional HP', () => { expect(resourcePercent(25,100)).toBe(25); });
  it('displays proportional MANA', () => { expect(resourcePercent(30,60)).toBe(50); });
  it('rejects HP above maximum', () => { expect(recordSchema.safeParse({kind:'character',name:'Test',hp_current:101,hp_max:100}).success).toBe(false); });
  it('rejects MANA above maximum', () => { expect(recordSchema.safeParse({kind:'character',name:'Test',mana_current:101,mana_max:100}).success).toBe(false); });
  it('requires a floor number for Tower', () => { expect(recordSchema.safeParse({kind:'floor',name:'Test'}).success).toBe(false); });
});
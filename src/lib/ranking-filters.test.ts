import { describe, expect, it } from 'vitest';
import { filterRanking, type RankingFilters } from './ranking-filters';

const filters: RankingFilters = { search: '', continent: '', race: '', className: '', tier: '', grade: '', party: '' };
const rows = [
  { id: 'a', name: 'Aria', position: 8, continent: 'Gedon', race: 'Humano', class_name: 'Guerreiro', classGrade: 2, partyIds: ['party-a', 'party-b'] },
  { id: 'b', name: 'Bia', position: 2, continent: 'Kairos', race: 'Humano', class_name: 'Mago', classGrade: 0, partyIds: ['party-a'] },
  { id: 'c', name: 'Ciro', position: 11, continent: 'Gedon', race: 'Elfo', class_name: 'Guerreiro', classGrade: null, partyIds: [] },
  { id: 'd', name: 'Dora', position: null, continent: 'Gedon', race: 'Humano', class_name: 'Guerreiro', classGrade: 2, partyIds: ['party-a'] },
];
describe('Ranking comparison filters', () => {
  it('filters by class without recalculating global positions', () => {
    expect(filterRanking(rows, { ...filters, className: 'Guerreiro' }).map(r => [r.id, r.position])).toEqual([['a', 8], ['c', 11]]);
  });
  it('filters by the stored class grade', () => {
    expect(filterRanking(rows, { ...filters, grade: '2' }).map(r => r.id)).toEqual(['a']);
    expect(filterRanking(rows, { ...filters, grade: '0' }).map(r => r.id)).toEqual(['b']);
    expect(filterRanking(rows, { ...filters, grade: 'unknown' }).map(r => r.id)).toEqual(['c']);
  });
  it('filters by Party references including multiple memberships', () => {
    expect(filterRanking(rows, { ...filters, party: 'party-a' }).map(r => r.id)).toEqual(['b', 'a']);
    expect(filterRanking(rows, { ...filters, party: 'party-b' }).map(r => r.id)).toEqual(['a']);
    expect(filterRanking(rows, { ...filters, party: 'none' }).map(r => r.id)).toEqual(['c']);
  });
  it('combines the requested filters with existing filters', () => {
    expect(filterRanking(rows, { ...filters, className: 'Guerreiro', grade: '2', party: 'party-a', continent: 'Gedon', race: 'Humano', tier: 'High Ranker', search: 'ARIA' }).map(r => r.id)).toEqual(['a']);
    expect(filterRanking(rows, { ...filters, className: 'Mago', grade: '2', party: 'party-a' })).toEqual([]);
  });
});
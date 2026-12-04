export type RankingFilterRow = {
  name: string;
  position: number | null;
  continent: string;
  race: string;
  class_name: string;
  classGrade: number | null;
  partyIds: string[];
};

export type RankingFilters = {
  search: string;
  continent: string;
  race: string;
  className: string;
  tier: string;
  grade: string;
  party: string;
};

export function filterRanking<T extends RankingFilterRow>(rows: T[], filters: RankingFilters): T[] {
  return rows.filter(row =>
    row.position !== null &&
    row.name.toLocaleLowerCase().includes(filters.search.trim().toLocaleLowerCase()) &&
    (!filters.continent || row.continent === filters.continent) &&
    (!filters.race || row.race === filters.race) &&
    (!filters.className || row.class_name === filters.className) &&
    (!filters.tier || row.position <= (filters.tier === 'High Ranker' ? 10 : 100)) &&
    (!filters.grade || (filters.grade === 'unknown' ? row.classGrade === null : row.classGrade === Number(filters.grade))) &&
    (!filters.party || (filters.party === 'none' ? row.partyIds.length === 0 : row.partyIds.includes(filters.party)))
  ).sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
}
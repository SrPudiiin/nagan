import { queryOptions } from '@tanstack/react-query';
import { getRanking } from './ranking.functions';
export const rankingOptions=queryOptions({queryKey:['ranking'],queryFn:()=>getRanking(),staleTime:0});
export type RankingWorld=Awaited<ReturnType<typeof getRanking>>;

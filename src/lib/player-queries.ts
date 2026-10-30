import { queryOptions } from '@tanstack/react-query';
import { getPlayerWorld } from './player.functions';
export const playerWorldOptions = queryOptions({queryKey:['player-world'],queryFn:() => getPlayerWorld(),staleTime:0});
export type PlayerWorld = Awaited<ReturnType<typeof getPlayerWorld>>;
export type PlayerRecord = PlayerWorld['records'][number];
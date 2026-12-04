import { z } from 'zod';
import { rankingChangeSchema } from './ranking';

export const MAX_RANKING_NPCS = 100;
export const rankingNPCSettingsSchema = z.object({
  eventId: z.string().uuid(),
  count: z.number().int().min(1).max(MAX_RANKING_NPCS),
  min: z.number().int().min(0).max(1000000),
  max: z.number().int().min(0).max(1000000),
  distribution: z.enum(['Uniforme', 'Concentrada na base', 'Concentrada no topo']),
  continents: z.array(z.string().max(120)).max(10),
  races: z.array(z.string().max(120)).max(14),
  classes: z.array(z.string().max(120)).max(9),
  narrative: z.boolean(),
}).refine(s => s.max >= s.min, 'Máximo menor que mínimo.');

export const rankingNPCOutputSchema = z.object({npcs: z.array(z.object({
  name: z.string().trim().min(1).max(120), title: z.string().max(120),
  race: z.string(), class_name: z.string(), continent: z.string(),
  description: z.string().max(2000),
})).min(1).max(MAX_RANKING_NPCS)});

export function prepareRankingNPCs(output: unknown, settings: z.infer<typeof rankingNPCSettingsSchema>, catalogs: {races: string[]; classes: string[]}, random: () => number) {
  const {npcs} = rankingNPCOutputSchema.parse(output);
  if (npcs.length !== settings.count) throw new Error('Quantidade incorreta.');
  if (new Set(npcs.map(n => n.name.toLocaleLowerCase())).size !== npcs.length) throw new Error('A lista contém nomes repetidos.');
  const continents = settings.continents.length ? settings.continents : ['Gedon', 'Kairos', 'Istori', 'Império de Lurin'];
  return npcs.map(n => {
    if (!continents.includes(n.continent) || !(settings.races.length ? settings.races : catalogs.races).includes(n.race) || !(settings.classes.length ? settings.classes : catalogs.classes).includes(n.class_name)) throw new Error('Catálogo inválido.');
    let x = random();
    if (settings.distribution === 'Concentrada na base') x *= x;
    if (settings.distribution === 'Concentrada no topo') x = 1 - x * x;
    return rankingChangeSchema.parse({...n, description: settings.narrative ? n.description : '', pr: Math.min(settings.max, settings.min + Math.floor(x * (settings.max - settings.min + 1))), recognized: true, listed: true, unranker: false, status: 'active'});
  });
}
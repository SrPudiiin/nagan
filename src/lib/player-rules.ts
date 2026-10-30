import { z } from 'zod';

export const recordSchema = z.object({
  id: z.string().uuid().optional(),
  kind: z.enum(['character', 'creature', 'mission', 'floor', 'party']),
  name: z.string().trim().min(1).max(120), description: z.string().max(10000).default(''),
  visibility: z.enum(['public', 'hidden']).default('hidden'),
  owner_id: z.string().uuid().nullable().default(null),
  hp_current: z.number().int().min(0).default(0), hp_max: z.number().int().min(0).default(0),
  mana_current: z.number().int().min(0).default(0), mana_max: z.number().int().min(0).default(0),
  karma: z.number().int().default(0), category: z.string().max(120).default(''), rewards: z.string().max(2000).default(''),
  status: z.enum(['available','active','completed','failed']).default('available'),
  floor_number: z.number().int().positive().nullable().default(null), additional_info: z.string().max(10000).default(''),
  manual_rank: z.number().int().positive().nullable().default(null),
}).refine(v => v.hp_current <= v.hp_max, {message: 'HP atual não pode superar o máximo.'})
  .refine(v => v.mana_current <= v.mana_max, {message: 'MANA atual não pode superar o máximo.'})
  .refine(v => v.kind !== 'floor' || v.floor_number !== null, {message: 'Informe o número do andar.'});

export const ADMIN_SESSION_MS = 30 * 60 * 1000;
export function resourcePercent(current: number, max: number) { return max <= 0 ? 0 : Math.min(100, Math.max(0, current / max * 100)); }
export function rankCharacters<T extends {id: string; karma: number; manual_rank: number | null}>(rows: T[]) {
  const remaining = [...rows].sort((a,b) => b.karma-a.karma || a.id.localeCompare(b.id));
  const positioned = remaining.filter(r => r.manual_rank !== null).sort((a,b) => (a.manual_rank ?? 0)-(b.manual_rank ?? 0) || b.karma-a.karma);
  const ordered = remaining.filter(r => r.manual_rank === null);
  for (const row of positioned) ordered.splice(Math.min((row.manual_rank ?? 1)-1, ordered.length), 0, row);
  return ordered;
}
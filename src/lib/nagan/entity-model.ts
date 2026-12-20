import { z } from "zod";
import { profileSchema, qualities } from "./combat-model";

// Fase 5 (Frente C): entidades especiais Aura (9.10) e Ego (9.11), item
// personalizado do Mestre e transferência entre personagens. Aura/Ego são
// seres conscientes cadastrados pelo mestre — nunca itens de catálogo/loja.
export const entityKinds = ["aura", "ego"] as const;
export type EntityKind = (typeof entityKinds)[number];
export const egoStages = ["I", "II", "III"] as const;
export type EgoStage = (typeof egoStages)[number];
export const egoStageLabels: Record<EgoStage, string> = {
  I: "I — Enfraquecido",
  II: "II — Pré-Liberação",
  III: "III — Desperto",
};
// Categorias organizacionais da Propriedade de Aura (9.10).
export const auraPropertyCategories = [
  "agressiva",
  "defensiva",
  "controle",
  "suporte",
  "utilitária",
  "especial",
] as const;

const text = (max: number) => z.string().max(max).default("");
export const auraPropertySchema = z.object({
  name: text(160),
  category: z.enum(auraPropertyCategories).default("especial"),
  concept: text(2000),
  effect: text(4000),
  cost: text(500),
  range: text(200),
  duration: text(200),
  test: text(500),
  frequency: text(200),
  limitations: text(2000),
});
export type AuraProperty = z.infer<typeof auraPropertySchema>;

// Recursos/intervenções do Ego (9.11 manda registrar; sem regra numérica
// própria no capítulo de equipamentos — campos manuais do mestre).
export const entityResourcesSchema = z.object({
  pk: text(200),
  classResources: text(1000),
  intervention: text(2000),
});
export type EntityResources = z.infer<typeof entityResourcesSchema>;

export const specialEntitySchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(entityKinds),
  name: z.string().min(1).max(160),
  identity: text(4000),
  personality: text(4000),
  memories: text(8000),
  goals: text(4000),
  weaponForm: text(300),
  humanForm: text(300),
  heritage: text(1000),
  intrinsicPower: text(4000),
  className: text(200),
  stage: z.enum(egoStages).nullable().default(null),
  currentForm: z.enum(["arma", "humana"]).default("arma"),
  auraProperty: auraPropertySchema.nullable().default(null),
  baseModelId: text(300),
  material: z.string().max(120).default(""),
  compositionEffects: z.number().int().nonnegative().default(0),
  baseProfile: profileSchema,
  profile: profileSchema,
  pv: z.number().int().nonnegative(),
  dur: z.number().int().nonnegative(),
  bearerSheetId: z.string().uuid().nullable().default(null),
  itemInstanceId: z.string().uuid().nullable().default(null),
  resources: entityResourcesSchema.default({}),
  notes: text(4000),
  version: z.number().int().nonnegative().default(0),
});
export type SpecialEntity = z.infer<typeof specialEntitySchema>;

// Cadastro pelo mestre. Aura: modelo do catálogo 9.10 OU perfil próprio
// (damage/pv/dur/rde/properties). Ego: modelo Ferro da forma original.
export const createEntityInputSchema = z.object({
  kind: z.enum(entityKinds),
  name: z.string().trim().min(1).max(160),
  identity: text(4000),
  personality: text(4000),
  memories: text(8000),
  goals: text(4000),
  weaponForm: text(300),
  humanForm: text(300),
  heritage: text(1000),
  intrinsicPower: text(4000),
  className: text(200),
  stage: z.enum(egoStages).default("I"),
  auraProperty: auraPropertySchema.nullable().default(null),
  baseModelId: text(300),
  material: z.string().max(120).default(""),
  customDamage: text(40),
  customDamageType: text(20),
  customCritical: z.number().int().min(2).max(20).default(20),
  customMultiplier: z.number().int().min(1).max(5).default(2),
  customRange: z.number().nonnegative().max(1000).default(1.5),
  customPv: z.number().int().nonnegative().max(100000).default(0),
  customDur: z.number().int().nonnegative().max(100000).default(0),
  customRde: z.number().int().nonnegative().max(1000).default(0),
  customProperties: z.array(z.string().max(80)).max(10).default([]),
  bearerSheetId: z.string().uuid().nullable().default(null),
  resources: entityResourcesSchema.default({}),
  notes: text(4000),
});
export type CreateEntityInput = z.infer<typeof createEntityInputSchema>;

export const updateEntityInputSchema = z.object({
  entityId: z.string().uuid(),
  expectedVersion: z.number().int().nonnegative(),
  action: z.enum(["bind", "unbind", "stage", "form", "rest", "integrity"]),
  bearerSheetId: z.string().uuid().nullable().default(null),
  stage: z.enum(egoStages).default("I"),
  form: z.enum(["arma", "humana"]).default("arma"),
  restType: z.enum(["short", "long"]).default("short"),
  pv: z.number().int().nonnegative().nullable().default(null),
  dur: z.number().int().nonnegative().nullable().default(null),
  reason: text(2000),
});
export type UpdateEntityInput = z.infer<typeof updateEntityInputSchema>;

export const transferInputSchema = z.object({
  originSheetId: z.string().uuid(),
  originVersion: z.number().int().positive(),
  destSheetId: z.string().uuid(),
  itemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(100000),
  reason: text(2000),
});
export type TransferInput = z.infer<typeof transferInputSchema>;

// Item personalizado do Mestre: qualidade comum (Mundana/Ferro/Mágica);
// Aura/Ego só pelo cadastro de entidade. Entrega opcional na criação.
export const customItemInputSchema = z.object({
  existingModelId: text(300),
  name: z.string().trim().max(160).default(""),
  category: text(80),
  quality: z.enum(qualities).default("Ferro"),
  material: z.string().max(120).default(""),
  description: text(4000),
  damage: text(40),
  damageType: text(20),
  critical: z.number().int().min(2).max(20).default(20),
  multiplier: z.number().int().min(1).max(5).default(2),
  range: z.number().nonnegative().max(1000).default(0),
  pv: z.number().int().nonnegative().max(100000).default(0),
  dur: z.number().int().nonnegative().max(100000).default(0),
  rde: z.number().int().nonnegative().max(1000).default(0),
  ca: z.number().min(0).max(100).default(0),
  rdPhysical: z.number().min(0).max(100).default(0),
  rdEnergy: z.number().min(0).max(100).default(0),
  slot: text(40),
  proficiency: text(80),
  properties: z.array(z.string().max(80)).max(10).default([]),
  bonusStat: z.enum(["", "pv", "pe", "pk", "ca", "rdPhysical", "rdEnergy", "movement"]).default(""),
  bonusValue: z.number().int().min(-100).max(100).default(0),
  quantity: z.number().int().min(1).max(100).default(1),
  deliverSheetId: z.string().uuid().nullable().default(null),
  reason: text(2000),
});
export type CustomItemInput = z.infer<typeof customItemInputSchema>;

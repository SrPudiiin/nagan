import { z } from 'zod';

// Criação de poder híbrida (livro v0.19, cap. 7): parâmetros estruturados
// opcionais e aditivos no jsonb da habilidade. Habilidade sem `params` é
// legada/manual ("não parametrizada — uso manual"), sem perder PT/Pico.
// Referências do cap. 7 são guias editáveis, nunca trava: desvios são
// calculados e mostrados ao mestre na aprovação.

export const powerCategories = [
  'Ofensiva',
  'Defensiva',
  'Curativa',
  'Fortalecimento',
  'Mobilidade',
  'Manipulação e Controle',
  'Invocação',
  'Criação',
  'Utilitária',
  'Condicional',
  'Especial',
] as const;
export type PowerCategory = (typeof powerCategories)[number];

export const powerEffectKinds = [
  'dano',
  'cura',
  'barreira',
  'rd',
  'ca',
  'bonus',
  'condicao',
  'manual',
] as const;

const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const abilityParamsSchema = z.object({
  mode: z.enum(['guided', 'free']).default('guided'),
  category: z.enum(powerCategories).default('Especial'),
  type: z.enum(['ativa', 'passiva', 'sustentada']).default('ativa'),
  activationPe: int(0, 99).default(0),
  activationPk: int(0, 99).default(0),
  maintenancePe: int(0, 99).default(0),
  maintenancePk: int(0, 99).default(0),
  rangeM: z.number().min(0).max(10000).default(0),
  radiusM: z.number().min(0).max(1000).default(0),
  durationTurns: int(0, 999).default(0),
  durationText: z.string().max(200).default(''),
  frequency: z.string().max(200).default(''),
  preparationRounds: int(0, 99).default(0),
  reactionCost: z.boolean().default(false),
  effectKind: z.enum(powerEffectKinds).default('manual'),
  diceCount: int(0, 99).default(0),
  diceSides: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12), z.literal(20)]).default(8),
  attribute: z.enum(['', 'FOR', 'AGI', 'VIG', 'INT', 'ESP', 'COR', 'INT_HALF', 'INT_QUARTER']).default(''),
  flat: int(-999, 9999).default(0),
  stat: z.string().max(80).default(''),
  condition: z.string().max(200).default(''),
  resistanceAttribute: z.enum(['', 'FOR', 'AGI', 'VIG', 'INT', 'ESP', 'COR']).default(''),
  cd: int(0, 99).default(0),
  particularLaw: z.string().max(2000).default(''),
  limitations: z.string().max(2000).default(''),
  categoryBenefit: z.string().max(500).default(''),
  categoryDrawback: z.string().max(500).default(''),
  drawbackStat: z.string().max(80).default(''),
  drawbackValue: int(-99, 0).default(0),
  manualUse: z.boolean().default(false),
});
export type AbilityParams = z.infer<typeof abilityParamsSchema>;

// Grau de categoria (7.5-B): I = níveis I–II, II = III–IV, III = V.
export const categoryGrade = (level: number) => (level >= 5 ? 3 : level >= 3 ? 2 : 1);

// Referências 7.5-C/G/H por nível (índice 1..5). Manutenção I=3 > II=2 é
// divergência do próprio livro: mantida como impressa e sinalizada.
export const powerReference = {
  damageDice: [0, 2, 3, 4, 6, 8], // d8 concentrado
  areaDice: [0, 1, 2, 3, 4, 6], // d6 (I–III) / d8 (IV–V)
  healDice: [0, 2, 3, 4, 6, 8], // d8 + ⌊INT/2⌋
  regenDice: [0, 1, 2, 3, 4, 6], // d6 + ⌊INT/4⌋
  barrier: [0, 8, 15, 25, 40, 60], // + INT
  rd: [0, 2, 3, 5, 7, 10],
  ca: [0, 2, 3, 4, 5, 6],
  rangeM: [0, 8, 12, 16, 24, 40],
  radiusM: [0, 1, 2, 3, 5, 10],
  activationPe: [0, 2, 3, 4, 5, 6],
  activationPk: [0, 1, 4, 6, 9, 12],
  maintenancePk: [0, 3, 2, 3, 4, 5],
  physicalPe: [0, 5, 4, 5, 6, 8],
  durationTurns: [0, 1, 2, 3, 4, 5],
  flatDamage: [0, 1, 2, 3, 4, 5], // 7.5-D (linha I com célula deslocada)
} as const;

export const powerAmbiguities = [
  'PT da Técnica Comum nível II: 2 (tabela 7.6) × 3 (7.4/10.5/Registro Editorial) — o site mantém 3.',
  'Manutenção de referência nível I (3 PK/turno) maior que nível II (2) na tabela 7.5-G — mantida como impressa, pendente de confirmação.',
  'Tabelas 7.5-D/7.5-E têm células deslocadas na linha do nível I — valores de referência sinalizados, não inventados.',
  'Técnicas Comuns de Karma estão marcadas "em revisão" no Caderno de Regras — custos exibidos como em revisão.',
] as const;

// Conversão de dados (7.5-A): quantidade × 9 ÷ (faces+1), mínimo 1.
export function convertDiceCount(d8Count: number, toSides: number): number {
  if (toSides === 8) return d8Count;
  return Math.max(1, Math.round((d8Count * 9) / (toSides + 1)));
}

const categoryText: Record<PowerCategory, { benefit: string; drawback: string }> = {
  Ofensiva: { benefit: '+dados de dano (grau)', drawback: '+PE na ativação (grau)' },
  Defensiva: { benefit: '+barreira/RD/CA (grau)', drawback: '−acerto enquanto ativa (grau)' },
  Curativa: { benefit: '+dados de cura (grau)', drawback: '+PK na ativação (grau)' },
  Fortalecimento: { benefit: '+benefício numérico (grau)', drawback: '−outra capacidade (grau)' },
  Mobilidade: { benefit: '+m especiais (3×grau)', drawback: 'Consome 1 Reação' },
  'Manipulação e Controle': { benefit: '+CD/teste de controle (grau)', drawback: '−testes de resistência (grau)' },
  Invocação: { benefit: '+PV totais (5×grau)', drawback: '+PK de manutenção (grau)' },
  Criação: { benefit: '×quantidade ou dimensão', drawback: 'Dobro de PE e PK de ativação' },
  Utilitária: { benefit: '×alcance ou duração', drawback: 'Rodadas de preparação (grau)' },
  Condicional: { benefit: '+parâmetro (grau)', drawback: 'Lei Particular' },
  Especial: { benefit: 'Nenhum', drawback: 'Nenhum' },
};

// Parâmetros de referência pré-preenchidos ao escolher nível+categoria.
// Tudo editável depois; desvios são apenas exibidos ao mestre.
const refAt = (table: readonly number[], lv: number) => table[lv] ?? 0;

export function referenceParams(level: number, category: PowerCategory): AbilityParams {
  const lv = Math.min(5, Math.max(1, level));
  const grade = categoryGrade(lv);
  const p: AbilityParams = abilityParamsSchema.parse({
    mode: 'guided',
    category,
    type: 'ativa',
    activationPe: refAt(powerReference.activationPe, lv),
    activationPk: refAt(powerReference.activationPk, lv),
    maintenancePk: 0,
    rangeM: refAt(powerReference.rangeM, lv),
    radiusM: 0,
    durationTurns: refAt(powerReference.durationTurns, lv),
    effectKind: 'manual',
    categoryBenefit: categoryText[category].benefit,
    categoryDrawback: categoryText[category].drawback,
  });
  switch (category) {
    case 'Ofensiva':
      p.effectKind = 'dano';
      p.diceCount = refAt(powerReference.damageDice, lv) + grade;
      p.diceSides = 8;
      p.attribute = 'INT';
      p.activationPe += grade;
      p.durationTurns = 0;
      break;
    case 'Defensiva':
      p.effectKind = 'barreira';
      p.flat = refAt(powerReference.barrier, lv) + 5 * grade;
      p.attribute = 'INT';
      p.type = 'sustentada';
      p.maintenancePk = refAt(powerReference.maintenancePk, lv);
      p.drawbackStat = 'accuracy';
      p.drawbackValue = -grade;
      p.rangeM = 0;
      break;
    case 'Curativa':
      p.effectKind = 'cura';
      p.diceCount = refAt(powerReference.healDice, lv) + grade;
      p.diceSides = 8;
      p.attribute = 'INT_HALF';
      p.activationPk += grade;
      p.durationTurns = 0;
      break;
    case 'Fortalecimento':
      p.effectKind = 'bonus';
      p.stat = 'damage';
      p.flat = refAt(powerReference.flatDamage, lv) + grade;
      p.type = 'sustentada';
      p.maintenancePk = refAt(powerReference.maintenancePk, lv);
      break;
    case 'Mobilidade':
      p.effectKind = 'bonus';
      p.stat = 'movement';
      p.flat = 3 * grade;
      p.reactionCost = true;
      p.durationTurns = 1;
      break;
    case 'Manipulação e Controle':
      p.effectKind = 'condicao';
      p.flat = grade;
      p.type = 'sustentada';
      p.maintenancePk = refAt(powerReference.maintenancePk, lv);
      p.drawbackStat = 'resistance';
      p.drawbackValue = -grade;
      break;
    case 'Invocação':
      p.effectKind = 'manual';
      p.manualUse = true;
      p.type = 'sustentada';
      p.maintenancePk = refAt(powerReference.maintenancePk, lv) + grade;
      p.flat = refAt([0, 10, 15, 25, 40, 60], lv) + 5 * grade;
      p.limitations = 'Invocação: uso manual com o mestre nesta rodada (sem motor de entidades).';
      break;
    case 'Criação':
      p.effectKind = 'manual';
      p.manualUse = true;
      p.activationPe *= 2;
      p.activationPk *= 2;
      p.limitations = 'Criação: uso manual com o mestre nesta rodada (sem motor de entidades).';
      break;
    case 'Utilitária':
      p.effectKind = 'manual';
      p.rangeM = refAt(powerReference.rangeM, lv) * (grade + 1);
      p.preparationRounds = grade;
      break;
    case 'Condicional':
      p.effectKind = 'manual';
      p.flat = grade;
      break;
    case 'Especial':
      break;
  }
  return p;
}

// Desvios em relação à referência do nível/categoria (só exibição).
export function powerDeviations(level: number, params: AbilityParams): string[] {
  const ref = referenceParams(level, params.category);
  const out: string[] = [];
  const cmp = (label: string, value: number, reference: number, unit = '') => {
    if (value !== reference) out.push(`${label}: ${value}${unit} (referência ${reference}${unit})`);
  };
  cmp('PE de ativação', params.activationPe, ref.activationPe);
  cmp('PK de ativação', params.activationPk, ref.activationPk);
  cmp('Manutenção PK/turno', params.maintenancePk, ref.maintenancePk);
  if (params.effectKind === ref.effectKind) {
    cmp('Dados', params.diceCount, ref.diceCount);
    if (params.diceSides !== ref.diceSides) out.push(`Dado: d${params.diceSides} (referência d${ref.diceSides})`);
    cmp('Valor fixo', params.flat, ref.flat);
  }
  cmp('Alcance', params.rangeM, ref.rangeM, ' m');
  cmp('Duração', params.durationTurns, ref.durationTurns, ' turno(s)');
  if (params.category === 'Condicional' && !params.particularLaw.trim())
    out.push('Condicional sem Lei Particular registrada.');
  return out;
}

export const powerExamples = [
  {
    name: 'Julgamento Instantâneo',
    summary: 'Nível III • Condicional • Ativa — 4 PE + 6 PK, 16 m, 3 turnos. Adquire temporariamente Única de até III após vencer disputa; Lei Particular: convencer o Juiz, sem repetir contra o alvo na cena.',
  },
  {
    name: 'Manipulação de Objetos',
    summary: 'Nível II • Manipulação e Controle • Sustentada — 3 PE + 4 PK, manutenção 2 PK/turno, 12 m. Controla objetos marcados; +1 controle, −1 resistências enquanto ativa.',
  },
  {
    name: 'Wing Suit',
    summary: 'Nível III • Defensiva • Sustentada — 4 PE + 6 PK, manutenção 3 PK/turno. 5 RD física base +2 de categoria = 7; −2 nos ataques enquanto ativa.',
  },
  {
    name: 'Pico — Imugi, Dragão Colossal',
    summary: 'Nível V • Ofensiva • Ativa — 9 PE + 12 PK (ônus +3 PE incluído), 40 m, raio 10 m, 9d8 + INT em área (6d8 base +3d8).',
  },
] as const;

export function describeParams(params: AbilityParams): string {
  const parts: string[] = [`${params.category} • ${params.type}`];
  const costs: string[] = [];
  if (params.activationPe) costs.push(`${params.activationPe} PE`);
  if (params.activationPk) costs.push(`${params.activationPk} PK`);
  if (costs.length) parts.push(`Ativação ${costs.join(' + ')}`);
  if (params.maintenancePe || params.maintenancePk)
    parts.push(`Manutenção ${[params.maintenancePe && `${params.maintenancePe} PE`, params.maintenancePk && `${params.maintenancePk} PK`].filter(Boolean).join(' + ')}/turno`);
  if (params.diceCount) parts.push(`${params.diceCount}d${params.diceSides}${params.attribute ? ` + ${params.attribute}` : ''} (${params.effectKind})`);
  else if (params.flat) parts.push(`${params.effectKind} ${params.flat > 0 ? '+' : ''}${params.flat}${params.stat ? ` ${params.stat}` : ''}`);
  if (params.rangeM) parts.push(`Alcance ${params.rangeM} m`);
  if (params.radiusM) parts.push(`Raio ${params.radiusM} m`);
  if (params.durationTurns) parts.push(`${params.durationTurns} turno(s)`);
  if (params.durationText) parts.push(params.durationText);
  if (params.manualUse) parts.push('uso manual');
  return parts.join(' · ');
}

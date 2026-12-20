import { abilityParamsSchema, type AbilityParams } from './power-model';

// Uso estruturado das técnicas oficiais (Caderno de Técnicas do livro v0.19,
// descrições em techniques.json). Só entram números que a descrição declara:
// onde o efeito depende de alvo/teste/contexto sem motor próprio, o
// effectKind é 'manual'/'condicao' com os custos oficiais — cobra e registra,
// efeito resolvido com o mestre. Nada é inventado.
// Técnicas Comuns estão "em revisão" no caderno: inReview:true em todas.

export type TechniqueUse = AbilityParams & { inReview: boolean; note: string };

type PartialParams = Partial<AbilityParams>;

const mk = (inReview: boolean, note: string, p: PartialParams): TechniqueUse => ({
  ...abilityParamsSchema.parse({ mode: 'guided', ...p }),
  inReview,
  note,
});

// Atalho por nível I–III: arrays [I, II, III].
const lv = <T,>(values: [T, T, T], level: number): T =>
  values[Math.min(3, Math.max(1, level)) - 1] as T;

type KarmaBuilder = (level: number) => TechniqueUse;

const karmaTechniques: Record<string, KarmaBuilder> = {
  'Imbuição de Karma': (level) =>
    mk(true, 'Dano energético extra por acerto compatível enquanto sustentada; a parcela por acerto é rolada com o mestre (sem motor por golpe).', {
      category: 'Ofensiva', type: 'sustentada', effectKind: 'bonus', stat: 'damage',
      activationPe: 2, activationPk: lv([2, 3, 5], level), maintenancePk: lv([1, 2, 3], level),
      diceCount: lv([1, 2, 3], level), diceSides: 6, flat: 0,
    }),
  'Repulsão de Karma': (level) =>
    mk(true, 'Empurra todas as criaturas no raio (inclusive aliados); dano de colisão por distância percorrida e teste oposto INT × FOR resolvidos com o mestre. Golpe Repulsivo é variante manual.', {
      category: 'Ofensiva', type: 'ativa', effectKind: 'manual',
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level),
      radiusM: lv([3, 4, 5], level), flat: lv([5, 6, 7], level),
    }),
  'Projeção de Karma': (level) =>
    mk(true, 'Forma Concentrada (1 alvo; acerto 1d20 + INT contra a CA). Formas Linha (II: 4 PE + 5 PK, 1d8 + INT; III: 5 PE + 7 PK, 2d8 + INT) e Área (III: 5 PE + 8 PK, raio 2 m, 1d8 + INT) são variantes manuais com custos próprios.', {
      category: 'Ofensiva', type: 'ativa', effectKind: 'dano',
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level),
      rangeM: lv([8, 12, 16], level), diceCount: lv([1, 2, 3], level), diceSides: 8, attribute: 'INT',
    }),
  'Solidificação de Karma — Expansiva': (level) =>
    mk(true, 'Formas simultâneas conforme o nível; ataque com estrutura remota (II: 1d6 + ⌊INT/2⌋, III: 2d6 + ⌊INT/2⌋; 2 PE + 1 PK por ataque) e agarrões são manuais.', {
      category: 'Criação', type: 'sustentada', effectKind: 'manual',
      activationPe: lv([2, 2, 3], level), activationPk: lv([3, 5, 7], level), maintenancePk: lv([1, 2, 3], level),
      rangeM: lv([0, 3, 5], level), flat: lv([1, 2, 3], level),
    }),
  'Barreira de Karma': (level) =>
    mk(true, 'Reserva única de resistência (não soma CA, não recupera por manutenção); formato e excedente conforme o alcance real do ataque, com o mestre.', {
      category: 'Defensiva', type: 'sustentada', effectKind: 'barreira',
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level), maintenancePk: lv([1, 2, 3], level),
      rangeM: lv([0, 3, 5], level), flat: lv([5, 10, 15], level), attribute: 'INT',
    }),
  'Fortificação de Karma': (level) =>
    mk(true, 'RD física e energética separada por parcela; acúmulo com outras fontes de RD segue em revisão no livro.', {
      category: 'Defensiva', type: 'sustentada', effectKind: 'rd', stat: 'rdPhysical,rdEnergy',
      activationPe: lv([2, 2, 3], level), activationPk: lv([2, 4, 6], level), maintenancePk: lv([1, 2, 3], level),
      flat: lv([1, 2, 3], level), attribute: 'INT_QUARTER',
    }),
  'Proteção de Karma': (level) =>
    mk(true, 'Reação após o aliado ser acertado, antes do dano: absorve uma única reserva total (III pode dividir entre dois aliados do mesmo ataque, sem duplicar). Modelada como barreira de 1 turno.', {
      category: 'Defensiva', type: 'ativa', effectKind: 'barreira', reactionCost: true, durationTurns: 1,
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level),
      rangeM: lv([5, 8, 12], level), flat: lv([4, 7, 10], level), attribute: 'INT_QUARTER',
    }),
  'Dissipação de Karma': (level) =>
    mk(true, 'Teste oposto 1d20 + INT + bônus de nível contra o criador; empate mantém a manifestação. Intercepção consome 1 Reação (declarar com o mestre); Picos/Únicas não são anulados automaticamente.', {
      category: 'Manipulação e Controle', type: 'ativa', effectKind: 'manual',
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level),
      rangeM: lv([5, 8, 12], level), flat: lv([0, 2, 4], level),
    }),
  'Cura de Karma': (level) =>
    mk(true, 'Restaura Vida imediatamente respeitando o PV máximo; não recupera Karma nem Estamina.', {
      category: 'Curativa', type: 'ativa', effectKind: 'cura',
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level),
      rangeM: lv([0, 3, 6], level), diceCount: lv([1, 2, 3], level), diceSides: 8, attribute: 'INT_HALF',
    }),
  'Regeneração de Karma': (level) =>
    mk(true, 'Primeira recuperação no início do turno seguinte, após a primeira manutenção; sair do alcance encerra. Uma só Regeneração Comum por criatura (prevalece a mais forte).', {
      category: 'Curativa', type: 'sustentada', effectKind: 'cura',
      activationPe: lv([2, 3, 4], level), activationPk: lv([3, 5, 7], level), maintenancePk: lv([1, 2, 3], level),
      rangeM: lv([0, 3, 6], level), diceCount: lv([1, 2, 3], level), diceSides: 6, attribute: 'INT_QUARTER',
    }),
  'Purificação de Karma': (level) =>
    mk(true, 'Remove uma condição: leve automática (I), moderada CD 16 (II), grave CD 30 (III), teste 1d20 + INT; falha consome os recursos.', {
      category: 'Curativa', type: 'ativa', effectKind: 'condicao',
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level),
      rangeM: lv([0, 3, 6], level), cd: lv([0, 16, 30], level), resistanceAttribute: 'INT',
      condition: lv(['Condição leve', 'Condição moderada', 'Condição grave'], level),
    }),
  'Reconstituição de Karma': (level) =>
    mk(true, 'Custos totais do procedimento, contato contínuo e ação dedicada por turno; não fornece PV nem ressuscita. Reconstrução completa III (34 PK + 8 PE, 10 turnos, CD 32) é procedimento manual à parte.', {
      category: 'Curativa', type: 'ativa', effectKind: 'manual',
      activationPe: lv([3, 4, 5], level), activationPk: lv([4, 8, 14], level),
      cd: lv([0, 16, 30], level), resistanceAttribute: 'INT',
      durationText: lv(['1 turno consecutivo', '2 turnos consecutivos', '3 turnos consecutivos'], level),
    }),
  'Percepção de Karma': (level) =>
    mk(true, 'Sente somente Karma no raio; não revela identidade, atributos ou alvo preciso.', {
      category: 'Utilitária', type: 'sustentada', effectKind: 'bonus', stat: 'karmaDetection', flat: 0,
      activationPe: lv([2, 2, 3], level), activationPk: lv([2, 4, 6], level), maintenancePk: lv([1, 2, 3], level),
      radiusM: lv([5, 10, 20], level),
    }),
  'Ocultação de Karma': (level) =>
    mk(true, 'Teste oposto contra Percepção (empate favorece a Ocultação); não torna o corpo invisível.', {
      category: 'Utilitária', type: 'sustentada', effectKind: 'bonus', stat: 'karmaConcealment',
      activationPe: lv([2, 2, 3], level), activationPk: lv([2, 4, 6], level), maintenancePk: lv([1, 2, 3], level),
      flat: lv([0, 2, 4], level),
    }),
  'Impulso de Karma': (level) =>
    mk(true, 'Modifica uma Ação de Movimento (PE total já inclui o movimento); não concede ação/ataque extra, teletransporte nem voo livre.', {
      category: 'Mobilidade', type: 'ativa', effectKind: 'bonus', stat: 'movement', durationTurns: 1,
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level),
      flat: lv([3, 5, 7], level),
    }),
  'Vínculo de Karma': (level) =>
    mk(true, 'Rede voluntária de sensações/mensagens/sentidos; não transfere Karma, Vida nem Estamina e não concede ações extras.', {
      category: 'Utilitária', type: 'sustentada', effectKind: 'manual',
      activationPe: lv([2, 3, 4], level), activationPk: lv([2, 4, 6], level), maintenancePk: lv([1, 2, 3], level),
      rangeM: lv([10, 30, 60], level), flat: lv([1, 2, 4], level),
    }),
};

const physicalTechniques: Record<string, TechniqueUse> = {
  'Golpe Preciso': mk(false, '+2 no teste de acerto de um ataque (alcance da arma); bônus vale por 1 turno.', {
    category: 'Ofensiva', type: 'ativa', effectKind: 'bonus', stat: 'accuracy', flat: 2,
    activationPe: 3, durationTurns: 1,
  }),
  'Corte Circular': mk(false, 'Ataca até dois adversários diferentes no alcance, um teste por alvo com +1; o segundo ataque é resolvido com o mestre.', {
    category: 'Ofensiva', type: 'ativa', effectKind: 'bonus', stat: 'accuracy', flat: 1,
    activationPe: 5, durationTurns: 1,
  }),
  'Arrancada': mk(false, 'Move com +2 m de deslocamento por caminho percorrível, sem imunidade a ataques de oportunidade.', {
    category: 'Mobilidade', type: 'ativa', effectKind: 'bonus', stat: 'movement', flat: 2,
    activationPe: 2, durationTurns: 1,
  }),
  'Investida Marcial': mk(false, 'Move 2 m em linha reta rumo ao inimigo e ataca corpo a corpo; completando o trajeto, +1 de dano. Não concede ataque extra.', {
    category: 'Ofensiva', type: 'ativa', effectKind: 'bonus', stat: 'damage', flat: 1,
    activationPe: 3, durationTurns: 1,
  }),
  'Guarda Firme': mk(false, '+2 CA contra um ataque, declarado antes da resolução; modelado por 1 turno.', {
    category: 'Defensiva', type: 'ativa', effectKind: 'ca', stat: 'ca', flat: 2,
    activationPe: 2, reactionCost: true, durationTurns: 1,
  }),
  'Proteção Instintiva': mk(false, 'RD 2 contra a parcela física de um ataque; modelado por 1 turno.', {
    category: 'Defensiva', type: 'ativa', effectKind: 'rd', stat: 'rdPhysical', flat: 2,
    activationPe: 2, reactionCost: true, durationTurns: 1,
  }),
  'Rasteira': mk(false, 'Teste oposto 1d20 + FOR contra 1d20 + FOR do alvo; sucesso deixa Derrubado, sem dano direto. Rolagem com o mestre.', {
    category: 'Manipulação e Controle', type: 'ativa', effectKind: 'condicao', condition: 'Derrubado',
    activationPe: 3, resistanceAttribute: 'FOR',
  }),
  'Empurrão Marcial': mk(false, 'Manobra oposta FOR contra FOR; sucesso empurra o alvo 1 m, sem dano. Rolagem com o mestre.', {
    category: 'Manipulação e Controle', type: 'ativa', effectKind: 'manual', flat: 1,
    activationPe: 2, resistanceAttribute: 'FOR',
  }),
};

// kind: 'karma' | 'physical' (unique não tem catálogo). level I–III para
// Comuns (nível inferior usa custos próprios); Físicas não têm nível.
// Retorna null para técnica desconhecida.
export function techniqueUse(kind: string, name: string, level: number): TechniqueUse | null {
  if (kind === 'karma') {
    const builder = karmaTechniques[name];
    if (!builder || level < 1 || level > 3) return null;
    return builder(level);
  }
  if (kind === 'physical') return physicalTechniques[name] ?? null;
  return null;
}

export const structuredTechniqueNames = {
  karma: Object.keys(karmaTechniques),
  physical: Object.keys(physicalTechniques),
} as const;

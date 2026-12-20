// Extração pura do cartão de rolagem (retângulo no canto inferior esquerdo)
// a partir do label/details de uma ação registrada. Serve tanto para a
// rolagem do próprio usuário quanto para o feed do ADM, que lê o mesmo
// histórico persistido (player_sheet_actions).
export type RollCard = {
  title: string;
  total: number | null;
  summary: string;
  characterName?: string | undefined;
};

// Tipos de ação que envolvem rolagem de dado registrada.
export const ROLL_ACTION_KINDS = [
  'roll',
  'attack',
  'confirm-attack',
  'parry',
  'ability',
  'maneuver',
  'property',
  'upgrade',
  'repair',
  'consume',
] as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseTotalFromOutput(output: string): number | null {
  const match = output.match(/=\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (!match?.[1]) return null;
  const value = Number(match[1].replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

export function extractRollCard(
  label: string,
  detailsValue: unknown,
  characterName?: string,
): RollCard | null {
  const details = asRecord(detailsValue);
  if (!details) return null;

  const check = asRecord(details['check']);
  const output =
    typeof details['output'] === 'string'
      ? details['output']
      : typeof check?.['output'] === 'string'
        ? check['output']
        : '';
  const hasDiceOutput = /\d+d\d+/.test(output) || /=\s*-?\d+/.test(output);

  let total: number | null = null;
  if (typeof details['total'] === 'number') total = details['total'];
  else if (typeof check?.['total'] === 'number') total = check['total'];
  else if (typeof details['damage'] === 'number' && hasDiceOutput) total = details['damage'];
  else if (typeof details['roll'] === 'number' && typeof details['bonus'] === 'number') {
    total = details['roll'] + details['bonus'];
  } else if (hasDiceOutput) total = parseTotalFromOutput(output);

  if (total === null && !hasDiceOutput) return null;

  const extras: string[] = [];
  if (details['critical'] === true) extras.push('Crítico');
  if (typeof details['hit'] === 'boolean') extras.push(details['hit'] ? 'Acerto' : 'Erro');
  if (typeof details['success'] === 'boolean') {
    extras.push(details['success'] ? 'Sucesso' : 'Falha');
  }
  const summary = [output, ...extras].filter(Boolean).join(' · ') || label;
  return { title: label, total, summary, characterName };
}

export function isRollAction(kind: string, detailsValue: unknown): boolean {
  if (!(ROLL_ACTION_KINDS as readonly string[]).includes(kind)) return false;
  return extractRollCard(kind, detailsValue) !== null;
}

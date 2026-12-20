// Fase 6 (Frente D): decomposição visível de PV/PE/PK, CA e deslocamento —
// base calculada + bônus de equipamento (com origem) + bônus
// temporário/manual = máximo final, com o valor atual separado.
// Equipar item que sobe o máximo não cura o atual; desequipar faz clamp do
// atual (normalizeResources em rules.ts, aplicado a cada ação em combat.ts).
import type { Bonus } from "./combat-model";
import { isEgo, permanent, resourceTotals, type Sheet } from "./rules";

export type BreakdownStat = "pv" | "pe" | "pk" | "ca" | "movement";

export interface BreakdownEntry {
  source: string;
  value: number;
  group: string;
  origin: "equipment" | "temporary";
  // Bônus equivalentes do mesmo grupo não acumulam: só o maior vale
  // (mesma regra de sumBonuses/resourceTotals). Os demais ficam listados
  // como não aplicados, para a origem continuar visível.
  applied: boolean;
}

export interface ResourceBreakdown {
  stat: BreakdownStat;
  label: string;
  formula: string;
  base: number | null;
  equipment: BreakdownEntry[];
  temporary: BreakdownEntry[];
  equipmentTotal: number;
  temporaryTotal: number;
  final: number | null;
  current: number | null;
  // true quando o piso 0 da fórmula corta a soma (ex.: penalidades).
  clamped: boolean;
}

const labels: Record<BreakdownStat, string> = {
  pv: "PV máximo",
  pe: "PE máximo",
  pk: "PK máximo",
  ca: "CA",
  movement: "Deslocamento",
};

function formulaOf(sheet: Sheet, stat: BreakdownStat): string {
  const vig = permanent(sheet, "VIG");
  const esp = permanent(sheet, "ESP");
  const agi = permanent(sheet, "AGI");
  if (isEgo(sheet)) {
    if (stat === "pv") return "perfil da forma de arma + estágio do Ego";
    if (stat === "pe") return "Armas de Ego não têm PE próprio";
    if (stat === "pk") return "PK racial do Ego";
    if (stat === "ca") return "CA 10 (forma humana/arma, sem AGI própria)";
    return "usa o deslocamento do portador";
  }
  switch (stat) {
    case "pv":
      return `30 + 5×VIG (${vig})${sheet.race === "4" || sheet.race === "5" ? " + 5 racial" : ""}`;
    case "pe":
      return `⌊9 + 1,5×VIG (${vig})⌋`;
    case "pk":
      return `5×ESP (${esp})${resourceTotals(sheet).racialPK ? ` + ${resourceTotals(sheet).racialPK} racial` : ""}`;
    case "ca":
      return `10 + AGI (${agi})`;
    case "movement":
      // Decisão pendente mantida: 0,5 m por ponto de AGI, sem arredondar.
      return `5 + AGI/2 (${agi}/2)`;
  }
}

// temporaryBonuses: bônus manuais do mestre + fortalecimento ativo
// (combat_state.bonuses + combat_state.strengthening.bonuses). Eles já vêm
// misturados em sheet.equipmentEffects; a classificação é por correspondência
// (origem/stat/valor/grupo), consumindo cada bônus temporário uma vez.
export function resourceBreakdown(
  sheet: Sheet,
  temporaryBonuses: Bonus[] = [],
): Record<BreakdownStat, ResourceBreakdown> {
  const baseTotals = resourceTotals({ ...sheet, equipmentEffects: [] });
  const finalTotals = resourceTotals(sheet);
  const effects = sheet.equipmentEffects ?? [];
  const temporaryPool = [...temporaryBonuses];
  const classified: Array<Bonus & { origin: "equipment" | "temporary" }> = effects.map((effect) => {
    const index = temporaryPool.findIndex(
      (bonus) =>
        bonus.source === effect.source &&
        bonus.stat === effect.stat &&
        bonus.value === effect.value &&
        bonus.group === effect.group,
    );
    if (index >= 0) {
      temporaryPool.splice(index, 1);
      return { ...effect, origin: "temporary" as const };
    }
    return { ...effect, origin: "equipment" as const };
  });

  const build = (stat: BreakdownStat): ResourceBreakdown => {
    const entries = classified.filter((effect) => effect.stat === stat);
    // Vencedor de cada grupo (maior valor; primeiro em empate), como em
    // sumBonuses. O total da categoria é a soma dos vencedores dela, para
    // base + equipamento + temporário fechar com o máximo final.
    const winnerByGroup = new Map<string, number>();
    entries.forEach((entry, index) => {
      const winner = winnerByGroup.get(entry.group);
      if (winner === undefined || entry.value > (entries[winner]?.value ?? -Infinity)) {
        winnerByGroup.set(entry.group, index);
      }
    });
    const withApplied: BreakdownEntry[] = entries.map((entry, index) => ({
      source: entry.source,
      value: entry.value,
      group: entry.group,
      origin: entry.origin,
      applied: winnerByGroup.get(entry.group) === index,
    }));
    const equipment = withApplied.filter((entry) => entry.origin === "equipment");
    const temporary = withApplied.filter((entry) => entry.origin === "temporary");
    const sumApplied = (list: BreakdownEntry[]) =>
      list.filter((entry) => entry.applied).reduce((total, entry) => total + entry.value, 0);
    const equipmentTotal = sumApplied(equipment);
    const temporaryTotal = sumApplied(temporary);
    const base = baseTotals[stat];
    const final = finalTotals[stat];
    const current =
      stat === "pv" || stat === "pe" || stat === "pk" ? (sheet.resources?.[stat] ?? final) : null;
    return {
      stat,
      label: labels[stat],
      formula: formulaOf(sheet, stat),
      base,
      equipment,
      temporary,
      equipmentTotal,
      temporaryTotal,
      final,
      current,
      clamped:
        base !== null &&
        final !== null &&
        Math.abs(base + equipmentTotal + temporaryTotal - final) > 1e-9,
    };
  };

  return {
    pv: build("pv"),
    pe: build("pe"),
    pk: build("pk"),
    ca: build("ca"),
    movement: build("movement"),
  };
}

export const formatBreakdownNumber = (value: number) =>
  Number.isInteger(value) ? String(value) : String(value).replace(".", ",");

const signed = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatBreakdownNumber(Math.abs(value))}`;

function originList(entries: BreakdownEntry[]): string {
  if (!entries.length) return "";
  const parts = entries.map(
    (entry) => `${entry.source} ${signed(entry.value)}${entry.applied ? "" : " (não acumula)"}`,
  );
  return ` (${parts.join(", ")})`;
}

// Linha única legível: "Base 40 + Equipamento +10 (Amuleto…) +
// Temporário/manual +0 = Máximo 50 · Atual 30".
export function formatBreakdownLine(breakdown: ResourceBreakdown): string {
  if (breakdown.base === null || breakdown.final === null) {
    return `${breakdown.label}: — (${breakdown.formula})`;
  }
  const unit = breakdown.stat === "movement" ? " m" : "";
  const finalLabel = breakdown.stat === "ca" || breakdown.stat === "movement" ? "Final" : "Máximo";
  let line =
    `Base ${formatBreakdownNumber(breakdown.base)}${unit} (${breakdown.formula})` +
    ` + Equipamento ${signed(breakdown.equipmentTotal)}${originList(breakdown.equipment)}` +
    ` + Temporário/manual ${signed(breakdown.temporaryTotal)}${originList(breakdown.temporary)}` +
    ` = ${finalLabel} ${formatBreakdownNumber(breakdown.final)}${unit}`;
  if (breakdown.clamped) line += " (piso 0 aplicado)";
  if (breakdown.current !== null) {
    line += ` · Atual ${formatBreakdownNumber(breakdown.current)}`;
  }
  return line;
}

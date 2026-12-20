// Fase 6 (Frente D): PT iniciais consistentes e histórico de evolução
// explícito (anterior -> novo, custo PA/PT, saldo antes/depois).
//
// PT iniciais: livro v0.19, 10.2 — "Cada personagem inicia com 5 PT livres,
// além das cinco perícias treinadas (seis para Humanos) e três proficiências
// gratuitas." Trava de criação da especificação (seção 4): durante a criação
// só Destreinado/Treinado; os PT iniciais não compram Experiente/Expert na
// criação e só são liberados após a finalização da ficha. O padrão é
// configurável em progressionConfig (progression-model.ts); o banco espelha
// o valor na migração 0010 (grant_initial_pt), uma única vez por ficha.
// Fichas já finalizadas antes da 0010 NÃO têm saldo alterado: ficam marcadas
// como 'legacy_unverified' para diagnóstico do mestre, sem correção
// silenciosa (antigas receberam 5 na 0004; novas nasciam com 0 no trigger).
import { progressionConfig, type InitialPtState } from "./progression-model";
import type { Investment, planInvestment } from "./progression";

export type SheetStatus = "draft" | "active" | "archived";

export interface InitialPtDecision {
  grant: boolean;
  amount: number;
  reason: string;
}

// Espelho puro da regra do trigger grant_initial_pt (migração 0010):
// concede somente na primeira saída de draft (ou criação já finalizada),
// somente se ainda 'pending'. Finalizar de novo, arquivar/desarquivar ou
// salvar ficha ativa nunca concede de novo (idempotência).
export function initialPtGrantDecision(input: {
  statusBefore: SheetStatus | null; // null = ficha sendo criada agora
  statusAfter: SheetStatus;
  initialPtState: InitialPtState;
  initialPt?: number;
}): InitialPtDecision {
  const amount = input.initialPt ?? progressionConfig.initialPt;
  if (input.initialPtState === "granted") {
    return { grant: false, amount: 0, reason: "PT iniciais já concedidos nesta ficha." };
  }
  if (input.initialPtState === "legacy_unverified") {
    return {
      grant: false,
      amount: 0,
      reason:
        "Ficha finalizada antes da migração 0010: saldo legado não verificado, sem concessão automática.",
    };
  }
  if (input.statusAfter === "draft") {
    return {
      grant: false,
      amount: 0,
      reason: "Rascunho em criação: PT iniciais só após a finalização.",
    };
  }
  if (input.statusBefore !== null && input.statusBefore !== "draft") {
    return {
      grant: false,
      amount: 0,
      reason: "Ficha já finalizada anteriormente: nenhuma nova concessão.",
    };
  }
  if (amount <= 0) {
    return { grant: false, amount: 0, reason: "PT iniciais configurados como zero." };
  }
  return {
    grant: true,
    amount,
    reason: "Finalização da criação: liberar os PT iniciais do livro (10.2).",
  };
}

// Rótulo legível do estado dos PT iniciais (painel de progressão/diagnóstico).
export function initialPtNotice(input: {
  draft: boolean;
  initialPtState?: string | null;
  initialPtAmount?: number | null;
}): string | null {
  const amount = progressionConfig.initialPt;
  if (input.draft) {
    return (
      `Criação em andamento: somente Destreinado/Treinado. Os ${amount} PT ` +
      `iniciais (livro 10.2) são liberados após a finalização da ficha.`
    );
  }
  if (input.initialPtState === "legacy_unverified") {
    return (
      "PT iniciais legados não verificados: esta ficha foi finalizada antes " +
      "da normalização (fichas antigas receberam 5 PT; novas nasciam com 0). " +
      "Nenhum saldo foi alterado automaticamente — o mestre pode conferir e " +
      "ajustar manualmente se necessário."
    );
  }
  if (input.initialPtState === "granted") {
    return `PT iniciais concedidos na finalização: ${input.initialPtAmount ?? amount} PT (livro 10.2).`;
  }
  return null;
}

export type PointBalance = {
  pa: number;
  pt: number;
};

// Aplica delta de PA/PT com trava de saldo (sem gastar ponto inexistente).
export function applyPointDelta(balance: PointBalance, delta: PointBalance): PointBalance {
  const after = { pa: balance.pa + delta.pa, pt: balance.pt + delta.pt };
  if (after.pa < 0 || after.pt < 0) {
    throw new Error(
      `Pontos insuficientes: faltam ${Math.max(0, -after.pa)} PA e ${Math.max(0, -after.pt)} PT.`,
    );
  }
  return after;
}

// Nomes de grau mantidos como na interface atual (decisão pendente do livro:
// Especialista/Mestre; especificação pede Experiente/Expert).
export const skillGradeNames = ["Destreinado", "Treinado", "Experiente", "Expert"] as const;
export const classGradeNames = [
  "Não manifestada",
  "Manifestação",
  "Consolidação",
  "Maestria",
  "Plenitude",
] as const;

export type EvolutionDetails = {
  version: 1;
  kind: string;
  name: string;
  label: string;
  before: string;
  after: string;
  beforeValue: number | null;
  afterValue: number | null;
  costPa: number;
  costPt: number;
  balanceBefore: PointBalance;
  balanceAfter: PointBalance;
  requirement?: string;
};

type Plan = ReturnType<typeof planInvestment>;

function evolutionTexts(
  input: Investment,
  plan: Plan,
  previousEgoStage: string,
): { label: string; before: string; after: string } {
  const { current, target } = plan;
  switch (input.kind) {
    case "skill": {
      const before = `${skillGradeNames[current] ?? current} (+${current * 3})`;
      const after = `${skillGradeNames[target] ?? target} (+${target * 3})`;
      return { label: `Perícia ${input.name}: ${before} → ${after}`, before, after };
    }
    case "attribute":
      return {
        label: `Atributo ${input.name}: ${current} → ${target}`,
        before: String(current),
        after: String(target),
      };
    case "proficiency":
      return {
        label: `Proficiência ${input.name}: não adquirida → adquirida`,
        before: "não adquirida",
        after: "adquirida",
      };
    case "class": {
      const before = `Grau ${current} (${classGradeNames[current] ?? current})`;
      const after = `Grau ${target} (${classGradeNames[target] ?? target})`;
      return { label: `Classe ${input.name}: ${before} → ${after}`, before, after };
    }
    case "ego": {
      const before = previousEgoStage || "Estágio inicial";
      return {
        label: `Arma de Ego: ${before} → ${input.name}`,
        before,
        after: input.name,
      };
    }
    case "physical":
      return {
        label: `Técnica Física ${input.name}: não adquirida → adquirida`,
        before: "não adquirida",
        after: "adquirida",
      };
    default: {
      const kindName = input.kind === "unique" ? "Habilidade Única" : "Técnica de Karma";
      const before = current === 0 ? "não adquirida" : `Nível ${current}`;
      const after = `Nível ${target}`;
      return { label: `${kindName} ${input.name}: ${before} → ${after}`, before, after };
    }
  }
}

// Registro explícito gravado em player_progression_history.details.evolution
// (via _details da RPC commit_player_progression, migração 0010).
export function buildEvolutionDetails(input: {
  investment: Investment;
  plan: Plan;
  balanceBefore: PointBalance;
  previousEgoStage?: string;
}): EvolutionDetails {
  const { investment, plan, balanceBefore } = input;
  const texts = evolutionTexts(investment, plan, input.previousEgoStage ?? "");
  return {
    version: 1,
    kind: investment.kind,
    name: investment.name,
    label: texts.label,
    before: texts.before,
    after: texts.after,
    beforeValue: plan.current,
    afterValue: plan.target,
    costPa: plan.pa,
    costPt: plan.pt,
    balanceBefore,
    balanceAfter: applyPointDelta(balanceBefore, { pa: -plan.pa, pt: -plan.pt }),
    ...(plan.requirement ? { requirement: plan.requirement } : {}),
  };
}

// Movimentações que não são evolução (crédito/remoção manual, permissão):
// mesmo formato, para o histórico inteiro ser legível do mesmo jeito.
export function buildPointMovementDetails(input: {
  kind: "credit" | "remove" | "permission";
  resource?: "PA" | "PT" | undefined;
  amount?: number | undefined;
  permission?: boolean | undefined;
  balanceBefore: PointBalance;
}): EvolutionDetails {
  const delta = {
    pa: input.resource === "PA" ? (input.amount ?? 0) : 0,
    pt: input.resource === "PT" ? (input.amount ?? 0) : 0,
  };
  const label =
    input.kind === "permission"
      ? `Pontos manuais ${input.permission ? "habilitados" : "bloqueados"} pelo mestre`
      : `${input.kind === "credit" ? "Crédito" : "Remoção"} manual de ${Math.abs(input.amount ?? 0)} ${input.resource ?? ""}`.trim();
  return {
    version: 1,
    kind: input.kind,
    name: input.resource ?? "Pontos manuais",
    label,
    before: `${input.balanceBefore.pa} PA / ${input.balanceBefore.pt} PT`,
    after: `${input.balanceBefore.pa + delta.pa} PA / ${input.balanceBefore.pt + delta.pt} PT`,
    beforeValue: null,
    afterValue: null,
    costPa: Math.max(0, -delta.pa),
    costPt: Math.max(0, -delta.pt),
    balanceBefore: input.balanceBefore,
    balanceAfter: applyPointDelta(input.balanceBefore, delta),
  };
}

export interface ProgressionHistoryRow {
  kind: string;
  reason: string;
  pa_delta: number;
  pt_delta: number;
  pa_after: number;
  pt_after: number;
  details?: unknown;
  created_at?: string;
}

function parseEvolution(details: unknown): EvolutionDetails | null {
  if (!details || typeof details !== "object") return null;
  const evolution = (details as { evolution?: unknown }).evolution;
  if (!evolution || typeof evolution !== "object") return null;
  const e = evolution as Partial<EvolutionDetails>;
  if (e.version !== 1 || typeof e.label !== "string") return null;
  return e as EvolutionDetails;
}

const signed = (value: number) => `${value > 0 ? "+" : ""}${value}`;

// Exibição do histórico: registros novos mostram anterior -> novo, custo e
// saldo antes/depois; registros antigos (details = estado da progressão, sem
// evolução explícita) degradam sem quebrar, sinalizando a ausência.
export function formatHistoryEntry(row: ProgressionHistoryRow): {
  title: string;
  lines: string[];
  explicit: boolean;
} {
  const evolution = parseEvolution(row.details);
  if (evolution) {
    const lines = [
      `Anterior → novo: ${evolution.before} → ${evolution.after}`,
      `Custo: ${evolution.costPa} PA / ${evolution.costPt} PT`,
      `Saldo PA ${evolution.balanceBefore.pa} → ${evolution.balanceAfter.pa} · ` +
        `PT ${evolution.balanceBefore.pt} → ${evolution.balanceAfter.pt}`,
    ];
    if (evolution.requirement) lines.push(`Requisito: ${evolution.requirement}`);
    if (row.reason && row.reason !== evolution.label) lines.push(row.reason);
    return { title: evolution.label, lines, explicit: true };
  }
  return {
    title: row.reason,
    lines: [
      "Registro antigo sem anterior/novo explícitos.",
      `PA ${signed(row.pa_delta)} / PT ${signed(row.pt_delta)} · ` +
        `Saldos após: ${row.pa_after} PA / ${row.pt_after} PT`,
    ],
    explicit: false,
  };
}

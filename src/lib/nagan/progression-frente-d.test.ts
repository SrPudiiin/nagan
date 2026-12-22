// Frente D (Fase 6): PT iniciais consistentes, histórico de evolução
// explícito e decomposição de recursos. Sem banco real: a regra do trigger
// da migração 0010 é espelhada em initialPtGrantDecision e o SQL é conferido
// estruturalmente (mesmo padrão das Frentes B/C).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { combatStateSchema } from "./combat-model";
import { equipmentBonuses } from "./combat";
import { createItem, itemModels } from "./item-catalog";
import { emptySheet, normalizeResources, resourceTotals, type Sheet } from "./rules";
import { emptyProgression, INITIAL_PT, progressionConfig } from "./progression-model";
import { investmentSchema, planInvestment } from "./progression";
import {
  applyPointDelta,
  buildEvolutionDetails,
  buildPointMovementDetails,
  formatHistoryEntry,
  initialPtGrantDecision,
  initialPtNotice,
} from "./progression-history";
import { formatBreakdownLine, resourceBreakdown } from "./resource-breakdown";

function sheet(): Sheet {
  const s = emptySheet();
  s.race = "1";
  s.heritage = "0";
  s.points = { FOR: 4, AGI: 4, VIG: 2, INT: 3, ESP: 3, COR: 0 };
  s.skills = ["Atletismo"];
  s.proficiencies = ["Armas Médias", "Armaduras Médias", "Escudos"];
  s.resources = { pv: 30, pe: 12, pk: 15 };
  s.progression = emptyProgression();
  return s;
}
const input = (kind: string, name: string, target = 1, extra: Record<string, unknown> = {}) =>
  investmentSchema.parse({ kind, name, target, ...extra });
const item = (name: string, quality: "Mundana" | "Ferro" | "Mágica" = "Ferro") => {
  const model = itemModels.find((m) => m.name === name);
  if (!model) throw new Error(name);
  return createItem(model, quality);
};

describe("Frente D — PT iniciais (livro 10.2, trava de criação)", () => {
  it("padrão configurável é 5 PT liberados só após a finalização", () => {
    expect(INITIAL_PT).toBe(5);
    expect(progressionConfig.initialPtRelease).toBe("after-finalization");
    expect(progressionConfig.creationSkillGradeMax).toBe(1);
  });

  it("rascunho não ganha PT; finalizar concede 5 uma única vez", () => {
    expect(
      initialPtGrantDecision({
        statusBefore: null,
        statusAfter: "draft",
        initialPtState: "pending",
      }).grant,
    ).toBe(false);
    expect(
      initialPtGrantDecision({
        statusBefore: "draft",
        statusAfter: "draft",
        initialPtState: "pending",
      }).grant,
    ).toBe(false);
    const finalize = initialPtGrantDecision({
      statusBefore: "draft",
      statusAfter: "active",
      initialPtState: "pending",
    });
    expect(finalize).toMatchObject({ grant: true, amount: 5 });
    // Criação já finalizada (insert active) também recebe.
    expect(
      initialPtGrantDecision({
        statusBefore: null,
        statusAfter: "active",
        initialPtState: "pending",
      }).grant,
    ).toBe(true);
  });

  it("finalizar duas vezes não duplica PT (idempotência)", () => {
    // Depois da concessão o estado é 'granted': nenhuma transição concede.
    for (const [before, after] of [
      ["active", "active"],
      ["active", "archived"],
      ["archived", "active"],
      ["draft", "active"],
    ] as const) {
      expect(
        initialPtGrantDecision({
          statusBefore: before,
          statusAfter: after,
          initialPtState: "granted",
        }).grant,
      ).toBe(false);
    }
    // Ficha já finalizada sem registro (legado) nunca recebe automaticamente.
    expect(
      initialPtGrantDecision({
        statusBefore: "active",
        statusAfter: "archived",
        initialPtState: "legacy_unverified",
      }).grant,
    ).toBe(false);
    expect(
      initialPtGrantDecision({
        statusBefore: "draft",
        statusAfter: "active",
        initialPtState: "legacy_unverified",
      }).grant,
    ).toBe(false);
  });

  it("avisos legíveis: criação, legado não verificado e concedido", () => {
    expect(initialPtNotice({ draft: true })).toContain("5 PT");
    expect(initialPtNotice({ draft: true })).toContain("Destreinado/Treinado");
    expect(initialPtNotice({ draft: false, initialPtState: "legacy_unverified" })).toContain(
      "Nenhum saldo foi alterado",
    );
    expect(
      initialPtNotice({ draft: false, initialPtState: "granted", initialPtAmount: 5 }),
    ).toContain("5 PT");
    expect(initialPtNotice({ draft: false, initialPtState: "pending" })).toBeNull();
  });
});

describe("Frente D — histórico de evolução explícito", () => {
  it("perícia registra anterior → novo, custo PT e saldo antes/depois", () => {
    const s = sheet();
    const plan = planInvestment(s, input("skill", "Atletismo", 2));
    const details = buildEvolutionDetails({
      investment: input("skill", "Atletismo", 2),
      plan,
      balanceBefore: { pa: 0, pt: 5 },
    });
    expect(details.label).toBe("Perícia Atletismo: Treinado (+3) → Experiente (+6)");
    expect(details.before).toBe("Treinado (+3)");
    expect(details.after).toBe("Experiente (+6)");
    expect(details.costPt).toBe(2);
    expect(details.costPa).toBe(0);
    expect(details.balanceBefore).toEqual({ pa: 0, pt: 5 });
    expect(details.balanceAfter).toEqual({ pa: 0, pt: 3 });
    const entry = formatHistoryEntry({
      kind: "skill",
      reason: "Atletismo → 2",
      pa_delta: 0,
      pt_delta: -2,
      pa_after: 0,
      pt_after: 3,
      details: { evolution: details },
    });
    expect(entry.explicit).toBe(true);
    expect(entry.title).toContain("Treinado (+3) → Experiente (+6)");
    expect(entry.lines.join(" ")).toContain("Custo: 0 PA / 2 PT");
    expect(entry.lines.join(" ")).toContain("PT 5 → 3");
  });

  it("atributo, proficiência, classe, habilidade e Ego têm anterior → novo", () => {
    const s = sheet();
    const attribute = buildEvolutionDetails({
      investment: input("attribute", "FOR", 5),
      plan: planInvestment(s, input("attribute", "FOR", 5)),
      balanceBefore: { pa: 3, pt: 5 },
    });
    expect(attribute.label).toBe("Atributo FOR: 4 → 5");
    expect(attribute.balanceAfter.pa).toBe(2);

    const proficiency = buildEvolutionDetails({
      investment: input("proficiency", "Armas Leves"),
      plan: planInvestment(s, input("proficiency", "Armas Leves")),
      balanceBefore: { pa: 0, pt: 5 },
    });
    expect(proficiency.label).toContain("não adquirida → adquirida");
    expect(proficiency.costPt).toBe(2);

    s.intendedClass = "Espadachim";
    if (s.progression) s.progression.attributes["COR"] = 5;
    const classGrade = buildEvolutionDetails({
      investment: input("class", "Espadachim", 1),
      plan: planInvestment(s, input("class", "Espadachim", 1)),
      balanceBefore: { pa: 0, pt: 5 },
    });
    expect(classGrade.label).toContain("Grau 0");
    expect(classGrade.label).toContain("Grau 1");
    expect(classGrade.costPt).toBe(0);

    const karma = buildEvolutionDetails({
      investment: input("karma", "Cura de Karma", 1),
      plan: planInvestment(s, input("karma", "Cura de Karma", 1)),
      balanceBefore: { pa: 0, pt: 5 },
    });
    expect(karma.label).toContain("não adquirida → Nível 1");

    const egoSheet = sheet();
    egoSheet.race = "13";
    const ego = buildEvolutionDetails({
      investment: input("ego", "II — Pré-Liberação", 2, { description: "Vínculo." }),
      plan: planInvestment(
        egoSheet,
        input("ego", "II — Pré-Liberação", 2, { description: "Vínculo." }),
      ),
      balanceBefore: { pa: 0, pt: 5 },
      previousEgoStage: "I — Enfraquecido",
    });
    expect(ego.label).toBe("Arma de Ego: I — Enfraquecido → II — Pré-Liberação");
  });

  it("crédito manual e permissão usam o mesmo formato explícito", () => {
    const credit = buildPointMovementDetails({
      kind: "credit",
      resource: "PT",
      amount: 1,
      balanceBefore: { pa: 2, pt: 5 },
    });
    expect(credit.label).toBe("Crédito manual de 1 PT");
    expect(credit.balanceAfter).toEqual({ pa: 2, pt: 6 });
    expect(() =>
      buildPointMovementDetails({
        kind: "remove",
        resource: "PT",
        amount: -9,
        balanceBefore: { pa: 0, pt: 5 },
      }),
    ).toThrow("Pontos insuficientes");
    expect(applyPointDelta({ pa: 1, pt: 1 }, { pa: -1, pt: -1 })).toEqual({ pa: 0, pt: 0 });
  });

  it("registro antigo sem evolução explícita degrada sem quebrar", () => {
    const entry = formatHistoryEntry({
      kind: "skill",
      reason: "Atletismo → 2",
      pa_delta: 0,
      pt_delta: -2,
      pa_after: 0,
      pt_after: 3,
      // Formato antigo: details era o estado inteiro da progressão.
      details: { attributes: {}, skills: { Atletismo: 2 }, proficiencies: [], abilities: [] },
    });
    expect(entry.explicit).toBe(false);
    expect(entry.title).toBe("Atletismo → 2");
    expect(entry.lines[0]).toContain("Registro antigo");
    expect(entry.lines.join(" ")).toContain("Saldos após: 0 PA / 3 PT");
    expect(
      formatHistoryEntry({
        kind: "credit",
        reason: "Sessão",
        pa_delta: 2,
        pt_delta: 1,
        pa_after: 2,
        pt_after: 6,
        details: {},
      }).explicit,
    ).toBe(false);
  });
});

describe("Frente D — decomposição de recursos", () => {
  it("PV/PE/PK/CA/deslocamento: base + equipamento + temporário = final, atual separado", () => {
    const s = sheet();
    const amulet = item("Amuleto da Vitalidade", "Mágica");
    amulet.slot = "Pescoço";
    amulet.bound = true;
    const armor = item("Cota de Malha (M)");
    armor.slot = "Armadura";
    const manual = { source: "Bênção do mestre", stat: "pv", value: 5, group: "manual" };
    const state = combatStateSchema.parse({ bonuses: [manual] });
    s.equipmentEffects = equipmentBonuses(s, [amulet, armor], state);
    const breakdowns = resourceBreakdown(s, state.bonuses);

    expect(breakdowns.pv.base).toBe(40); // 30 + 5×VIG 2
    expect(breakdowns.pv.equipmentTotal).toBe(10);
    expect(breakdowns.pv.equipment[0]?.source).toBe("Amuleto da Vitalidade");
    expect(breakdowns.pv.temporaryTotal).toBe(5);
    expect(breakdowns.pv.temporary[0]?.source).toBe("Bênção do mestre");
    expect(breakdowns.pv.final).toBe(55);
    expect(breakdowns.pv.final).toBe(resourceTotals(s).pv);
    expect(breakdowns.pv.current).toBe(30); // máximo subiu, atual não curou
    expect(formatBreakdownLine(breakdowns.pv)).toContain("Base 40");
    expect(formatBreakdownLine(breakdowns.pv)).toContain("Amuleto da Vitalidade +10");
    expect(formatBreakdownLine(breakdowns.pv)).toContain("= Máximo 55 · Atual 30");

    expect(breakdowns.pe.base).toBe(12); // ⌊9 + 1,5×2⌋
    expect(breakdowns.pk.base).toBe(15); // 5×ESP 3
    expect(breakdowns.ca.base).toBe(15); // 10 + AGI 5 (4 + 1 racial élfico)
    expect(breakdowns.ca.equipmentTotal).toBe(2);
    expect(breakdowns.ca.final).toBe(resourceTotals(s).ca);
    expect(breakdowns.movement.base).toBe(7.5); // 5 + 5/2, sem arredondar (0,5 m)
    expect(formatBreakdownLine(breakdowns.movement)).toContain("= Final 7,5 m");
  });

  it("bônus equivalente que não acumula aparece marcado e não soma", () => {
    const s = sheet();
    s.equipmentEffects = [
      { source: "Escudo A", stat: "ca", value: 2, group: "shield" },
      { source: "Escudo B", stat: "ca", value: 1, group: "shield" },
    ];
    const ca = resourceBreakdown(s).ca;
    expect(ca.equipmentTotal).toBe(2);
    expect(ca.final).toBe(17); // base 15 + maior escudo 2
    expect(ca.equipment.find((e) => e.source === "Escudo B")?.applied).toBe(false);
    expect(formatBreakdownLine(ca)).toContain("Escudo B +1 (não acumula)");
  });

  it("equipar sobe o máximo sem curar; desequipar faz clamp do atual", () => {
    const s = sheet();
    const amulet = item("Amuleto da Vitalidade", "Mágica");
    amulet.slot = "Pescoço";
    amulet.bound = true;
    s.equipmentEffects = equipmentBonuses(s, [amulet], combatStateSchema.parse({}));
    expect(resourceTotals(s).pv).toBe(50);
    expect(normalizeResources(s, false).resources?.pv).toBe(30);
    s.resources = { pv: 48, pe: 12, pk: 15 };
    amulet.slot = "";
    s.equipmentEffects = equipmentBonuses(s, [amulet], combatStateSchema.parse({}));
    expect(resourceTotals(s).pv).toBe(40);
    expect(normalizeResources(s, false).resources?.pv).toBe(40);
    expect(resourceBreakdown(normalizeResources(s, false)).pv.current).toBe(40);
  });
});

describe("Frente D — migração 0010 estrutural e idempotente", () => {
  const sql = readFileSync("drizzle/migrations/0010_initial_pt_and_evolution_history.sql", "utf8");

  it("aditiva: colunas novas, sem apagar dados nem alterar saldos existentes", () => {
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS initial_pt_state");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS initial_pt_amount");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS initial_pt_granted_at");
    expect(sql).toContain("'legacy_unverified'");
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE|DELETE FROM/);
    // O único UPDATE de saldo é a concessão na finalização (pending -> granted).
    expect(sql.match(/pt = pt \+ amount/g)).toHaveLength(1);
    expect(sql).toContain("initial_pt_state <> 'pending'");
    expect(sql).toContain("player_progression_initial_pt_diagnostic");
    expect(sql).toContain("security_invoker = true");
  });

  it("trigger concede uma vez na finalização, com histórico idempotente", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.grant_initial_pt()");
    expect(sql).toContain("amount constant integer := 5");
    expect(sql).toContain("zz_grant_initial_pt_on_finalize");
    expect(sql).toContain("AFTER INSERT OR UPDATE OF status");
    expect(sql).toContain("md5(NEW.id::text || ':initial-pt')::uuid");
    expect(sql).toContain("ON CONFLICT (request_id) DO NOTHING");
    expect(sql).toContain("'initial-pt'");
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.grant_initial_pt\(\) FROM public, anon, authenticated/,
    );
  });

  it("RPC de progressão aceita _details e continua service-only", () => {
    expect(sql).toContain("_details jsonb DEFAULT NULL");
    expect(sql).toContain("COALESCE(_details,_state)");
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.commit_player_progression\([^)]*\) FROM public, anon, authenticated/,
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.commit_player_progression\([^)]*\) TO service_role/,
    );
    // Guardas antigas preservadas.
    expect(sql).toContain("Finalize a criação antes de investir.");
    expect(sql).toContain("Pontos insuficientes.");
  });

  it("journal e snapshot seguem o padrão existente", () => {
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: Array<{ idx: number; tag: string }>;
    };
    expect(journal.entries.at(-1)).toMatchObject({
      idx: 12,
      tag: "0012_admin_delete_ranking_history",
    });
    expect(journal.entries[11]?.tag).toContain("0011");
    expect(journal.entries[10]?.tag).toContain("0010");
    expect(journal.entries[9]?.tag).toContain("0009");
    const snap10 = JSON.parse(
      readFileSync("drizzle/migrations/meta/0010_snapshot.json", "utf8"),
    ) as { id: string; prevId: string };
    const snap9 = JSON.parse(
      readFileSync("drizzle/migrations/meta/0009_snapshot.json", "utf8"),
    ) as { id: string };
    expect(snap10.prevId).toBe(snap9.id);
    expect(snap10.id).not.toBe(snap9.id);
  });
});

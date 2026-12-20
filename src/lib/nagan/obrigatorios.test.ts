// Os 10 testes obrigatórios da especificação (seção 18), mapeados para
// asserções executáveis locais. Cada teste reaproveita a lógica real do app
// (combat.ts / progression.ts / rules.ts) e referencia a cobertura já
// existente em vez de duplicá-la por inteiro:
//
//  Teste 1  qualidade Mundana × Ferro ....... combat.test.ts + catalog-quality.test.ts
//  Teste 2  ataque acerto/erro .............. combat.test.ts (confirm-attack)
//  Teste 3  equipar/desequipar CA ........... combat.test.ts + SheetTabs.test.tsx
//  Teste 4  perícia +3→+6→+9 com PT ......... progression.test.ts + progression-frente-d.test.ts
//  Teste 5  recursos manuais/máximo/clamp ... combat.test.ts + progression-frente-d.test.ts
//  Teste 6  vinculação 4 ok, 5ª recusada .... combat.test.ts (bindItem)
//  Teste 7  duas armas, integridades ........ combat.test.ts
//  Teste 8  consumível ...................... combat.test.ts (consume)
//  Teste 9  Aura/Ego não são item de loja ... entities-frente-c.test.ts
//  Teste 10 persistência formato/snapshot .... entities-frente-c.test.ts (snapshot antigo)
//           Relogar de verdade (sessão + banco) só no preview logado: aqui
//           serializamos/restauramos ficha, instâncias, estado de combate e
//           progressão pelos schemas reais e conferimos igualdade.
import { describe, expect, it } from "vitest";
import { actionSchema, combatStateSchema, itemSchema, type Item } from "./combat-model";
import { applySheetAction, bindItem, equipmentBonuses, skillBonus } from "./combat";
import { createItem, itemModels } from "./item-catalog";
import { emptySheet, normalizeResources, resourceTotals, sheetSchema, type Sheet } from "./rules";
import { emptyProgression, progressionSchema } from "./progression-model";
import { investmentSchema, planInvestment } from "./progression";
import { applyPointDelta } from "./progression-history";

function sheet(): Sheet {
  const s = emptySheet();
  s.race = "1"; // Elfos: AGI +1, INT +1
  s.heritage = "0";
  s.points = { FOR: 4, AGI: 4, VIG: 2, INT: 3, ESP: 3, COR: 0 };
  s.skills = ["Atletismo"];
  s.proficiencies = ["Armas Médias", "Armaduras Médias", "Escudos"];
  s.resources = { pv: 30, pe: 12, pk: 15 };
  s.progression = emptyProgression();
  return s;
}
function item(name: string, quality: Item["quality"] = "Ferro", material = ""): Item {
  const model = itemModels.find((m) => m.name === name);
  if (!model) throw new Error(name);
  return createItem(model, quality, material);
}
const act = (kind: string, extra: Record<string, unknown> = {}) =>
  actionSchema.parse({
    kind,
    sheetId: crypto.randomUUID(),
    requestId: crypto.randomUUID(),
    version: 1,
    ...extra,
  });

describe("Testes obrigatórios da especificação (1–10)", () => {
  it("Teste 1 — Mundana × Ferro: mesmo modelo, perfis/reduções próprios, material independente", () => {
    const mundana = item("Espada Longa", "Mundana");
    const ferro = item("Espada Longa", "Ferro");
    expect(mundana.model_id).toBe(ferro.model_id);
    expect(mundana.quality).toBe("Mundana");
    expect(ferro.quality).toBe("Ferro");
    // Reduções da Mundana: dado −1 passo, PV −10, DUR −15, RDE −1.
    expect(ferro.profile.damage).toBe("d10");
    expect(mundana.profile.damage).toBe("d8");
    expect([ferro.profile.pv, ferro.profile.dur, ferro.profile.rde]).toEqual([30, 40, 3]);
    expect([mundana.profile.pv, mundana.profile.dur, mundana.profile.rde]).toEqual([20, 25, 2]);
    // Só propriedades naturais ou com asterisco sobrevivem na Mundana.
    expect(mundana.profile.properties).toContain("Aparar");
    expect(mundana.profile.properties).not.toContain("Poderosa");
    expect(ferro.profile.properties).toContain("Poderosa");
    // Material é eixo separado da qualidade: mesma qualidade, materiais
    // distintos; mesmo material, qualidades distintas.
    const mundanaAco = item("Espada Longa", "Mundana", "Aço");
    const ferroAco = item("Espada Longa", "Ferro", "Aço");
    expect(mundanaAco.material).toBe("Aço");
    expect(ferroAco.material).toBe("Aço");
    expect(mundanaAco.quality).not.toBe(ferroAco.quality);
    expect(mundanaAco.profile.damage).toBe("d8");
    expect(ferroAco.profile.damage).toBe("d10");
    expect(item("Espada Longa").material).toBe("");
  });

  it("Teste 2 — ataque: acerto cobra 2 PE, dano com FOR, −1 DUR e histórico; erro sem desgaste", () => {
    const s = sheet();
    const sword = item("Espada Longa");
    sword.slot = "Mão direita";
    const pending = (hit: boolean) =>
      combatStateSchema.parse({
        pending: {
          itemId: sword.id,
          roll: hit ? 15 : 2,
          dice: [hit ? 15 : 2],
          bonus: 4,
          attribute: "FOR",
          hit,
          critical: false,
          activation: "",
          ammunitionId: "",
          cost: 2,
        },
      });
    const hit = applySheetAction(s, [sword], pending(true), act("confirm-attack"), false);
    expect(hit.sheet.resources?.pe).toBe(10); // 12 − 2 PE
    expect(hit.items[0]?.dur).toBe(39); // −1 DUR no acerto convencional
    expect(hit.details["attribute"]).toBe(4); // FOR no dano
    expect(Number(hit.details["damage"])).toBeGreaterThanOrEqual(7); // d10 + FOR 4
    expect(hit.label).toContain("Acerto");
    expect(hit.details["durCost"]).toBe(1);
    expect(hit.details["resourcesBefore"]).toEqual({ pv: 30, pe: 12, pk: 15 });
    expect(hit.details["resourcesAfter"]).toMatchObject({ pe: 10 });

    const miss = applySheetAction(s, [sword], pending(false), act("confirm-attack"), false);
    expect(miss.items[0]?.dur).toBe(40); // erro não desgasta
    expect(miss.details["durCost"]).toBe(0);
    expect(miss.label).toContain("Erro");
  });

  it("Teste 3 — equipar/desequipar armadura + escudo + acessório atualiza e remove a CA", () => {
    const s = sheet();
    const armor = item("Cota de Malha (M)");
    const shield = item("Heráldico (M)");
    const accessory = item("Proteção", "Mágica");
    armor.slot = "Armadura";
    shield.slot = "Mão esquerda";
    accessory.slot = "Anel esquerdo";
    accessory.bound = true;
    const state = combatStateSchema.parse({});
    s.equipmentEffects = equipmentBonuses(s, [armor, shield, accessory], state);
    const equippedCa = resourceTotals(s).ca;
    expect(equippedCa).toBe(20); // base 15 + armadura 2 + escudo 2 + acessório 1
    // Origens identificadas por item.
    const sources = (s.equipmentEffects ?? [])
      .filter((effect) => effect.stat === "ca")
      .map((effect) => effect.source);
    expect(sources).toEqual(
      expect.arrayContaining(["Cota de Malha (M)", "Heráldico (M)", "Proteção"]),
    );
    shield.slot = "";
    s.equipmentEffects = equipmentBonuses(s, [armor, shield, accessory], state);
    expect(resourceTotals(s).ca).toBe(equippedCa - 2);
    armor.slot = "";
    accessory.slot = "";
    s.equipmentEffects = equipmentBonuses(s, [armor, shield, accessory], state);
    expect(resourceTotals(s).ca).toBe(15); // só a base 10 + AGI 5
  });

  it("Teste 4 — perícia +3 → +6 (2 PT) → +9 (3 PT), sem pular grau, sem PT insuficiente", () => {
    const s = sheet();
    expect(skillBonus(s, "Atletismo").training).toBe(3);
    let balance = { pa: 0, pt: 5 }; // PT iniciais liberados na finalização
    const toExperiente = planInvestment(
      s,
      investmentSchema.parse({ kind: "skill", name: "Atletismo", target: 2 }),
    );
    expect(toExperiente.pt).toBe(2);
    balance = applyPointDelta(balance, { pa: 0, pt: -toExperiente.pt });
    s.progression = toExperiente.state;
    expect(skillBonus(s, "Atletismo").training).toBe(6); // substitui, não soma

    const toExpert = planInvestment(
      s,
      investmentSchema.parse({ kind: "skill", name: "Atletismo", target: 3 }),
    );
    expect(toExpert.pt).toBe(3);
    balance = applyPointDelta(balance, { pa: 0, pt: -toExpert.pt });
    s.progression = toExpert.state;
    expect(skillBonus(s, "Atletismo").training).toBe(9);
    expect(balance.pt).toBe(0);

    // Sem pular grau: Treinado não vai direto a Expert.
    expect(() =>
      planInvestment(
        sheet(),
        investmentSchema.parse({ kind: "skill", name: "Atletismo", target: 3 }),
      ),
    ).toThrow("próximo grau");
    // Sem gastar PT inexistente.
    expect(() => applyPointDelta({ pa: 0, pt: 1 }, { pa: 0, pt: -2 })).toThrow(
      "Pontos insuficientes",
    );
    // Nova perícia custa 1 PT (Destreinado → Treinado).
    expect(
      planInvestment(
        sheet(),
        investmentSchema.parse({ kind: "skill", name: "Medicina", target: 1 }),
      ).pt,
    ).toBe(1);
  });

  it("Teste 5 — recursos manuais; acessório sobe o máximo sem curar; desequipar faz clamp", () => {
    const s = sheet();
    const manual = applySheetAction(
      s,
      [],
      combatStateSchema.parse({}),
      act("resource", { resource: "pv", amount: -5, reason: "Dano da sessão" }),
      false,
    );
    expect(manual.sheet.resources?.pv).toBe(25);
    expect(manual.details).toMatchObject({ resource: "pv", before: 30, after: 25 });

    const amulet = item("Amuleto da Vitalidade", "Mágica");
    amulet.slot = "Pescoço";
    amulet.bound = true;
    s.equipmentEffects = equipmentBonuses(s, [amulet], combatStateSchema.parse({}));
    expect(resourceTotals(s).pv).toBe(50); // máximo 40 + 10
    expect(normalizeResources(s, false).resources?.pv).toBe(30); // não curou
    s.resources = { pv: 48, pe: 12, pk: 15 };
    amulet.slot = "";
    s.equipmentEffects = equipmentBonuses(s, [amulet], combatStateSchema.parse({}));
    expect(resourceTotals(s).pv).toBe(40);
    expect(normalizeResources(s, false).resources?.pv).toBe(40); // clamp
  });

  it("Teste 6 — vinculação: 4 acessórios ok, 5ª recusada com explicação", () => {
    const items = Array.from({ length: 5 }, () => item("Proteção", "Mágica"));
    let current = items;
    for (const accessory of items.slice(0, 4)) {
      // Vinculação exige 10 minutos (ação) e acessório mágico funcional.
      const bound = applySheetAction(
        sheet(),
        current,
        combatStateSchema.parse({}),
        act("bind", { itemId: accessory.id, minutes: 10 }),
        false,
      );
      current = bound.items;
    }
    expect(current.filter((i) => i.bound)).toHaveLength(4);
    const fifth = items[4];
    if (!fifth) throw new Error("missing");
    expect(() => bindItem(current, fifth.id)).toThrow("quatro");
    expect(() =>
      applySheetAction(
        sheet(),
        current,
        combatStateSchema.parse({}),
        act("bind", { itemId: fifth.id, minutes: 10 }),
        false,
      ),
    ).toThrow("Limite de quatro acessórios mágicos vinculados");
    expect(() =>
      applySheetAction(
        sheet(),
        items,
        combatStateSchema.parse({}),
        act("bind", { itemId: fifth.id, minutes: 5 }),
        false,
      ),
    ).toThrow("10 minutos");
  });

  it("Teste 7 — duas armas iguais têm instâncias e integridades separadas", () => {
    const a = item("Espada Longa");
    const b = item("Espada Longa");
    expect(a.id).not.toBe(b.id);
    expect(a.model_id).toBe(b.model_id);
    const damaged = applySheetAction(
      sheet(),
      [a, b],
      combatStateSchema.parse({}),
      act("damage-item", { itemId: a.id, amount: 20 }),
      false,
    );
    const [first, second] = damaged.items;
    expect(first?.dur).toBeLessThan(40);
    expect(second?.dur).toBe(40);
    expect(second?.pv).toBe(30);
  });

  it("Teste 8 — consumível desconta quantidade e recupera sem passar do máximo", () => {
    const s = sheet();
    s.resources = { pv: 39, pe: 12, pk: 15 }; // máximo de PV é 40
    const potion = item("Poção Vida Comum", "Mundana");
    potion.quantity = 2;
    const used = applySheetAction(
      s,
      [potion],
      combatStateSchema.parse({}),
      act("consume", { itemId: potion.id }),
      false,
    );
    expect(used.items[0]?.quantity).toBe(1);
    expect(used.sheet.resources?.pv).toBeGreaterThanOrEqual(39);
    expect(used.sheet.resources?.pv).toBeLessThanOrEqual(40);
    // Última unidade some do inventário ao consumir.
    const last = item("Poção Vida Comum", "Mundana");
    const emptied = applySheetAction(
      sheet(),
      [last],
      combatStateSchema.parse({}),
      act("consume", { itemId: last.id }),
      false,
    );
    expect(emptied.items).toHaveLength(0);
  });

  it("Teste 9 — Aura/Ego não funcionam como item comum de loja", () => {
    const auraModel = itemModels.find((model) => model.category === "Aura");
    if (!auraModel) throw new Error("modelo Aura ausente do catálogo");
    expect(() =>
      applySheetAction(
        sheet(),
        [],
        combatStateSchema.parse({}),
        act("add", { modelId: auraModel.id, quality: "Aura", amount: 1 }),
        false,
      ),
    ).toThrow("entidades conscientes");
    const swordModel = itemModels.find((model) => model.name === "Espada Longa");
    if (!swordModel) throw new Error("Espada Longa ausente");
    for (const quality of ["Aura", "Ego"] as const) {
      expect(() =>
        applySheetAction(
          sheet(),
          [],
          combatStateSchema.parse({}),
          act("add", { modelId: swordModel.id, quality, amount: 1 }),
          false,
        ),
      ).toThrow("nunca aquisição pelo catálogo/loja");
    }
    // Entidade vinculada não é removida/dividida como item comum.
    const entity = item("Espada Longa", "Mágica");
    entity.profile = { ...entity.profile, entityId: crypto.randomUUID(), entityKind: "aura" };
    expect(() =>
      applySheetAction(
        sheet(),
        [entity],
        combatStateSchema.parse({}),
        act("remove", { itemId: entity.id, amount: 1 }),
        false,
      ),
    ).toThrow("não é removida como item comum");
    entity.quantity = 2;
    expect(() =>
      applySheetAction(
        sheet(),
        [entity],
        combatStateSchema.parse({}),
        act("split", { itemId: entity.id, amount: 1 }),
        false,
      ),
    ).toThrow("não se divide");
  });

  it("Teste 10 — persistência de formato: serializar/restaurar ficha, instâncias e estado", () => {
    const s = sheet();
    const sword = item("Espada Longa");
    sword.slot = "Mão direita";
    sword.dur = 37;
    const amulet = item("Amuleto da Vitalidade", "Mágica");
    amulet.slot = "Pescoço";
    amulet.bound = true;
    const state = combatStateSchema.parse({
      initialized: true,
      inCombat: true,
      turn: 2,
      conditions: ["Lento"],
      bonuses: [{ source: "Bênção do mestre", stat: "pv", value: 5, group: "manual" }],
    });
    s.equipmentEffects = equipmentBonuses(s, [sword, amulet], state);
    if (s.progression) {
      s.progression.skills["Atletismo"] = 2;
      s.progression.proficiencies = ["Armas Leves"];
    }
    // Ida e volta pelo JSON (formato gravado em jsonb/colunas) + schemas reais.
    const restoredSheet = sheetSchema.parse(JSON.parse(JSON.stringify(s)));
    const restoredItems = [sword, amulet].map((i) =>
      itemSchema.parse(JSON.parse(JSON.stringify(i))),
    );
    const restoredState = combatStateSchema.parse(JSON.parse(JSON.stringify(state)));
    const restoredProgression = progressionSchema.parse(JSON.parse(JSON.stringify(s.progression)));
    expect(restoredSheet).toEqual(s);
    expect(restoredItems).toEqual([sword, amulet]);
    expect(restoredState).toEqual(state);
    expect(restoredProgression.skills["Atletismo"]).toBe(2);
    expect(resourceTotals(restoredSheet)).toEqual(resourceTotals(s));
    expect(skillBonus(restoredSheet, "Atletismo").training).toBe(6);
    // Snapshot antigo sem campos novos continua legível (defaults do schema).
    const legacyItem = itemSchema.parse({
      id: crypto.randomUUID(),
      model_id: sword.model_id,
      quality: "Ferro",
      quantity: 1,
      profile: {
        name: "Espada Longa",
        category: "Armas corpo a corpo",
        section: "9.5",
        description: "",
      },
      pv: 30,
      dur: 40,
    });
    expect(legacyItem.profile.custom).toBe(false);
    expect(legacyItem.profile.entityId).toBe("");
    // Relogar real (auth + RLS + RPC) fica para o preview logado.
  });
});

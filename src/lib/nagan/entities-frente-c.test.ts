import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { emptySheet } from "./rules";
import {
  actionSchema,
  combatStateSchema,
  itemSchema,
  profileSchema,
  type Item,
} from "./combat-model";
import { createItem, itemModels, modelProfile } from "./item-catalog";
import { applySheetAction } from "./combat";
import {
  createEntityInputSchema,
  customItemInputSchema,
  type CreateEntityInput,
} from "./entity-model";
import {
  adjustEntityIntegrity,
  applyEgoStage,
  applyEntityForm,
  bindEntity,
  buildCustomItemProfile,
  buildSpecialEntity,
  canCreateCustomItem,
  canManageEntities,
  canTransfer,
  customItemInstances,
  egoStageBonus,
  entityItemInstance,
  entityState,
  planTransfer,
  restEntity,
} from "./entities";

function sheet() {
  const s = emptySheet();
  s.race = "1";
  s.points = { FOR: 4, AGI: 4, VIG: 2, INT: 3, ESP: 3, COR: 0 };
  s.proficiencies = ["Armas Médias", "Armas Pesadas", "Escudos"];
  s.resources = { pv: 30, pe: 12, pk: 15 };
  return s;
}
const act = (kind: string, extra: Record<string, unknown> = {}) =>
  actionSchema.parse({
    kind,
    sheetId: crypto.randomUUID(),
    requestId: crypto.randomUUID(),
    version: 1,
    ...extra,
  });
const model = (name: string) => {
  const m = itemModels.find((x) => x.name === name);
  if (!m) throw new Error(name);
  return m;
};
const auraInput = (extra: Partial<CreateEntityInput> = {}) =>
  createEntityInputSchema.parse({
    kind: "aura",
    name: "Devoradora",
    personality: "Competitiva",
    memories: "Lembra do laboratório",
    goals: "Enfrentar adversários resistentes",
    weaponForm: "Espadão",
    baseModelId: model("Devoradora / Espadão").id,
    auraProperty: {
      name: "Devorar Defesas",
      category: "agressiva",
      effect:
        "1 PE + 3 PK antes de ataque convencional, 1/turno; acerto ignora 5 RD físico e +2d6 físico.",
      cost: "1 PE + 3 PK",
      frequency: "1/turno",
    },
    ...extra,
  });
const egoInput = (extra: Partial<CreateEntityInput> = {}) =>
  createEntityInputSchema.parse({
    kind: "ego",
    name: "Kage",
    personality: "Reservado",
    memories: "Manifestou-se na Torre",
    goals: "Proteger o portador",
    weaponForm: "Katana",
    humanForm: "Jovem de cabelos negros",
    heritage: "Sombras",
    intrinsicPower: "Corte do Vazio",
    className: "Arma de Ego",
    stage: "I",
    baseModelId: model("Katana").id,
    ...extra,
  });

describe("Frente C — Aura/Ego fora do fluxo comum (teste obrigatório 9)", () => {
  it("adicionar Aura pelo catálogo é recusado com explicação", () => {
    expect(() =>
      applySheetAction(
        sheet(),
        [],
        combatStateSchema.parse({}),
        act("add", { modelId: model("Devoradora / Espadão").id, quality: "Aura", amount: 1 }),
        false,
      ),
    ).toThrow(/entidades conscientes/);
  });
  it("qualidade Aura ou Ego em modelo comum é recusada", () => {
    for (const quality of ["Aura", "Ego"] as const)
      expect(() =>
        applySheetAction(
          sheet(),
          [],
          combatStateSchema.parse({}),
          act("add", { modelId: model("Espada Longa").id, quality, amount: 1 }),
          true,
        ),
      ).toThrow(/nunca aquisição pelo catálogo/);
  });
  it("instância de entidade não é removida nem dividida como item comum", () => {
    const entity = buildSpecialEntity(auraInput(), true);
    const item = entityItemInstance(entity);
    expect(() =>
      applySheetAction(
        sheet(),
        [item],
        combatStateSchema.parse({}),
        act("remove", { itemId: item.id, amount: 1 }),
        true,
      ),
    ).toThrow(/desvínculo/);
    expect(() =>
      applySheetAction(
        sheet(),
        [{ ...item, quantity: 2 }],
        combatStateSchema.parse({}),
        act("split", { itemId: item.id, amount: 1 }),
        true,
      ),
    ).toThrow(/única/);
  });
  it("snapshot antigo de perfil continua legível (defaults custom/entidade)", () => {
    const old = profileSchema.parse({
      name: "Espada Longa",
      category: "Armas corpo a corpo",
      section: "9.5",
      description: "",
    });
    expect(old.custom).toBe(false);
    expect(old.entityId).toBe("");
    const item = itemSchema.parse({
      id: crypto.randomUUID(),
      model_id: "x",
      quality: "Ferro",
      quantity: 1,
      profile: old,
      pv: 1,
      dur: 1,
    });
    expect(item.profile.entityKind).toBe("");
  });
});

describe("Frente C — cadastro de entidade pelo mestre", () => {
  it("jogador comum não cadastra Aura nem Ego; mestre cadastra", () => {
    expect(canManageEntities(false)).toBe(false);
    expect(() => buildSpecialEntity(auraInput(), false)).toThrow(/Apenas o mestre/);
    expect(() => buildSpecialEntity(egoInput(), false)).toThrow(/Apenas o mestre/);
    const aura = buildSpecialEntity(auraInput(), true);
    expect([aura.profile.pv, aura.profile.dur, aura.profile.rde]).toEqual([60, 80, 4]);
    expect(aura.auraProperty?.name).toBe("Devorar Defesas");
    expect(aura.personality).toBe("Competitiva");
    expect(aura.stage).toBeNull();
  });
  it("Aura exige exatamente uma Propriedade de Aura e respeita teto de 3 especiais", () => {
    expect(() => buildSpecialEntity(auraInput({ auraProperty: null }), true)).toThrow(
      /exatamente 1/,
    );
    const custom = auraInput({
      baseModelId: "",
      customPv: 40,
      customDur: 50,
      customRde: 3,
      customProperties: ["Poderosa", "Letal", "Veloz", "Ceifadora"],
    });
    expect(() => buildSpecialEntity(custom, true)).toThrow(/no máximo 3/);
    const ok = buildSpecialEntity(
      auraInput({
        baseModelId: "",
        customPv: 40,
        customDur: 50,
        customRde: 3,
        customProperties: ["Poderosa", "Aparar"],
      }),
      true,
    );
    expect(ok.profile.category).toBe("Aura");
    expect(ok.profile.entityKind).toBe("aura");
  });
  it("material fora dos 21 do livro é recusado no cadastro", () => {
    expect(() => buildSpecialEntity(auraInput({ material: "Vibranium" }), true)).toThrow(
      /fora do livro/,
    );
    expect(() => buildSpecialEntity(egoInput({ material: "Vibranium" }), true)).toThrow(
      /fora do livro/,
    );
  });
  it("Ego exige forma humana, Poder Intrínseco e modelo Ferro de arma/escudo", () => {
    expect(() => buildSpecialEntity(egoInput({ humanForm: "" }), true)).toThrow(/forma humana/);
    expect(() => buildSpecialEntity(egoInput({ intrinsicPower: "" }), true)).toThrow(
      /Poder Intrínseco/,
    );
    expect(() =>
      buildSpecialEntity(egoInput({ baseModelId: model("Devoradora / Espadão").id }), true),
    ).toThrow(/arma ou escudo/);
  });
});

describe("Frente C — Ego: estágios, integridade compartilhada e Colapso (9.11)", () => {
  it("bônus de estágio substituem (+10/+20/+1, +25/+40/+2, +50/+70/+3) sem somar", () => {
    expect(egoStageBonus).toEqual({
      I: { pv: 10, dur: 20, rde: 1 },
      II: { pv: 25, dur: 40, rde: 2 },
      III: { pv: 50, dur: 70, rde: 3 },
    });
    const ego = buildSpecialEntity(egoInput(), true);
    expect([ego.profile.pv, ego.profile.dur, ego.profile.rde]).toEqual([40, 55, 3]);
    const ii = applyEgoStage(ego, "II");
    expect([ii.profile.pv, ii.profile.dur, ii.profile.rde]).toEqual([55, 75, 4]);
    const iii = applyEgoStage(ii, "III");
    expect([iii.profile.pv, iii.profile.dur, iii.profile.rde]).toEqual([80, 105, 5]);
    const back = applyEgoStage(iii, "I");
    expect([back.profile.pv, back.profile.dur, back.profile.rde]).toEqual([40, 55, 3]);
  });
  it("ser Ego não aumenta o dano-base do modelo Ferro", () => {
    const base = modelProfile(model("Katana"), "Ferro");
    const ego = buildSpecialEntity(egoInput({ stage: "III" }), true);
    expect(ego.profile.damage).toBe(base.damage);
    expect(ego.profile.critical).toBe(base.critical);
    expect(ego.profile.properties).toEqual(base.properties);
  });
  it("trocar de forma e de portador não restaura integridade", () => {
    const ego = { ...buildSpecialEntity(egoInput(), true), pv: 17, dur: 20 };
    const human = applyEntityForm(ego, "humana");
    expect([human.pv, human.dur]).toEqual([17, 20]);
    const back = applyEntityForm(human, "arma");
    expect([back.pv, back.dur]).toEqual([17, 20]);
    const bearer = crypto.randomUUID();
    const bound = bindEntity(back, bearer);
    expect([bound.pv, bound.dur, bound.bearerSheetId]).toEqual([17, 20, bearer]);
    const unbound = bindEntity(bound, null);
    expect([unbound.pv, unbound.dur, unbound.bearerSheetId]).toEqual([17, 20, null]);
  });
  it("mudança de estágio preserva dano absoluto e não encerra Colapso", () => {
    const ego = { ...buildSpecialEntity(egoInput(), true), pv: 30, dur: 40 };
    const ii = applyEgoStage(ego, "II");
    expect([ii.pv, ii.dur]).toEqual([45, 60]);
    const collapsed = { ...ego, pv: 0, dur: 0 };
    expect(entityState(collapsed)).toBe("colapso");
    expect(applyEgoStage(collapsed, "III").pv).toBe(0);
    expect(() => applyEntityForm(collapsed, "humana")).toThrow(/Colapso não transmuta/);
  });
  it("Colapso bloqueia ataque; descanso breve metade da DUR, longo restaura e encerra", () => {
    const ego = { ...buildSpecialEntity(egoInput(), true), pv: 0, dur: 0 };
    const item = { ...entityItemInstance(ego), slot: "Mão direita" };
    expect(() =>
      applySheetAction(
        sheet(),
        [item],
        combatStateSchema.parse({}),
        act("attack", { itemId: item.id }),
        false,
      ),
    ).toThrow(/Colapso não ataca/);
    const short = restEntity(ego, "short");
    expect(short.dur).toBe(Math.floor(ego.profile.dur / 2));
    expect(short.pv).toBe(0);
    const long = restEntity(short, "long");
    expect([long.pv, long.dur]).toEqual([long.profile.pv, long.profile.dur]);
    expect(entityState(long)).toBe("ativa");
  });
  it("forma humana não ataca nem é empunhada convencionalmente", () => {
    const ego = applyEntityForm(buildSpecialEntity(egoInput(), true), "humana");
    const item = entityItemInstance(ego);
    expect(() =>
      applySheetAction(
        sheet(),
        [item],
        combatStateSchema.parse({}),
        act("equip", { itemId: item.id, slot: "Mão direita" }),
        false,
      ),
    ).toThrow(/forma humana/);
    expect(() =>
      applySheetAction(
        sheet(),
        [{ ...item, slot: "Mão direita" }],
        combatStateSchema.parse({}),
        act("attack", { itemId: item.id }),
        false,
      ),
    ).toThrow(/Forma humana/);
  });
  it("Aura a 0 PV: consciência extinta, sem reparo nem restauração manual", () => {
    const aura = { ...buildSpecialEntity(auraInput(), true), pv: 0, dur: 0 };
    expect(entityState(aura)).toBe("consciencia-extinta");
    expect(() => adjustEntityIntegrity(aura, 10, null)).toThrow(/extinta/);
    expect(() => restEntity(aura, "long")).toThrow(/não possui descanso/);
    const item = entityItemInstance(aura);
    expect(() =>
      applySheetAction(
        sheet(),
        [item],
        combatStateSchema.parse({}),
        act("repair", { itemId: item.id, tools: true, installation: true, minutes: 60 }),
        true,
      ),
    ).toThrow(/extinta/);
  });
});

describe("Frente C — Propriedade de Aura exige cooperação (9.10)", () => {
  const armedAura = () => {
    const aura = buildSpecialEntity(auraInput(), true);
    return { ...entityItemInstance(aura), slot: "Mão direita" };
  };
  it("sem cooperação confirmada, ativação é recusada sem registro", () => {
    const item = armedAura();
    expect(() =>
      applySheetAction(
        sheet(),
        [item],
        combatStateSchema.parse({}),
        act("aura-property", {
          itemId: item.id,
          cooperation: false,
          reason: "Ativo Devorar Defesas",
        }),
        false,
      ),
    ).toThrow(/cooperação da consciência/);
  });
  it("com cooperação e declaração, registra resolução manual com o mestre", () => {
    const item = armedAura();
    const result = applySheetAction(
      sheet(),
      [item],
      combatStateSchema.parse({}),
      act("aura-property", {
        itemId: item.id,
        cooperation: true,
        reason: "Declaro Devorar Defesas antes do ataque",
      }),
      false,
    );
    expect(result.label).toContain("Propriedade de Aura");
    expect(result.details["manual"]).toBe(true);
    expect(result.details["cooperation"]).toBe(true);
    // Sem cobrança automática inventada: recursos do portador intactos.
    expect(result.sheet.resources).toEqual({ pv: 30, pe: 12, pk: 15 });
  });
  it("sem empunhar, declaração é recusada", () => {
    const aura = buildSpecialEntity(auraInput(), true);
    const item = entityItemInstance(aura);
    expect(() =>
      applySheetAction(
        sheet(),
        [item],
        combatStateSchema.parse({}),
        act("aura-property", { itemId: item.id, cooperation: true, reason: "Ativo" }),
        false,
      ),
    ).toThrow(/Empunhe/);
  });
});

describe("Frente C — transferência entre personagens", () => {
  const origin = crypto.randomUUID();
  const dest = crypto.randomUUID();
  const owner = crypto.randomUUID();
  const sword = (): Item => {
    const item = createItem(model("Espada Longa"), "Ferro", "Aço");
    return { ...item, pv: 21, dur: 33, slot: "Mão direita" };
  };
  it("preserva PV/DUR/qualidade/material/propriedades e desequipa na mesma ação", () => {
    const item = sword();
    const plan = planTransfer({
      item,
      quantity: 1,
      originSheetId: origin,
      destSheetId: dest,
      actorId: owner,
      originOwnerId: owner,
      admin: false,
    });
    expect(plan.originItem).toBeNull();
    expect(plan.destItem.id).toBe(item.id);
    expect([
      plan.destItem.pv,
      plan.destItem.dur,
      plan.destItem.quality,
      plan.destItem.material,
    ]).toEqual([21, 33, "Ferro", "Aço"]);
    expect(plan.destItem.profile.properties).toEqual(item.profile.properties);
    expect(plan.destItem.slot).toBe("");
    expect(plan.unequipped).toBe(true);
  });
  it("acessório vinculado chega desvinculado", () => {
    const item = { ...createItem(model("Proteção"), "Mágica"), slot: "Anel esquerdo", bound: true };
    const plan = planTransfer({
      item,
      quantity: 1,
      originSheetId: origin,
      destSheetId: dest,
      actorId: owner,
      originOwnerId: owner,
      admin: false,
    });
    expect(plan.destItem.bound).toBe(false);
    expect(plan.unbound).toBe(true);
  });
  it("pilha parcial divide sem duplicar", () => {
    const item = { ...createItem(model("Flechas"), "Ferro"), quantity: 40 };
    const plan = planTransfer({
      item,
      quantity: 15,
      originSheetId: origin,
      destSheetId: dest,
      actorId: owner,
      originOwnerId: owner,
      admin: false,
    });
    expect(plan.originItem?.quantity).toBe(25);
    expect(plan.destItem.quantity).toBe(15);
    expect((plan.originItem?.quantity ?? 0) + plan.destItem.quantity).toBe(40);
    expect(plan.destItem.id).not.toBe(item.id);
    expect(() =>
      planTransfer({
        item,
        quantity: 41,
        originSheetId: origin,
        destSheetId: dest,
        actorId: owner,
        originOwnerId: owner,
        admin: false,
      }),
    ).toThrow(/Quantidade/);
  });
  it("permissão: dono da origem ou mestre; terceiro é recusado", () => {
    const item = sword();
    const stranger = crypto.randomUUID();
    expect(canTransfer(owner, owner, false)).toBe(true);
    expect(canTransfer(stranger, owner, true)).toBe(true);
    expect(canTransfer(stranger, owner, false)).toBe(false);
    expect(() =>
      planTransfer({
        item,
        quantity: 1,
        originSheetId: origin,
        destSheetId: dest,
        actorId: stranger,
        originOwnerId: owner,
        admin: false,
      }),
    ).toThrow(/dono da ficha de origem ou mestre/);
    expect(
      planTransfer({
        item,
        quantity: 1,
        originSheetId: origin,
        destSheetId: dest,
        actorId: stranger,
        originOwnerId: owner,
        admin: true,
      }).destItem.id,
    ).toBe(item.id);
  });
  it("entidade Aura/Ego e destino igual à origem são recusados", () => {
    const entityItem = entityItemInstance(buildSpecialEntity(egoInput(), true));
    expect(() =>
      planTransfer({
        item: entityItem,
        quantity: 1,
        originSheetId: origin,
        destSheetId: dest,
        actorId: owner,
        originOwnerId: owner,
        admin: true,
      }),
    ).toThrow(/não transferem como item comum/);
    expect(() =>
      planTransfer({
        item: sword(),
        quantity: 1,
        originSheetId: origin,
        destSheetId: origin,
        actorId: owner,
        originOwnerId: owner,
        admin: false,
      }),
    ).toThrow(/outro personagem/);
  });
});

describe("Frente C — item personalizado do Mestre", () => {
  const customInput = (extra: Record<string, unknown> = {}) =>
    customItemInputSchema.parse({
      name: "Lâmina do Eclipse",
      category: "Armas corpo a corpo",
      quality: "Mágica",
      material: "Ignarium",
      description: "Forjada pelo mestre da campanha.",
      damage: "d8",
      pv: 35,
      dur: 45,
      rde: 3,
      properties: ["Poderosa"],
      quantity: 1,
      ...extra,
    });
  it("jogador comum não cria; mestre cria marcado como customizado", () => {
    expect(canCreateCustomItem(false)).toBe(false);
    expect(() => buildCustomItemProfile(customInput(), false)).toThrow(/Apenas o mestre/);
    const profile = buildCustomItemProfile(customInput(), true);
    expect(profile.custom).toBe(true);
    expect(profile.section).toBe("Personalizado (Mestre)");
    const instances = customItemInstances(customInput(), profile, "custom-teste");
    expect(instances[0]?.model_id).toBe("custom-teste");
    expect(instances[0]?.profile.custom).toBe(true);
    expect([instances[0]?.pv, instances[0]?.dur]).toEqual([35, 45]);
  });
  it("valida qualidade, material dos 21 e tetos de propriedades da Frente B", () => {
    expect(() => buildCustomItemProfile(customInput({ quality: "Aura" }), true)).toThrow(
      /cadastro de entidade/,
    );
    expect(() => buildCustomItemProfile(customInput({ quality: "Ego" }), true)).toThrow(
      /cadastro de entidade/,
    );
    expect(() => buildCustomItemProfile(customInput({ category: "Aura" }), true)).toThrow(
      /entidade especial/,
    );
    expect(() => buildCustomItemProfile(customInput({ material: "Vibranium" }), true)).toThrow(
      /fora do livro/,
    );
    expect(() =>
      buildCustomItemProfile(customInput({ quality: "Ferro", material: "Ignarium" }), true),
    ).toThrow(/qualidade Mágica/);
    expect(() =>
      buildCustomItemProfile(customInput({ properties: ["Propriedade Inventada"] }), true),
    ).toThrow(/fora do catálogo/);
    // Ferro: no máximo 3 especiais e nenhuma sobrenatural.
    expect(() =>
      buildCustomItemProfile(
        customInput({
          quality: "Ferro",
          material: "Aço",
          properties: ["Poderosa", "Letal", "Veloz", "Ceifadora"],
        }),
        true,
      ),
    ).toThrow(/no máximo 3/);
    expect(() =>
      buildCustomItemProfile(
        customInput({ quality: "Ferro", material: "Aço", properties: ["Ígnea"] }),
        true,
      ),
    ).toThrow(/sobrenatural/);
  });
});

describe("Frente C — migração 0009 estrutural e idempotente", () => {
  const sql = readFileSync("drizzle/migrations/0009_aura_ego_transfer_custom_item.sql", "utf8");
  it("tabela de entidades com RLS, checks de tipo/estágio e escrita só service_role", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.player_special_entities");
    expect(sql).toContain("ALTER TABLE public.player_special_entities ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain('DROP POLICY IF EXISTS "visible bearer special entities"');
    expect(sql).toContain("kind IN ('aura','ego')");
    expect(sql).toContain("stage IN ('I','II','III')");
    expect(sql).toContain("GRANT SELECT ON public.player_special_entities TO authenticated");
    expect(sql).not.toMatch(
      /CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE)[^;]*player_special_entities/,
    );
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS custom boolean");
  });
  it("RPCs service-only com guardas de admin/dono repetidas no banco", () => {
    for (const fn of [
      "commit_special_entity",
      "commit_item_transfer",
      "commit_custom_item",
      "commit_player_sheet_action",
    ]) {
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION public.${fn}`);
      expect(sql).toMatch(
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM public,anon,authenticated`,
        ),
      );
      expect(sql).toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO service_role`),
      );
    }
    expect(sql).toContain("Cadastro de Aura/Ego é exclusivo do mestre");
    expect(sql).toContain("Transferência exige dono da ficha de origem ou mestre");
    expect(sql).toContain("Item personalizado é exclusivo do mestre");
  });
  it("transferência registra nos dois históricos e entidade não sai como item comum", () => {
    expect(sql).toContain("'transfer-out'");
    expect(sql).toContain("'transfer-in'");
    expect(sql).toContain("Aura/Ego não transferem como item comum");
    expect(sql).toContain("Entidade Aura/Ego vinculada não sai do inventário como item comum");
    expect(sql).toContain("UPDATE public.player_special_entities e SET pv=t.pv,dur=t.dur");
  });
  it("aditiva: sem apagar tabelas/dados e reaplicável (IF NOT EXISTS/ON CONFLICT)", () => {
    expect(sql).not.toMatch(
      /DROP TABLE|TRUNCATE|DELETE FROM public\.player_character_sheets|DELETE FROM public\.player_records/,
    );
    expect(sql).toContain("ON CONFLICT(id) DO NOTHING");
    expect(sql).toContain("ON CONFLICT(id) DO UPDATE");
    expect(sql).toContain("creation_request_id uuid UNIQUE");
  });
  it("journal e snapshot seguem o padrão existente", () => {
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: Array<{ idx: number; tag: string }>;
    };
    // Frente D acrescentou a 0010 depois: a 0009 segue no idx 9.
    expect(journal.entries[9]).toMatchObject({
      idx: 9,
      tag: "0009_aura_ego_transfer_custom_item",
    });
    const snap9 = JSON.parse(
      readFileSync("drizzle/migrations/meta/0009_snapshot.json", "utf8"),
    ) as { id: string; prevId: string };
    const snap8 = JSON.parse(
      readFileSync("drizzle/migrations/meta/0008_snapshot.json", "utf8"),
    ) as { id: string };
    expect(snap9.prevId).toBe(snap8.id);
    expect(snap9.id).not.toBe(snap8.id);
  });
});

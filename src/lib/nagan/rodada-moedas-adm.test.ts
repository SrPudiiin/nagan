import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { itemModels, materialModels, allCatalogModels, listedCatalogModels, creationCatalog, creationAvailability, modelProfile, findModel } from './item-catalog';
import { emptySheet, money, equipmentCostNr, validateSheet, permanent, resourceTotals, normalizeResources } from './rules';
import { totalNr, coinsFromNr, payCoins, priceToNr, formatCoins } from './money';
import { applySheetAction, migrateLegacy } from './combat';
import { actionSchema, combatStateSchema } from './combat-model';
import { applyAdminAttributes } from './admin.functions';
import { applyPointDelta } from './progression-history';

const byCategory = (models: typeof allCatalogModels) =>
  Object.fromEntries([...new Set(models.map((m) => m.category))].map((c) => [c, models.filter((m) => m.category === c).length]));

function sheetWithInventory(rows: { id: string; quantity: number }[]) {
  const sheet = emptySheet();
  sheet.inventory = rows;
  return sheet;
}
function action(overrides: Record<string, unknown>) {
  return actionSchema.parse({
    sheetId: crypto.randomUUID(),
    version: 1,
    requestId: crypto.randomUUID(),
    kind: 'add',
    ...overrides,
  });
}

describe('catálogo completo nas listas', () => {
  it('Aura/Ego fora do catálogo: 506 listados (515 internos − 9 Aura), sem truncamento', () => {
    expect(itemModels).toHaveLength(494);
    expect(materialModels).toHaveLength(21);
    expect(allCatalogModels).toHaveLength(515);
    expect(listedCatalogModels).toHaveLength(506);
    expect(creationCatalog).toHaveLength(506);
    expect(listedCatalogModels.some((m) => m.category === 'Aura' || m.quality === 'Aura' || m.quality === 'Ego')).toBe(false);
    expect(byCategory(listedCatalogModels)).toEqual({
      'Armas corpo a corpo': 42,
      'Armas à distância': 18,
      'Munições': 17,
      'Armaduras': 15,
      'Escudos': 11,
      'Equipamentos mágicos': 18,
      'Acessórios': 40,
      'Equipamentos gerais': 149,
      'Consumíveis': 91,
      'Componentes': 84,
      'Materiais': 21,
    });
  });

  it('compráveis na criação por categoria; Mágica/sem preço listados e sinalizados, Aura/Ego ausentes', () => {
    const purchasable = creationCatalog.filter((m) => creationAvailability(m).purchasable);
    expect(byCategory(purchasable)).toEqual({
      'Armas corpo a corpo': 42,
      'Armas à distância': 18,
      'Munições': 17,
      'Armaduras': 15,
      'Escudos': 11,
      'Acessórios': 13,
      'Equipamentos gerais': 114,
      'Consumíveis': 91,
      'Componentes': 84,
      'Materiais': 20,
    });
    expect(purchasable).toHaveLength(425);
    for (const model of creationCatalog.filter((m) => !creationAvailability(m).purchasable)) {
      expect(creationAvailability(model).reason.length).toBeGreaterThan(0);
    }
    const nucleo = findModel('9-4-material-nucleo-de-criatura');
    expect(nucleo && creationAvailability(nucleo).purchasable).toBe(false);
  });
});

describe('compra de criação sempre Mundana', () => {
  it('arma comprada pelo catálogo nasce Mundana com penalidades e preço Mundano', () => {
    const sword = itemModels.find((m) => m.name === 'Espada Longa')!;
    const availability = creationAvailability(sword);
    expect(availability.purchasable).toBe(true);
    const ferro = modelProfile(sword, 'Ferro');
    const mundana = modelProfile(sword, 'Mundana');
    expect(mundana.price).toBe(availability.priceSl);
    expect(mundana.pv).toBe(Math.max(5, ferro.pv - 10));
    expect(mundana.dur).toBe(Math.max(5, ferro.dur - 15));
    expect(mundana.rde).toBe(Math.max(0, ferro.rde - 1));
    const sheet = sheetWithInventory([{ id: sword.id, quantity: 1 }]);
    expect(equipmentCostNr(sheet)).toBe(availability.priceNr);
    const { items } = migrateLegacy(sheet);
    const created = items.find((i) => i.model_id === sword.id)!;
    expect(created.quality).toBe('Mundana');
    expect(created.profile).toEqual(mundana);
  });

  it('armadura e escudo Mundanos perdem CA/RD e estrutura', () => {
    for (const name of ['Cota de Malha (M)', 'Broquel (L)']) {
      const model = itemModels.find((m) => m.name === name)!;
      const ferro = modelProfile(model, 'Ferro');
      const mundana = modelProfile(model, 'Mundana');
      expect(mundana.ca).toBe(Math.max(0, ferro.ca - 1));
      expect(mundana.pv).toBe(Math.max(5, ferro.pv - 10));
      expect(mundana.dur).toBe(Math.max(5, ferro.dur - 15));
    }
  });

  it('conjunto básico gratuito entra como itens Mundanos reais', () => {
    const { items, unresolved } = migrateLegacy(sheetWithInventory([]));
    expect(items.length).toBeGreaterThanOrEqual(8);
    expect(items.every((i) => i.quality === 'Mundana')).toBe(true);
    expect(items.some((i) => i.profile.name === 'Mochila comum')).toBe(true);
    expect(unresolved.join(' ')).toContain('roupas comuns');
  });

  it('linha legada de ficha antiga não é convertida retroativamente', () => {
    const { items } = migrateLegacy(sheetWithInventory([{ id: 'sword', quantity: 1 }]));
    const created = items.find((i) => i.profile.name === 'Espada Longa')!;
    expect(created.quality).toBe('Ferro');
  });

  it('validação rejeita Aura/Mágica na compra e orçamento acima de 30 SL', () => {
    const aura = itemModels.find((m) => m.category === 'Aura')!;
    expect(validateSheet(sheetWithInventory([{ id: aura.id, quantity: 1 }])).join(' ')).toContain('entidade consciente');
    const expensive = creationCatalog.find((m) => (creationAvailability(m).priceNr ?? 0) > 3000)!;
    expect(validateSheet(sheetWithInventory([{ id: expensive.id, quantity: 1 }])).join(' ')).toContain('30 Sóis');
  });

  it('dinheiro inicial: 30 SL de orçamento + 5 SL, conversão até 10 SL', () => {
    expect(money(sheetWithInventory([])).cashNr).toBe(1500);
    const sword = itemModels.find((m) => m.name === 'Espada Longa')!;
    const spent = creationAvailability(sword).priceNr!;
    expect(money(sheetWithInventory([{ id: sword.id, quantity: 1 }])).cashNr)
      .toBe(500 + Math.min(1000, 3000 - spent));
  });
});

describe('moedas e carteira (9.17)', () => {
  it('conversões NR/LI/SL/LU', () => {
    expect(totalNr({ nr: 1, li: 1, sl: 1, lu: 1 })).toBe(10111);
    expect(coinsFromNr(10111)).toEqual({ nr: 1, li: 1, sl: 1, lu: 1 });
    expect(priceToNr(0.01)).toBe(1);
    expect(priceToNr(null)).toBeNull();
    expect(formatCoins({ nr: 0, li: 0, sl: 5, lu: 0 })).toBe('5 SL');
  });

  it('pagamento quebra moeda maior e devolve troco, sem saldo negativo', () => {
    expect(payCoins({ nr: 0, li: 0, sl: 1, lu: 0 }, 15)).toEqual({ nr: 5, li: 8, sl: 0, lu: 0 });
    expect(payCoins({ nr: 0, li: 0, sl: 0, lu: 1 }, 1)).toEqual({ nr: 9, li: 9, sl: 99, lu: 0 });
    expect(payCoins({ nr: 5, li: 1, sl: 0, lu: 0 }, 5)).toEqual({ nr: 0, li: 1, sl: 0, lu: 0 });
    expect(() => payCoins({ nr: 0, li: 0, sl: 1, lu: 0 }, 101)).toThrow('insuficiente');
  });

  it('comprar desconta da carteira; sem saldo não cria item', () => {
    const sheet = normalizeResources(emptySheet(), true);
    const potion = itemModels.find((m) => m.name === 'Poção Vida Comum')!;
    const priceNr = priceToNr(modelProfile(potion, 'Mundana').price)!;
    const wallet = coinsFromNr(priceNr + 37);
    const result = applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ modelId: potion.id, quality: 'Mundana', amount: 1, acquisition: 'buy' }),
      false, Date.now(), wallet);
    expect(totalNr(result.wallet!)).toBe(37);
    expect(result.moneyDeltaNr).toBe(-priceNr);
    expect(result.items).toHaveLength(1);
    expect(() => applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ modelId: potion.id, quality: 'Mundana', amount: 1, acquisition: 'buy' }),
      false, Date.now(), { nr: 0, li: 0, sl: 0, lu: 0 })).toThrow('insuficiente');
  });

  it('registrar sem compra exige origem; editar carteira exige motivo', () => {
    const sheet = normalizeResources(emptySheet(), true);
    const potion = itemModels.find((m) => m.name === 'Poção Vida Comum')!;
    expect(() => applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ modelId: potion.id, quality: 'Mundana', amount: 1, acquisition: 'grant', reason: '' }),
      false, Date.now(), coinsFromNr(500))).toThrow('exige motivo');
    const edited = applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ kind: 'money', coins: { nr: 3, li: 2, sl: 1, lu: 0 }, reason: 'recompensa da missão' }),
      false, Date.now(), coinsFromNr(500));
    expect(edited.wallet).toEqual({ nr: 3, li: 2, sl: 1, lu: 0 });
    expect(edited.moneyDeltaNr).toBe(totalNr({ nr: 3, li: 2, sl: 1, lu: 0 }) - 500);
    expect(edited.label).toContain('Carteira');
  });

  it('ADM registra sem compra e edita carteira SEM motivo; jogador continua exigindo', () => {
    const sheet = normalizeResources(emptySheet(), true);
    const potion = itemModels.find((m) => m.name === 'Poção Vida Comum')!;
    const granted = applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ modelId: potion.id, quality: 'Mundana', amount: 1, acquisition: 'grant', reason: '' }),
      true, Date.now(), coinsFromNr(500));
    expect(granted.items).toHaveLength(1);
    const edited = applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ kind: 'money', coins: { nr: 1, li: 0, sl: 0, lu: 0 }, reason: '' }),
      true, Date.now(), coinsFromNr(500));
    expect(edited.wallet).toEqual({ nr: 1, li: 0, sl: 0, lu: 0 });
    expect(() => applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ kind: 'money', coins: { nr: 1, li: 0, sl: 0, lu: 0 }, reason: '' }),
      false, Date.now(), coinsFromNr(500))).toThrow('exige motivo');
    const adjusted = applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ kind: 'resource', resource: 'pv', amount: -1, reason: '' }),
      true, Date.now(), coinsFromNr(500));
    expect(adjusted.sheet.resources?.pv).toBe((sheet.resources?.pv ?? 0) - 1);
    expect(() => applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ kind: 'resource', resource: 'pv', amount: -1, reason: '' }),
      false, Date.now(), coinsFromNr(500))).toThrow('motivo');
  });

  it('material comprado vira componente com material registrado', () => {
    const sheet = normalizeResources(emptySheet(), true);
    const iron = materialModels.find((m) => m.name === 'Ferro')!;
    const result = applySheetAction(sheet, [], combatStateSchema.parse({ initialized: true }),
      action({ modelId: iron.id, quality: 'Mundana', amount: 2, acquisition: 'buy' }),
      false, Date.now(), coinsFromNr(500));
    expect(result.items[0]?.material).toBe('Ferro');
    expect(result.items[0]?.profile.category).toBe('Componentes');
    expect(result.moneyDeltaNr).toBe(-60);
  });
});

describe('ADM: pontos, atributos e exclusão', () => {
  it('PT/PA nunca ficam negativos no ajuste', () => {
    expect(() => applyPointDelta({ pa: 1, pt: 0 }, { pa: -2, pt: 0 })).toThrow();
    expect(applyPointDelta({ pa: 1, pt: 2 }, { pa: 3, pt: -2 })).toEqual({ pa: 4, pt: 0 });
  });

  it('atributo permanente editado sem custo, teto 20 e recálculo sem curar', () => {
    const sheet = normalizeResources(emptySheet(), true);
    sheet.points = { FOR: 2, AGI: 2, VIG: 2, INT: 2, ESP: 2, COR: 2 };
    const before = resourceTotals(normalizeResources(sheet, true));
    const damaged = { ...normalizeResources(sheet, true), resources: { pv: 5, pe: 1, pk: 1 } };
    const updated = applyAdminAttributes(damaged, { FOR: 20, AGI: 2, VIG: 10, INT: 2, ESP: 2, COR: 2 });
    expect(permanent(updated, 'FOR')).toBe(20);
    expect(permanent(updated, 'VIG')).toBe(10);
    expect(resourceTotals(updated).pv).toBeGreaterThan(before.pv);
    expect(updated.resources?.pv).toBe(5);
    const reduced = applyAdminAttributes(
      { ...updated, resources: { pv: resourceTotals(updated).pv, pe: 1, pk: 1 } },
      { FOR: 20, AGI: 2, VIG: 0, INT: 2, ESP: 2, COR: 2 },
    );
    expect(reduced.resources?.pv).toBe(resourceTotals(reduced).pv);
    expect(() => applyAdminAttributes(sheet, { FOR: 21, AGI: 2, VIG: 2, INT: 2, ESP: 2, COR: 2 })).toThrow();
  });

  it('Ego não recebe atributos convencionais', () => {
    const sheet = emptySheet();
    sheet.race = '13';
    expect(() => applyAdminAttributes(sheet, { FOR: 1, AGI: 1, VIG: 1, INT: 1, ESP: 1, COR: 1 }))
      .toThrow('não possui atributos convencionais');
  });

  it('migração 0011: carteira, auditoria sobrevivente e RPCs só de admin/service', () => {
    const sql = readFileSync('drizzle/migrations/0011_wallet_and_admin_sheets.sql', 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.player_wallet');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.player_admin_audit');
    expect(sql).toContain("initial_state IN ('pending','granted','legacy_unverified')");
    expect(sql).toContain('admin_delete_sheet');
    expect(sql).toContain('DELETE FROM public.player_ranking WHERE record_id = s.record_id');
    expect(sql).toContain("role='admin' AND expires_at>now()");
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.admin_delete_sheet(uuid,uuid,text,text) TO service_role');
    expect(sql).toContain('Saldo insuficiente na carteira');
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE/i);
  });

  it('migração 0012: exclusão limpa notificações/histórico do ranking antes do participante', () => {
    const sql = readFileSync('drizzle/migrations/0012_admin_delete_ranking_history.sql', 'utf8');
    const notifications = sql.indexOf('DELETE FROM public.player_ranking_notifications');
    const history = sql.indexOf('DELETE FROM public.player_ranking_history');
    const participant = sql.indexOf('DELETE FROM public.player_ranking WHERE');
    expect(notifications).toBeGreaterThan(-1);
    expect(history).toBeGreaterThan(notifications);
    expect(participant).toBeGreaterThan(history);
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.player_admin_audit");
    expect(sql).toContain("_reason text DEFAULT ''");
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE/i);
  });
});

describe('pacotes e recursos genéricos', () => {
  it('munição convencional comprada nasce com a quantidade do pacote', () => {
    const arrows = itemModels.find((m) => m.name === 'Flechas')!;
    const { items } = migrateLegacy(sheetWithInventory([{ id: arrows.id, quantity: 2 }]));
    expect(items.find((i) => i.model_id === arrows.id)?.quantity).toBe(40);
  });
  it('CM e ingredientes genéricos dos kits viram instâncias reais', () => {
    const { items, unresolved } = migrateLegacy(sheetWithInventory([
      { id: 'cm', quantity: 1 }, { id: 'cm-advanced', quantity: 1 }, { id: 'ingredients', quantity: 1 },
    ]));
    expect(items.find((i) => i.profile.name.includes('CM comum'))?.quantity).toBe(10);
    expect(items.find((i) => i.profile.name.includes('CM avançado'))?.quantity).toBe(2);
    expect(items.find((i) => i.profile.name.includes('Ingrediente comum'))?.quantity).toBe(50);
    expect(unresolved.join(' ')).not.toContain('CM');
  });
});

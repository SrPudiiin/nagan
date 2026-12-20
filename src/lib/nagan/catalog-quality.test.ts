import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { emptySheet } from './rules';
import { actionSchema, combatStateSchema, type Item } from './combat-model';
import {
  catalog, itemModels, createItem, modelProfile, findModel, resolveModelId,
  equipmentProperties, strengtheningProperties, catalogMaterials,
  validateQualityLimits, countProperties, choosableProperties,
} from './item-catalog';
import { applySheetAction, upgradeProfile } from './combat';

const model = (name: string, category?: string) => {
  const found = itemModels.find((m) => m.name === name && (!category || m.category === category));
  if (!found) throw new Error(name);
  return found;
};
const act = (kind: string, extra: Record<string, unknown> = {}) =>
  actionSchema.parse({ kind, sheetId: crypto.randomUUID(), requestId: crypto.randomUUID(), version: 1, ...extra });
function sheet() {
  const s = emptySheet();
  s.points = { FOR: 4, AGI: 4, VIG: 2, INT: 4, ESP: 3, COR: 0 };
  s.proficiencies = ['Armas Médias', 'Escudos'];
  s.resources = { pv: 40, pe: 12, pk: 15 };
  s.skills = ['Ofício'];
  s.progression = { attributes: {}, skills: { 'Ofício': 2 }, proficiencies: [], abilities: [], classGrade: 0, egoStage: '' };
  return s;
}

describe('Fase 4 — IDs estáveis e contagens do livro', () => {
  it('bundle confere com o catálogo normalizado: 500 registros, categorias e variantes 9.13', () => {
    expect(catalog.catalogCounts.registrosLivro).toBe(500);
    expect(catalog.catalogCounts.itensLivro).toBe(490);
    expect(itemModels).toHaveLength(494); // 469 itens + 25 variantes Mundana/Ferro de 9.13
    const byCategory = Object.fromEntries(
      [...new Set(itemModels.map((m) => m.category))].map((c) => [c, itemModels.filter((m) => m.category === c).length]),
    );
    expect(byCategory).toEqual({
      'Armas corpo a corpo': 42, 'Armas à distância': 18, 'Munições': 17,
      'Armaduras': 15, 'Escudos': 11, 'Equipamentos mágicos': 18, 'Aura': 9,
      'Acessórios': 40, 'Equipamentos gerais': 149, 'Consumíveis': 91, 'Componentes': 84,
    });
    expect(catalog.catalogCounts.porCategoriaLivro.equipamento_geral).toBe(124);
    expect(new Set(itemModels.map((m) => m.id)).size).toBe(494);
    expect(itemModels.every((m) => m.legacyId && resolveModelId(m.legacyId) === m.id)).toBe(true);
  });

  it('nomes duplicados entre categorias são resolvidos pelo ID estável', () => {
    expect(model('Bastião (P)', 'Armaduras').id).toBe('9-7-armadura-bastiao-p');
    expect(model('Bastião (P)', 'Escudos').id).toBe('9-8-escudo-bastiao-p');
    const carpintarias = itemModels.filter((m) => m.name === 'Carpintaria').map((m) => m.id);
    expect(carpintarias).toContain('9-13-equipamento-geral-carpintaria-2');
    expect(new Set(carpintarias).size).toBe(carpintarias.length);
    const espiritual = itemModels.filter((m) => m.name === 'Espiritual').map((m) => m.id);
    expect(espiritual.sort()).toEqual(['9-14-consumivel-espiritual', '9-14-consumivel-espiritual-2']);
  });

  it('54 propriedades de equipamento separadas das 10 de fortalecimento', () => {
    expect(equipmentProperties).toHaveLength(54);
    expect(strengtheningProperties).toHaveLength(10);
    expect(equipmentProperties.every((p) => p.kind === 'equipamento')).toBe(true);
    expect(strengtheningProperties.every((p) => p.kind === 'fortalecimento' && p.section === '9.9')).toBe(true);
    const overlap = equipmentProperties.filter((p) => strengtheningProperties.some((s) => s.name === p.name));
    expect(overlap).toEqual([]);
  });

  it('instância antiga com ID antigo é preservada e remapeada no aprimoramento', () => {
    const sword = model('Espada Longa');
    const legacy: Item = { ...createItem(sword, 'Mundana'), model_id: sword.legacyId, pv: 15, dur: 20 };
    expect(findModel(sword.legacyId)?.id).toBe(sword.id);
    const upgraded = upgradeProfile(legacy, 'Ferro');
    expect(upgraded.id).toBe(legacy.id);
    expect(upgraded.model_id).toBe(sword.id);
    expect(upgraded.pv).toBe(25); // dano absoluto preservado
    expect(upgraded.dur).toBe(35);
  });

  it('add aceita ID antigo e grava o estável', () => {
    const sword = model('Espada Longa');
    const result = applySheetAction(sheet(), [], combatStateSchema.parse({}),
      act('add', { modelId: sword.legacyId, quality: 'Ferro', amount: 1, reason: 'loot registrado' }), false);
    expect(result.items[0]?.model_id).toBe(sword.id);
  });
});

describe('Fase 4 — limites de propriedades por qualidade', () => {
  it('aceita no teto e recusa acima (Mundana/Ferro/Mágica/Aura)', () => {
    expect(() => validateQualityLimits({ quality: 'Mundana', properties: ['Poderosa'] })).not.toThrow();
    expect(() => validateQualityLimits({ quality: 'Mundana', properties: ['Poderosa', 'Veloz'] })).toThrow('Mundana');
    expect(() => validateQualityLimits({ quality: 'Mundana', properties: ['Ígnea'] })).toThrow('sobrenatural');
    expect(() => validateQualityLimits({ quality: 'Ferro', properties: ['Poderosa', 'Veloz', 'Letal'] })).not.toThrow();
    expect(() => validateQualityLimits({ quality: 'Ferro', properties: ['Poderosa', 'Veloz', 'Letal', 'Brutal'] })).toThrow('Ferro');
    expect(() => validateQualityLimits({ quality: 'Ferro', properties: ['Vitalidade'] })).toThrow('sobrenatural');
    expect(() => validateQualityLimits({ quality: 'Mágica', properties: ['Poderosa', 'Veloz', 'Letal', 'Ígnea', 'Glacial'], compositionEffects: 2 })).not.toThrow();
    expect(() => validateQualityLimits({ quality: 'Mágica', properties: ['Ígnea', 'Glacial', 'Trovejante'] })).toThrow('Mágica');
    expect(() => validateQualityLimits({ quality: 'Mágica', properties: [], compositionEffects: 3 })).toThrow('material especial');
    expect(() => validateQualityLimits({ quality: 'Aura', properties: ['Poderosa'], auraProperty: 'X' })).not.toThrow();
    expect(() => validateQualityLimits({ quality: 'Aura', properties: [] })).toThrow('Propriedade de Aura');
    expect(() => validateQualityLimits({ quality: 'Ego', properties: ['Poderosa', 'Veloz', 'Letal', 'Brutal', 'Ígnea'] })).not.toThrow();
  });

  it('naturais e inerentes de escudo não ocupam espaço especial', () => {
    const shield = createItem(model('Heráldico (M)'), 'Ferro');
    expect(shield.profile.properties).toContain('Aparar');
    expect(shield.profile.properties).toContain('Guarda Total');
    expect(countProperties(shield.profile.properties, 'Escudos').special).toBeLessThanOrEqual(3);
    const armor = createItem(model('Bastião (P)', 'Armaduras'), 'Ferro');
    expect(countProperties(armor.profile.properties, 'Armaduras').special).toBe(3); // Incômoda é limitação natural
  });

  it('escolha de propriedades ao adicionar respeita perfil, categoria e teto', () => {
    const sword = model('Espada Longa'); // Aparar + Poderosa no modelo
    const magic = createItem(sword, 'Mágica', '', crypto.randomUUID(), ['Veloz', 'Ígnea', 'Glacial']);
    expect(magic.profile.properties).toEqual(expect.arrayContaining(['Veloz', 'Ígnea', 'Glacial']));
    expect(magic.profile.chosenProperties).toEqual(['Veloz', 'Ígnea', 'Glacial']);
    expect(() => createItem(sword, 'Mágica', '', crypto.randomUUID(), ['Veloz', 'Letal'])).toThrow('Mágica');
    expect(() => createItem(sword, 'Ferro', '', crypto.randomUUID(), ['Ígnea'])).toThrow();
    expect(() => createItem(sword, 'Mágica', '', crypto.randomUUID(), ['Poderosa'])).toThrow('já está no perfil');
    expect(() => createItem(sword, 'Mágica', '', crypto.randomUUID(), ['Inventada'])).toThrow('fora do catálogo');
    expect(() => createItem(sword, 'Mágica', '', crypto.randomUUID(), ['Flexível'])).toThrow('não é escolha válida');
    expect(choosableProperties(model('Poção Vida Comum'), 'Mundana')).toEqual([]);
  });

  it('aprimoramento respeita o teto novo e preserva dano e escolhas anteriores', () => {
    const mundane = createItem(model('Espada Longa'), 'Mundana');
    mundane.pv -= 5; mundane.dur -= 5;
    const ferro = upgradeProfile(mundane, 'Ferro', ['Veloz']);
    expect(ferro.profile.properties).toContain('Veloz');
    expect(ferro.pv).toBe(ferro.profile.pv - 5);
    expect(() => upgradeProfile(mundane, 'Ferro', ['Veloz', 'Letal'])).toThrow('Ferro');
    const magica = upgradeProfile(ferro, 'Mágica', ['Ígnea', 'Glacial']);
    expect(magica.profile.chosenProperties).toEqual(['Veloz', 'Ígnea', 'Glacial']);
    expect(() => upgradeProfile(ferro, 'Mágica', ['Ígnea', 'Glacial', 'Trovejante'])).toThrow('Mágica');
  });

  it('ação add/upgrade grava escolhas e recusa acima do teto sem cobrar', () => {
    const sword = model('Espada Longa');
    const added = applySheetAction(sheet(), [], combatStateSchema.parse({}),
      act('add', { modelId: sword.id, quality: 'Mágica', amount: 1, chosenProperties: ['Ígnea'], reason: 'recompensa do mestre' }), false);
    expect(added.items[0]?.profile.properties).toContain('Ígnea');
    expect(() => applySheetAction(sheet(), [], combatStateSchema.parse({}),
      act('add', { modelId: sword.id, quality: 'Mundana', amount: 1, chosenProperties: ['Ígnea'], reason: 'recompensa do mestre' }), false)).toThrow();
  });

  it('Aura do catálogo tem 1 Propriedade de Aura e perfil provisório 9.5 marcado', () => {
    const aura = createItem(model('Devoradora / Espadão'), 'Aura');
    expect(aura.profile.auraProperty).toContain('Devorar Defesas');
    expect(createItem(model('Espada Longa'), 'Ferro').profile.provisional).toBe(true);
  });
});

describe('Fase 4 — materiais do livro (9.4)', () => {
  it('21 materiais: 7 convencionais, 10 mágicos, 4 lendários; fora da lista é recusado', () => {
    expect(catalogMaterials).toHaveLength(21);
    expect(catalogMaterials.filter((m) => m.tier === 'convencional')).toHaveLength(7);
    expect(catalogMaterials.filter((m) => m.tier === 'mágico')).toHaveLength(10);
    expect(catalogMaterials.filter((m) => m.tier === 'lendário')).toHaveLength(4);
    expect(() => createItem(model('Espada Longa'), 'Ferro', 'Unobtainium')).toThrow('fora do livro');
    expect(() => applySheetAction(sheet(), [], combatStateSchema.parse({}),
      act('add', { modelId: model('Espada Longa').id, quality: 'Ferro', material: 'Plástico', amount: 1 }), false)).toThrow('fora do livro');
  });

  it('material mágico só concede efeito em Mágica/Aura; efeito mecânico aplicado, resto manual', () => {
    expect(() => createItem(model('Espada Longa'), 'Ferro', 'Ignarium')).toThrow('Mágica/Aura');
    const fiery = createItem(model('Espada Longa'), 'Mágica', 'Ignarium');
    expect(fiery.profile.properties).toContain('Ígnea');
    expect(fiery.profile.compositionEffects).toBe(1);
    const adamant = createItem(model('Martelo Grande'), 'Mágica', 'Adamantita');
    const base = createItem(model('Martelo Grande'), 'Mágica');
    expect([adamant.profile.pv - base.profile.pv, adamant.profile.dur - base.profile.dur, adamant.profile.rde - base.profile.rde]).toEqual([15, 10, 2]);
    const legendary = createItem(model('Espada Longa'), 'Mágica', 'Fragmento Celestial');
    expect(legendary.profile.materialManual).toBe(true);
    expect(legendary.profile.materialEffect).toContain('sobrenatural particular');
    const conventional = createItem(model('Espada Longa'), 'Ferro', 'Bronze');
    expect(conventional.profile.compositionEffects).toBe(0);
  });

  it('qualidade continua separada de material', () => {
    const item = createItem(model('Espada Longa'), 'Ferro', 'Aço');
    expect(item.quality).toBe('Ferro');
    expect(item.material).toBe('Aço');
    expect(modelProfile(model('Espada Longa'), 'Mundana').pv).toBe(20);
  });
});

describe('Fase 4 — migração 0008 (estrutura/seed, sem banco real)', () => {
  const sql = readFileSync('drizzle/migrations/0008_catalog_stable_ids_and_quality.sql', 'utf8');
  const seedRows = (table: string) => {
    let total = 0;
    for (const match of sql.matchAll(new RegExp(`INSERT INTO public\\.${table}\\([^)]*\\)[^;]*?\\$nagan\\$(.*?)\\$nagan\\$`, 'gs'))) {
      total += (JSON.parse(match[1] ?? '[]') as unknown[]).length;
    }
    return total;
  };

  it('seed idempotente com contagens do bundle', () => {
    expect(seedRows('player_item_id_map')).toBe(579);
    expect(seedRows('player_item_catalog')).toBe(494);
    expect(seedRows('player_item_properties')).toBe(64); // 54 equipamento + 10 fortalecimento (kind separa)
    expect(seedRows('player_item_materials')).toBe(21);
    expect(sql).toContain('ON CONFLICT(id) DO UPDATE');
    expect(sql).toContain('ON CONFLICT(legacy_id) DO UPDATE');
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE/);
  });

  it('remapeia instâncias, cria FK/CHECKs com guardas e RLS nas tabelas novas', () => {
    expect(sql).toContain('UPDATE public.player_item_instances i SET model_id=m.stable_id');
    expect(sql).toContain('player_item_instances_model_fk');
    expect(sql).toContain('REFERENCES public.player_item_catalog(id)');
    for (const check of ['quantity>=1', 'pv>=0 AND dur>=0', "quality IN ('Mundana','Ferro','Mágica','Aura','Ego')", 'slot IN (']) {
      expect(sql).toContain(check);
    }
    expect(sql).toContain('NOT VALID');
    expect(sql.match(/ENABLE ROW LEVEL SECURITY/g)).toHaveLength(2);
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.player_item_id_map');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.player_item_materials');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.commit_player_sheet_action');
  });

  it('journal registra a 0008 após a 0007', () => {
    const journal = JSON.parse(readFileSync('drizzle/migrations/meta/_journal.json', 'utf8')) as {
      entries: { idx: number; tag: string }[];
    };
    // Frente C acrescentou a 0009 depois: a 0008 segue no idx 8, após a 0007.
    expect(journal.entries[8]).toMatchObject({ idx: 8, tag: '0008_catalog_stable_ids_and_quality' });
    expect(journal.entries[7]?.tag).toContain('0007');
  });
});

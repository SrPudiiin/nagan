import { describe, it, expect, vi, afterEach } from 'vitest';
import { emptySheet, resourceTotals } from './rules';
import { combatStateSchema, actionSchema, itemSchema, type Item } from './combat-model';
import { itemModels, createItem } from './item-catalog';
import {
  applySheetAction, equipmentBonuses, equipItem, skillBonus, sumBonuses,
  propertyStatus, manualProperties, requirementStatus, hasProperty, applyItemFlags,
} from './combat';

// Frente A: arremessáveis, requisitos de FOR, grupos de acessórios,
// chave de escalada e automação das propriedades antes manuais.
function sheet() {
  const s = emptySheet();
  s.race = '1';
  s.points = { FOR: 4, AGI: 4, VIG: 2, INT: 3, ESP: 3, COR: 0 };
  s.proficiencies = ['Armas Médias', 'Armaduras Médias', 'Escudos'];
  s.resources = { pv: 30, pe: 12, pk: 15 };
  s.skills = ['Atletismo'];
  return s;
}
function item(name: string, quality: Item['quality'] = 'Ferro') {
  const m = itemModels.find((m) => m.name === name);
  if (!m) throw new Error(name);
  return createItem(m, quality);
}
const act = (kind: string, extra: Record<string, unknown> = {}) =>
  actionSchema.parse({ kind, sheetId: crypto.randomUUID(), requestId: crypto.randomUUID(), version: 1, ...extra });
const armed = (name: string, quality: Item['quality'] = 'Ferro') => {
  const i = item(name, quality);
  i.slot = 'Mão direita';
  return i;
};
const state = (extra: Record<string, unknown> = {}) => combatStateSchema.parse(extra);

describe('Frente A — armas arremessáveis (9.3/9.6)', () => {
  afterEach(() => vi.restoreAllMocks());
  const fixedDie = (v: number) =>
    vi.spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementation(((arr: Int32Array) => { arr.fill(v); return arr; }) as never);

  it('arremesso corpo a corpo usa AGI, sai da mão no acerto e só volta por recuperação declarada', () => {
    fixedDie(14); // d20=15; d6=3
    const s = sheet(); s.proficiencies.push('Arremesso');
    const dagger = armed('Adaga');
    const attack = applySheetAction(s, [dagger], state(), act('attack', { itemId: dagger.id, thrown: true, distance: 5, target: 5 }), false);
    expect(attack.state.pending?.attribute).toBe('AGI');
    expect(attack.items[0]?.slot).toBe('Mão direita'); // ainda na mão até confirmar
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['damage']).toBe(3 + 5); // dado + AGI
    expect(confirm.items[0]?.slot).toBe('');
    expect(confirm.items[0]?.thrown).toBe(true);
    expect(confirm.items[0]?.dur).toBe(dagger.profile.dur - 1);
    expect(confirm.sheet.resources?.pe).toBe(10);
    // Sem declarar acessível, não recupera; equipar direto também não.
    expect(() => applySheetAction(confirm.sheet, confirm.items, confirm.state, act('recover-thrown', { itemId: dagger.id }), false)).toThrow('acessível');
    expect(() => equipItem(confirm.sheet, confirm.items, dagger.id, 'Mão direita')).toThrow('recupere');
    const recovered = applySheetAction(confirm.sheet, confirm.items, confirm.state,
      act('recover-thrown', { itemId: dagger.id, adjacentTarget: true, slot: 'Mão direita' }), false);
    expect(recovered.items[0]?.thrown).toBe(false);
    expect(recovered.items[0]?.slot).toBe('Mão direita');
  });

  it('erro no arremesso também tira a arma da mão, sem desgaste convencional', () => {
    fixedDie(1); // d20=2
    const s = sheet(); s.proficiencies.push('Arremesso');
    const dagger = armed('Adaga');
    const attack = applySheetAction(s, [dagger], state(), act('attack', { itemId: dagger.id, thrown: true, distance: 5, target: 30 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['hit']).toBe(false);
    expect(confirm.items[0]?.thrown).toBe(true);
    expect(confirm.items[0]?.dur).toBe(dagger.profile.dur);
    expect(confirm.sheet.resources?.pe).toBe(10);
  });

  it('alcance de arremesso do perfil limita; sem Arremesso, −3 e sem propriedade especial', () => {
    const s = sheet();
    const knife = armed('Faca');
    expect(() => applySheetAction(s, [knife], state(), act('attack', { itemId: knife.id, thrown: true, distance: 7 }), false)).toThrow('alcance');
    const attack = applySheetAction(s, [knife], state(), act('attack', { itemId: knife.id, thrown: true, distance: 6, target: 5 }), false);
    expect(attack.details['proficiency']).toBe('Arremesso');
    expect(attack.state.pending?.bonus).toBe(5 - 3); // AGI −3 sem proficiência
  });

  it('arma à distância arremessável arremessa por padrão e Penetrante ignora 2 RD', () => {
    fixedDie(14); // d20=15; d4=3
    const s = sheet(); s.proficiencies.push('Arremesso');
    const dart = armed('Dardo');
    const attack = applySheetAction(s, [dart], state(), act('attack', { itemId: dart.id, distance: 8, target: 5 }), false);
    expect(attack.state.pending?.thrown).toBe(true);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['ignoreRD']).toBe(2);
    expect(confirm.items[0]?.thrown).toBe(true);
  });

  it('arremessada persiste sem migração: flag espelhada no combat_state sobrevive à linha do banco', () => {
    fixedDie(14);
    const s = sheet(); s.proficiencies.push('Arremesso');
    const dagger = armed('Adaga');
    const attack = applySheetAction(s, [dagger], state(), act('attack', { itemId: dagger.id, thrown: true, distance: 5, target: 5 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.state.thrownItems).toEqual([dagger.id]);
    // Linha de player_item_instances não tem thrown/occupied: só o combat_state guarda.
    const row = JSON.parse(JSON.stringify(confirm.items[0]));
    delete row.thrown; delete row.occupied;
    const reloadedState = combatStateSchema.parse(JSON.parse(JSON.stringify(confirm.state)));
    const reloaded = applyItemFlags([itemSchema.parse(row)], reloadedState);
    expect(reloaded[0]?.thrown).toBe(true);
    const recovered = applySheetAction(confirm.sheet, reloaded, reloadedState,
      act('recover-thrown', { itemId: dagger.id, adjacentTarget: true }), false);
    expect(recovered.items[0]?.thrown).toBe(false);
    expect(recovered.state.thrownItems).toEqual([]);
  });

  it('Retorno volta à mão livre no acerto e no erro', () => {
    fixedDie(14);
    const s = sheet(); s.proficiencies.push('Arremesso');
    const javelin = armed('Azagaia do Retorno', 'Mágica');
    expect(hasProperty(javelin, 'Retorno')).toBe(true);
    const attack = applySheetAction(s, [javelin], state(), act('attack', { itemId: javelin.id, distance: 10, target: 5 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['retorno']).toBe('mão livre');
    expect(confirm.items[0]?.slot).toBe('Mão direita');
    expect(confirm.items[0]?.thrown).toBe(false);
    const miss = applySheetAction(s, [javelin], state(), act('attack', { itemId: javelin.id, distance: 10, target: 40 }), false);
    const missConfirm = applySheetAction(miss.sheet, miss.items, miss.state, act('confirm-attack'), false);
    expect(missConfirm.details['hit']).toBe(false);
    expect(missConfirm.items[0]?.slot).toBe('Mão direita');
  });
});

describe('Frente A — requisitos de Força (9.7/9.8) e proficiência (9.3)', () => {
  afterEach(() => vi.restoreAllMocks());
  const fixedDie = (v: number) =>
    vi.spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementation(((arr: Int32Array) => { arr.fill(v); return arr; }) as never);

  it('armadura sem FOR: −2 acerto, −2 m uma vez, +1 PE movimento, sem propriedade benéfica', () => {
    const s = sheet(); s.points.FOR = 1;
    const armor = item('Armadura Completa (P)'); armor.slot = 'Armadura';
    const status = requirementStatus(s, armor);
    expect(status.strengthOk).toBe(false);
    expect(status.penalties.join(' ')).toContain('−2 no acerto');
    const effects = equipmentBonuses(s, [armor], state());
    expect(sumBonuses(effects, 'ca')).toBe(4); // CA da armadura permanece
    expect(sumBonuses(effects, 'movement')).toBe(-4); // MOV −2 do perfil −2 da penalidade (sem duplicar proficiência)
    const sword = armed('Espada Longa');
    const attack = applySheetAction(s, [armor, sword], state(), act('attack', { itemId: sword.id, target: 5 }), false);
    expect(attack.details['armorPenalty']).toBe(-2);
    expect(attack.state.pending?.bonus).toBe(1 - 2); // FOR 1 −2
    const move = applySheetAction(s, [armor], state({ inCombat: true }), act('move', { distance: 2 }), false);
    expect(move.details['peCost']).toBe(2); // 1 +1, sem duplicar
    // Amortecedora é propriedade benéfica: suspensa sem FOR.
    const hit = applySheetAction(s, [armor], state(), act('receive-damage', { amount: 10 }), false);
    expect(hit.details['cushion']).toBeNull();
    expect(hit.details['personalDamage']).toBe(10);
  });

  it('escudo sem FOR não concede CA, Defesa Total, Aparar nem pancada', () => {
    const s = sheet(); // FOR 4, Bastião exige 5
    const shieldItem = (() => {
      const m = itemModels.find((m) => m.name === 'Bastião (P)' && m.category === 'Escudos');
      if (!m) throw new Error('escudo Bastião');
      const created = createItem(m, 'Ferro');
      created.slot = 'Mão esquerda';
      return created;
    })();
    expect(shieldItem.profile.category).toBe('Escudos');
    const effects = equipmentBonuses(s, [shieldItem], state());
    expect(sumBonuses(effects, 'ca')).toBe(0);
    expect(requirementStatus(s, shieldItem).penalties.join(' ')).toContain('sem benefícios defensivos');
    expect(() => applySheetAction(s, [shieldItem], state({ inCombat: true }), act('defense', { itemId: shieldItem.id }), false)).toThrow('Defesa Total exige');
    expect(() => applySheetAction(s, [shieldItem], state(), act('parry', { itemId: shieldItem.id, target: 10 }), false)).toThrow('Aparar exige');
    expect(() => applySheetAction(s, [shieldItem], state(), act('attack', { itemId: shieldItem.id, target: 5 }), false)).toThrow('benefícios ofensivos');
    expect(s.resources?.pe).toBe(12); // nada cobrado nas recusas
  });

  it('Exótica sem proficiência: −3 e mecanismos especiais suspensos; com proficiência, valem', () => {
    fixedDie(14); // d20=15; d10=5
    const s = sheet(); s.proficiencies.push('Armas à Distância');
    const bow = armed('Arco composto');
    const arrows = item('Flechas'); arrows.quantity = 5;
    const attack = applySheetAction(s, [bow, arrows], state(), act('attack', { itemId: bow.id, ammunitionId: arrows.id, target: 5 }), false);
    expect(attack.state.pending?.bonus).toBe(5 - 3);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['ignoreRD']).toBe(0);
    expect(confirm.details['additional']).toBe(0);
    const trainedSheet = sheet(); trainedSheet.proficiencies.push('Armas Exóticas');
    const attack2 = applySheetAction(trainedSheet, [bow, arrows], state(), act('attack', { itemId: bow.id, ammunitionId: arrows.id, target: 5 }), false);
    const confirm2 = applySheetAction(attack2.sheet, attack2.items, attack2.state, act('confirm-attack'), false);
    expect(confirm2.details['ignoreRD']).toBe(2);
    expect(confirm2.details['additional']).toBe(2);
  });
});

describe('Frente A — acessórios por slot/tipo e escalada (9.12)', () => {
  afterEach(() => vi.restoreAllMocks());
  const fixedDie = (v: number) =>
    vi.spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementation(((arr: Int32Array) => { arr.fill(v); return arr; }) as never);

  it('acessório nasce no espaço físico certo, com integridade, e equipa nele', () => {
    const boots = item('Botas de Escalada');
    expect(boots.profile.slot).toBe('Pés');
    expect([boots.profile.pv, boots.profile.dur, boots.profile.rde]).toEqual([25, 40, 1]);
    expect(equipItem(sheet(), [boots], boots.id, 'Pés')[0]?.slot).toBe('Pés');
    const ring = item('Proteção', 'Mágica');
    expect(ring.profile.slot).toBe('Anel esquerdo');
    expect(equipItem(sheet(), [ring], ring.id, 'Anel direito')[0]?.slot).toBe('Anel direito');
  });

  it('grupo por tipo: equivalentes não somam, distintos somam, armadura+escudo+acessório somam', () => {
    const s = sheet();
    const amulet = item('Amuleto da Vitalidade', 'Mágica'); amulet.slot = 'Pescoço'; amulet.bound = true;
    const ring = item('Vitalidade', 'Mágica'); ring.slot = 'Anel esquerdo'; ring.bound = true;
    const necklace = item('Colar Espiritual', 'Mágica'); necklace.slot = 'Pescoço'; necklace.bound = true;
    let effects = equipmentBonuses(s, [amulet, ring], state());
    expect(sumBonuses(effects, 'pv')).toBe(10); // duas Vitalidades não somam
    expect(effects.find((b) => b.stat === 'pv')?.group).toBe('accessory:pv');
    effects = equipmentBonuses(s, [amulet, necklace], state());
    expect(sumBonuses(effects, 'pv')).toBe(10);
    expect(sumBonuses(effects, 'pk')).toBe(10); // bônus distinto coexiste
    const armor = item('Cota de Malha (M)'); armor.slot = 'Armadura';
    const shield = item('Heráldico (M)'); shield.slot = 'Mão esquerda';
    const protection = item('Proteção', 'Mágica'); protection.slot = 'Anel esquerdo'; protection.bound = true;
    const protection2 = item('Proteção', 'Mágica'); protection2.slot = 'Anel direito'; protection2.bound = true;
    effects = equipmentBonuses(s, [armor, shield, protection, protection2], state());
    expect(sumBonuses(effects, 'ca')).toBe(2 + 2 + 1); // dois +CA de acessório: maior prevalece
    // Snapshot antigo com grupo único 'accessory' é normalizado por tipo.
    const legacy = item('Amuleto da Vitalidade', 'Mágica');
    legacy.slot = 'Pescoço'; legacy.bound = true;
    legacy.profile.bonuses = [{ source: legacy.profile.name, stat: 'pv', value: 10, group: 'accessory' }];
    effects = equipmentBonuses(s, [legacy, ring], state());
    expect(sumBonuses(effects, 'pv')).toBe(10);
  });

  it('chave skill:Atletismo:escalada tem produtor e consumidor contextual', () => {
    fixedDie(9); // d20=10
    const s = sheet();
    const boots = item('Botas de Escalada'); boots.slot = 'Pés';
    s.equipmentEffects = equipmentBonuses(s, [boots], state());
    expect(skillBonus(s, 'Atletismo').extra).toBe(0);
    expect(skillBonus(s, 'Atletismo', 'escalada').extra).toBe(2);
    const roll = applySheetAction(s, [boots], state(), act('roll', { label: 'Atletismo', context: 'escalada', target: 15 }), false);
    expect(roll.details['extra']).toBe(2);
    expect(roll.details['total']).toBe(10 + 4 + 3 + 2);
  });

  it('Silenciosa e Incômoda valem só em movimento; maior bônus equivalente prevalece', () => {
    const s = sheet();
    const armor = item('Couro (L)'); armor.slot = 'Armadura';
    const boots = item('Botas Silenciosas'); boots.slot = 'Pés';
    s.equipmentEffects = equipmentBonuses(s, [armor, boots], state());
    expect(skillBonus(s, 'Furtividade').extra).toBe(0);
    expect(skillBonus(s, 'Furtividade', 'movimento').extra).toBe(2); // não +4
    const scaly = item('Escamas (M)'); scaly.slot = 'Armadura';
    s.equipmentEffects = equipmentBonuses(s, [scaly], state());
    expect(skillBonus(s, 'Furtividade', 'movimento').extra).toBe(-2);
  });
});

describe('Frente A — propriedades táticas e ataques extras', () => {
  afterEach(() => vi.restoreAllMocks());
  const fixedDie = (v: number) =>
    vi.spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementation(((arr: Int32Array) => { arr.fill(v); return arr; }) as never);

  it('Leve ocupa uma mão; Versátil com duas mãos usa o dado indicado (Mundana reduz)', () => {
    fixedDie(11); // d20=12; d12=12
    const s = sheet();
    const dagger = armed('Adaga');
    const shield = item('Broquel (L)'); shield.slot = 'Mão esquerda';
    expect(equipItem(s, [dagger], dagger.id, 'Mão direita')[0]?.slot).toBe('Mão direita');
    const sword = armed('Espada Longa');
    expect(() => applySheetAction(s, [sword, shield], state(), act('attack', { itemId: sword.id, versatileTwoHands: true, target: 5 }), false)).toThrow('outra mão livre');
    const attack = applySheetAction(s, [sword], state(), act('attack', { itemId: sword.id, versatileTwoHands: true, target: 5 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['damage']).toBe(12 + 4 + 2); // d12 + FOR + Poderosa
    expect(item('Espada Longa', 'Mundana').profile.versatileDamage).toBe('d10');
  });

  it('Ocultável rola Ladinagem +3 contra CD, sem custo', () => {
    fixedDie(9); // d20=10; AGI 5 + treino 0 + 3 = 18
    const s = sheet();
    const knife = item('Faca');
    const roll = applySheetAction(s, [knife], state(), act('property', { itemId: knife.id, activation: 'Ocultável', target: 15 }), false);
    expect(roll.details['success']).toBe(true);
    expect(roll.details['bonus']).toBe(3);
    expect(roll.sheet.resources?.pe).toBe(12);
    knife.slot = 'Mão direita';
    expect(() => applySheetAction(s, [knife], state(), act('property', { itemId: knife.id, activation: 'Ocultável', target: 15 }), false)).toThrow('Desequipe');
  });

  it('Ceifadora abre ataque extra de 1 PE após acerto, sem encadear', () => {
    fixedDie(14); // d20=15; d8=7
    const s = sheet();
    const scimitar = armed('Cimitarra');
    const attack = applySheetAction(s, [scimitar], state(), act('attack', { itemId: scimitar.id, target: 5 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['followUpAvailable']).toBe('Ceifadora');
    expect(() => applySheetAction(confirm.sheet, confirm.items, confirm.state,
      act('attack', { itemId: scimitar.id, activation: 'Ceifadora', followUp: true, target: 5 }), false)).toThrow('adjacente');
    const extra = applySheetAction(confirm.sheet, confirm.items, confirm.state,
      act('attack', { itemId: scimitar.id, activation: 'Ceifadora', followUp: true, adjacentTarget: true, target: 5 }), false);
    expect(extra.state.pending?.cost).toBe(1);
    const extraConfirm = applySheetAction(extra.sheet, extra.items, extra.state, act('confirm-attack'), false);
    expect(extraConfirm.details['damage']).toBe(7 + 4);
    expect(extraConfirm.details['followUpAvailable']).toBeNull();
    expect(extraConfirm.sheet.resources?.pe).toBe(12 - 2 - 1);
  });

  it('Impactante cobra 1 PE só no acerto e empurra 2 m no oposto; erro não cobra o extra', () => {
    fixedDie(14);
    const s = sheet(); s.proficiencies.push('Armas Leves');
    const mace = armed('Maça leve');
    expect(() => applySheetAction(s, [mace], state(), act('attack', { itemId: mace.id, activation: 'Impactante', target: 5 }), false)).toThrow('FOR do alvo');
    const attack = applySheetAction(s, [mace], state(), act('attack', { itemId: mace.id, activation: 'Impactante', targetStrength: 0, target: 5 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.sheet.resources?.pe).toBe(12 - 2 - 1);
    expect((confirm.details['impactante'] as { pushMeters: number }).pushMeters).toBe(2);
    const miss = applySheetAction(s, [mace], state(), act('attack', { itemId: mace.id, activation: 'Impactante', targetStrength: 0, target: 40 }), false);
    const missConfirm = applySheetAction(miss.sheet, miss.items, miss.state, act('confirm-attack'), false);
    expect(missConfirm.sheet.resources?.pe).toBe(12 - 2);
    expect(missConfirm.details['impactante']).toBeUndefined();
  });

  it('Gancho puxa 2 m contra AGI do defensor e exige limite de tamanho declarado', () => {
    fixedDie(14);
    const s = sheet();
    const trident = armed('Tridente');
    expect(() => applySheetAction(s, [trident], state(), act('attack',
      { itemId: trident.id, activation: 'Gancho', defenderAttribute: 'AGI', targetAgility: 0, target: 5 }), false)).toThrow('tamanho');
    const attack = applySheetAction(s, [trident], state(), act('attack',
      { itemId: trident.id, activation: 'Gancho', defenderAttribute: 'AGI', targetAgility: 0, sizeCompatible: true, target: 5 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect((confirm.details['gancho'] as { pullMeters: number }).pullMeters).toBe(2);
    expect(confirm.sheet.resources?.pe).toBe(9);
  });

  it('Enredante corpo a corpo: 3 PE, oposto AGI/AGI, Preso e arma ocupada até liberar', () => {
    fixedDie(14);
    const s = sheet(); s.proficiencies.push('Armas Exóticas');
    const chain = armed('Corrente de combate');
    const attack = applySheetAction(s, [chain], state(), act('attack', { itemId: chain.id, activation: 'Enredante', targetAgility: 0 }), false);
    expect(attack.state.pending?.cost).toBe(3);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['condition']).toBe('Preso');
    expect(confirm.details['damage']).toBe(0);
    expect(confirm.items[0]?.occupied).toBe(true);
    expect(confirm.sheet.resources?.pe).toBe(9);
    expect(() => applySheetAction(confirm.sheet, confirm.items, confirm.state, act('attack', { itemId: chain.id }), false)).toThrow('ocupada');
    const released = applySheetAction(confirm.sheet, confirm.items, confirm.state, act('release', { itemId: chain.id, reason: 'alvo escapou' }), false);
    expect(released.items[0]?.occupied).toBe(false);
  });

  it('Enredante arremessada (Boleadeira) deixa a arma arremessada, não ocupada', () => {
    fixedDie(14);
    const s = sheet(); s.proficiencies.push('Arremesso');
    const bolas = armed('Boleadeira');
    const attack = applySheetAction(s, [bolas], state(), act('attack', { itemId: bolas.id, activation: 'Enredante', targetAgility: 0, distance: 6 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['condition']).toBe('Preso');
    expect(confirm.items[0]?.thrown).toBe(true);
    expect(confirm.items[0]?.occupied).toBe(false);
  });

  it('Desequilibrante e Desarmante somam +2 nas manobras do livro', () => {
    fixedDie(14);
    const s = sheet();
    const staff = armed('Bastão de combate');
    const trip = applySheetAction(s, [staff], state(), act('maneuver', { itemId: staff.id, label: 'Desequilibrar', targetAgility: 0 }), false);
    expect(trip.details['success']).toBe(true);
    expect(trip.details['condition']).toBe('Desequilibrado');
    expect(trip.sheet.resources?.pe).toBe(10);
    s.proficiencies.push('Armas Leves');
    const sai = armed('Sai');
    const disarm = applySheetAction(s, [sai], state(), act('maneuver', { itemId: sai.id, label: 'Desarmar', defenderAttribute: 'FOR', targetStrength: 0 }), false);
    expect(disarm.details['success']).toBe(true);
    expect(disarm.sheet.resources?.pe).toBe(9);
  });

  it('Disparo Rápido: segundo disparo de 1 PE com −2 após o ataque convencional', () => {
    fixedDie(14); // d20=15; d6=3
    const s = sheet(); s.proficiencies.push('Armas à Distância');
    const bow = armed('Arco curto');
    const arrows = item('Flechas'); arrows.quantity = 5;
    const attack = applySheetAction(s, [bow, arrows], state(), act('attack', { itemId: bow.id, ammunitionId: arrows.id, target: 40 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['hit']).toBe(false);
    expect(confirm.details['followUpAvailable']).toBe('Disparo Rápido');
    const extra = applySheetAction(confirm.sheet, confirm.items, confirm.state,
      act('attack', { itemId: bow.id, ammunitionId: arrows.id, activation: 'Disparo Rápido', followUp: true, target: 5 }), false);
    expect(extra.state.pending?.cost).toBe(1);
    expect(extra.state.pending?.bonus).toBe(5 - 2);
    const extraConfirm = applySheetAction(extra.sheet, extra.items, extra.state, act('confirm-attack'), false);
    expect(extraConfirm.items.find((i) => i.id === arrows.id)?.quantity).toBe(3);
    expect(extraConfirm.sheet.resources?.pe).toBe(12 - 2 - 1);
  });

  it('Transfixante: novo acerto só com dados-base, mesma munição e mesmo desgaste', () => {
    fixedDie(14); // d20=15; d10=5
    const s = sheet(); s.proficiencies.push('Armas à Distância');
    const bow = armed('Arco longo');
    const arrows = item('Flechas'); arrows.quantity = 5;
    const attack = applySheetAction(s, [bow, arrows], state(), act('attack', { itemId: bow.id, ammunitionId: arrows.id, target: 5 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['followUpAvailable']).toBe('Transfixante');
    const extra = applySheetAction(confirm.sheet, confirm.items, confirm.state,
      act('attack', { itemId: bow.id, activation: 'Transfixante', followUp: true, adjacentTarget: true, target: 5 }), false);
    const extraConfirm = applySheetAction(extra.sheet, extra.items, extra.state, act('confirm-attack'), false);
    expect(extraConfirm.details['damage']).toBe(5); // só o dado-base, sem AGI
    expect(extraConfirm.items.find((i) => i.id === arrows.id)?.quantity).toBe(4); // mesma munição
    expect(extraConfirm.items.find((i) => i.id === bow.id)?.dur).toBe(bow.profile.dur - 2); // desgaste nos dois acertos
    expect(extraConfirm.sheet.resources?.pe).toBe(12 - 2 - 1);
  });
});

describe('Frente A — propriedades defensivas e de armadura', () => {
  afterEach(() => vi.restoreAllMocks());
  const fixedDie = (v: number) =>
    vi.spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementation(((arr: Int32Array) => { arr.fill(v); return arr; }) as never);

  it('Interposição usa a CA do portador e o escudo recebe o dano no acerto', () => {
    const s = sheet();
    const shield = item('Heráldico (M)'); shield.slot = 'Mão esquerda';
    const result = applySheetAction(s, [shield], state(), act('property',
      { itemId: shield.id, activation: 'Interposição', adjacentTarget: true, target: 20, amount: 10 }), false);
    expect(result.details['ca']).toBe(10 + 5 + 2);
    expect(result.details['hit']).toBe(true);
    expect(result.details['structural']).toBe(10 - 3);
    expect(result.items[0]?.dur).toBe(65 - 7);
    expect(result.sheet.resources?.pe).toBe(9);
    expect(result.state.reaction).toBe(false);
    const miss = applySheetAction(s, [shield], state(), act('property',
      { itemId: shield.id, activation: 'Interposição', adjacentTarget: true, target: 10, amount: 10 }), false);
    expect(miss.details['hit']).toBe(false);
    expect(miss.items[0]?.dur).toBe(65);
  });

  it('Baluarte registra +2 CA a aliados atrás do escudo durante Defesa Total', () => {
    const s = sheet();
    const shield = item('Torre (P)'); shield.slot = 'Mão esquerda';
    const defense = applySheetAction(s, [shield], state({ inCombat: true }), act('defense', { itemId: shield.id }), false);
    expect((defense.details['baluarte'] as { caBonus: number }).caBonus).toBe(2);
  });

  it('Ancorada soma +2 ao oposto de resistência; Flexível escapa por 2 PE', () => {
    fixedDie(14);
    const s = sheet();
    const shield = item('Heráldico (M)'); shield.slot = 'Mão esquerda';
    shield.profile.properties.push('Ancorada');
    const resist = applySheetAction(s, [shield], state(), act('property',
      { itemId: shield.id, activation: 'Ancorada', attribute: 'FOR', targetModifier: 0 }), false);
    expect(resist.details['success']).toBe(true);
    const armor = item('Couro (L)'); armor.slot = 'Armadura';
    const escape = applySheetAction(s, [armor], state({ conditions: ['Agarrado'] }), act('property',
      { itemId: armor.id, activation: 'Flexível', attribute: 'AGI', targetModifier: 0 }), false);
    expect(escape.details['success']).toBe(true);
    expect(escape.state.conditions).toEqual([]);
    expect(escape.sheet.resources?.pe).toBe(10);
  });

  it('Articulada: primeiro movimento do combate gratuito; mover encerra Fortificação', () => {
    const s = sheet();
    s.proficiencies.push('Armaduras Leves');
    const armor = item('Vestimenta Marcial (L)'); armor.slot = 'Armadura';
    const move = applySheetAction(s, [armor], state({ inCombat: true }), act('move', { distance: 3 }), false);
    expect(move.details['peCost']).toBe(0);
    expect(move.details['articulada']).toBe(true);
    const again = applySheetAction(move.sheet, move.items, move.state, act('move', { distance: 3 }), false);
    expect(again.details['peCost']).toBe(1);
    expect(() => applySheetAction(s, [armor], state({ inCombat: true }), act('move', { distance: 99 }), false)).toThrow('deslocamento');
    const shield = item('Pavês (P)'); shield.slot = 'Mão esquerda';
    const fortified = applySheetAction(s, [shield], state({ inCombat: true }), act('property', { itemId: shield.id, activation: 'Fortificação' }), false);
    expect(fortified.sheet.resources?.pe).toBe(10);
    expect(sumBonuses(equipmentBonuses(fortified.sheet, fortified.items, fortified.state), 'caRanged')).toBe(2);
    const moved = applySheetAction(fortified.sheet, fortified.items, fortified.state, act('move', { distance: 2 }), false);
    expect(moved.state.fortified).toBe('');
    expect(moved.details['fortificationEnded']).toBe(true);
  });

  it('Espinhosa rola 1d6 perfurante uma vez por rodada', () => {
    fixedDie(14); // 1d6=3
    const s = sheet();
    const armor = item('Espinhosa (P)'); armor.slot = 'Armadura';
    const result = applySheetAction(s, [armor], state(), act('property', { itemId: armor.id, activation: 'Espinhosa', adjacentTarget: true }), false);
    expect(result.details['damage']).toBe(3);
    expect(result.details['damageType']).toBe('perfurante');
    expect(() => applySheetAction(result.sheet, result.items, result.state,
      act('property', { itemId: armor.id, activation: 'Espinhosa', adjacentTarget: true }), false)).toThrow('rodada');
  });

  it('Repulsora empurra 3 m em vez do contra-ataque; Retaliação soma 1d6 ao contra-ataque', () => {
    fixedDie(14);
    const s = sheet();
    const buckler = item('Broquel (L)'); buckler.slot = 'Mão esquerda';
    const parry = applySheetAction(s, [buckler], state(), act('parry', { itemId: buckler.id, target: 0 }), false);
    expect(parry.state.repulsoraItem).toBe(buckler.id);
    expect(parry.state.counterattack).toBe(true);
    const repulse = applySheetAction(parry.sheet, parry.items, parry.state, act('property',
      { itemId: buckler.id, activation: 'Repulsora', targetStrength: 0 }), false);
    expect((repulse.details['pushMeters'] as number)).toBe(3);
    expect(repulse.state.counterattack).toBe(false);
    expect(repulse.sheet.resources?.pe).toBe(12 - 3 - 1);

    const duel = item('Duelo (L)'); duel.slot = 'Mão esquerda';
    const parry2 = applySheetAction(s, [duel], state(), act('parry', { itemId: duel.id, target: 0 }), false);
    expect(parry2.state.retaliation).toBe(true);
    const counter = applySheetAction(parry2.sheet, parry2.items, parry2.state, act('attack', { itemId: duel.id, target: 5 }), false);
    expect(counter.state.pending?.cost).toBe(0);
    const confirm = applySheetAction(counter.sheet, counter.items, counter.state, act('confirm-attack'), false);
    // pancada 1d6=3 + FOR 4 + Retaliação 1d6=3
    expect(confirm.details['damage']).toBe(3 + 4 + 3);
  });

  it('Absorção de Impacto reduz 1d6 estrutural só no primeiro ataque à Defesa Total', () => {
    fixedDie(14); // 1d6=3
    const s = sheet();
    s.progression = { attributes: { FOR: 1 }, skills: {}, proficiencies: [], abilities: [], classGrade: 0, egoStage: '' };
    const m = itemModels.find((m) => m.name === 'Bastião (P)' && m.category === 'Escudos');
    if (!m) throw new Error('escudo Bastião');
    const shield = createItem(m, 'Ferro'); shield.slot = 'Mão esquerda';
    const defense = applySheetAction(s, [shield], state({ inCombat: true }), act('defense', { itemId: shield.id }), false);
    const hit = applySheetAction(defense.sheet, defense.items, defense.state, act('receive-damage', { amount: 40 }), false);
    expect(hit.details['shieldStructural']).toBe(40 - (6 + 2) - 3);
    expect(hit.items[0]?.dur).toBe(150 - 29);
    const second = applySheetAction(hit.sheet, hit.items, hit.state, act('receive-damage', { amount: 40 }), false);
    expect(second.details['absorcao']).toBeNull();
    expect(second.details['shieldStructural']).toBe(40 - 8);
  });
});

describe('Frente A — sobrenaturais, fortalecimento e descanso', () => {
  afterEach(() => vi.restoreAllMocks());
  const fixedDie = (v: number) =>
    vi.spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementation(((arr: Int32Array) => { arr.fill(v); return arr; }) as never);

  it('Absorvente reduz 2d6 energético por 2 PK, uma vez por rodada; físico é recusado sem cobrança', () => {
    fixedDie(14); // 2d6 = 3+3
    const s = sheet();
    const mantle = item('Manto Espectral', 'Mágica'); mantle.slot = 'Costas'; mantle.bound = true;
    expect(hasProperty(mantle, 'Absorvente')).toBe(true);
    expect(() => applySheetAction(s, [mantle], state(), act('receive-damage', { amount: 10, absorbent: true }), false)).toThrow('energético');
    const hit = applySheetAction(s, [mantle], state(), act('receive-damage', { amount: 20, damageKind: 'energy', absorbent: true }), false);
    expect(hit.details['personalDamage']).toBe(14);
    expect(hit.sheet.resources?.pk).toBe(13);
    expect(() => applySheetAction(hit.sheet, hit.items, hit.state,
      act('receive-damage', { amount: 5, damageKind: 'energy', absorbent: true }), false)).toThrow('rodada');
  });

  it('Espiritual desconta 1 PK da primeira ativação do turno (mínimo 1)', () => {
    fixedDie(14);
    const s = sheet();
    const bracelet = item('Bracelete da Harmonia', 'Mágica'); bracelet.slot = 'Pulsos'; bracelet.bound = true;
    expect(hasProperty(bracelet, 'Espiritual')).toBe(true);
    const katana = armed('Katana do Inverno', 'Mágica');
    const attack = applySheetAction(s, [bracelet, katana], state(), act('attack',
      { itemId: katana.id, activation: 'Glacial', target: 5, targetVigor: 0 }), false);
    const confirm = applySheetAction(attack.sheet, attack.items, attack.state, act('confirm-attack'), false);
    expect(confirm.details['pkCost']).toBe(1);
    expect(confirm.sheet.resources?.pk).toBe(14);
    expect(confirm.state.used).toContain('Espiritual');
  });

  it('fortalecimento passivo entra por tipo e não soma com acessório equivalente', () => {
    const s = sheet();
    const ring = item('Proteção', 'Mágica'); ring.slot = 'Anel esquerdo'; ring.bound = true;
    ring.profile.properties.push('Vitalidade', 'Mobilidade', 'Proteção Física');
    const amulet = item('Amuleto da Vitalidade', 'Mágica'); amulet.slot = 'Pescoço'; amulet.bound = true;
    const effects = equipmentBonuses(s, [ring, amulet], state());
    expect(sumBonuses(effects, 'pv')).toBe(10);
    expect(sumBonuses(effects, 'movement')).toBe(2);
    expect(sumBonuses(effects, 'rdPhysical')).toBe(2);
    expect(propertyStatus('Vitalidade')).toBe('automatizada');
  });

  it('Concentração, Precisão Espiritual e Percepção Espiritual somam nas rolagens declaradas', () => {
    fixedDie(9); // d20=10
    const s = sheet();
    const tiara = item('Tiara da Concentração', 'Mágica'); tiara.slot = 'Cabeça'; tiara.bound = true;
    const crown = item('Coroa do Sábio', 'Mágica'); crown.slot = 'Cabeça'; crown.bound = true;
    s.equipmentEffects = equipmentBonuses(s, [tiara], state());
    const mental = applySheetAction(s, [tiara], state(), act('roll', { label: 'Resistência mental', attribute: 'COR', target: 12 }), false);
    expect(mental.details['extra']).toBe(2);
    expect(mental.details['success']).toBe(true);
    s.equipmentEffects = equipmentBonuses(s, [crown], state());
    const karma = applySheetAction(s, [crown], state(), act('roll', { label: 'Acerto de Karma', attribute: 'INT' }), false);
    expect(karma.details['extra']).toBe(1);
    const ring = item('Proteção', 'Mágica'); ring.slot = 'Anel esquerdo'; ring.bound = true;
    ring.profile.properties.push('Percepção Espiritual');
    s.equipmentEffects = equipmentBonuses(s, [ring], state());
    const detect = applySheetAction(s, [ring], state(), act('roll', { label: 'Detectar Karma', attribute: 'INT' }), false);
    expect(detect.details['extra']).toBe(2);
  });

  it('descanso breve recupera PE e metade dos PV, com Recuperação +1d6; longo restaura tudo e Autorrestauradora +5 DUR', () => {
    fixedDie(14); // 1d6=3
    const s = sheet(); s.resources = { pv: 10, pe: 3, pk: 5 };
    const ring = item('Recuperação', 'Mágica'); ring.slot = 'Anel esquerdo'; ring.bound = true;
    const short = applySheetAction(s, [ring], state(), act('rest', { restType: 'short', minutes: 30 }), false);
    expect(short.sheet.resources?.pe).toBe(resourceTotals(short.sheet).pe);
    expect(short.sheet.resources?.pv).toBe(10 + 20 + 3); // metade de 40 + 1d6
    expect(short.sheet.resources?.pk).toBe(5);
    expect(() => applySheetAction(s, [ring], state(), act('rest', { restType: 'short', minutes: 10 }), false)).toThrow('30 minutos');

    const shield = item('Regenerativo', 'Mágica'); shield.slot = 'Mão esquerda'; shield.dur -= 12;
    expect(hasProperty(shield, 'Autorrestauradora')).toBe(true);
    const now = 1_000_000_000_000;
    const long = applySheetAction(s, [shield], state(), act('rest', { restType: 'long', minutes: 480 }), false, now);
    expect(long.sheet.resources?.pv).toBe(resourceTotals(long.sheet).pv);
    expect(long.sheet.resources?.pk).toBe(resourceTotals(long.sheet).pk);
    expect(long.items[0]?.dur).toBe(shield.profile.dur - 7);
    expect(() => applySheetAction(long.sheet, long.items, long.state,
      act('rest', { restType: 'long', minutes: 480 }), false, now + 3600000)).toThrow('24 horas');
  });

  it('propriedades manuais restantes são recusadas sem cobrança', () => {
    const s = sheet(); s.proficiencies.push('Armas Exóticas');
    const tonfa = armed('Tonfa');
    expect(propertyStatus('Guarda Aprimorada')).toBe('manual');
    expect(manualProperties).toEqual(['Guarda Aprimorada', 'Revestida']);
    expect(() => applySheetAction(s, [tonfa], state(), act('attack', { itemId: tonfa.id, activation: 'Guarda Aprimorada', target: 5 }), false)).toThrow('contextual');
    const armor = item('Couro Reforçado (L)'); armor.slot = 'Armadura';
    expect(() => applySheetAction(s, [armor], state(), act('property', { itemId: armor.id, activation: 'Revestida' }), false)).toThrow('sem cobrança');
    expect(s.resources?.pe).toBe(12);
    expect(s.resources?.pk).toBe(15);
  });
});

import { describe, it, expect, vi, afterEach } from 'vitest';
import { emptySheet, type Sheet } from './rules';
import { combatStateSchema, actionSchema, type CombatState } from './combat-model';
import { applySheetAction, equipmentBonuses, sumBonuses } from './combat';
import { abilityParamsSchema, type AbilityParams } from './power-model';
import { techniqueUse, structuredTechniqueNames } from './techniques-use';

type Ability = NonNullable<Sheet['progression']>['abilities'][number];

// Elfo: +1 AGI/+1 INT racial. INT permanente 5, PV máx. 40, PE máx. 12, PK máx. 15.
function sheet(abilities: Ability[] = [], resources = { pv: 30, pe: 12, pk: 15 }): Sheet {
  const s = emptySheet();
  s.race = '1';
  s.points = { FOR: 2, AGI: 2, VIG: 2, INT: 4, ESP: 3, COR: 0 };
  s.resources = resources;
  s.progression = { attributes: {}, skills: {}, proficiencies: [], abilities, classGrade: 0, egoStage: '' };
  return s;
}
const unique = (name: string, level: number, params?: Partial<AbilityParams>): Ability => ({
  id: name, kind: 'unique', name, level, description: '', cost: 0,
  ...(params ? { params: abilityParamsSchema.parse(params) } : {}),
});
const karma = (name: string, level: number): Ability => ({ id: name, kind: 'karma', name, level, description: '', cost: 0 });
const physical = (name: string): Ability => ({ id: name, kind: 'physical', name, level: 1, description: '', cost: 0 });
const act = (kind: string, extra: Record<string, unknown> = {}) =>
  actionSchema.parse({ kind, sheetId: crypto.randomUUID(), requestId: crypto.randomUUID(), version: 1, ...extra });
const use = (s: Sheet, abilityId: string, extra: Record<string, unknown> = {}, state: CombatState = combatStateSchema.parse({})) =>
  applySheetAction(s, [], state, act('ability', { abilityId, ...extra }), false);

// rollDice usa crypto.getRandomValues: valor v produz dado v%lados+1.
const fixedDie = (v: number) => vi.spyOn(globalThis.crypto, 'getRandomValues')
  .mockImplementation(((arr: Int32Array) => { arr.fill(v); return arr; }) as never);

describe('Uso de habilidades em combate (Frente B)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('técnicas estruturadas: 16 Comuns I–III em revisão + 8 Físicas, desconhecida é null', () => {
    expect(structuredTechniqueNames.karma).toHaveLength(16);
    expect(structuredTechniqueNames.physical).toHaveLength(8);
    for (const name of structuredTechniqueNames.karma)
      for (const level of [1, 2, 3]) {
        const useParams = techniqueUse('karma', name, level);
        expect(useParams, `${name} ${level}`).not.toBeNull();
        expect(useParams?.inReview).toBe(true);
      }
    for (const name of structuredTechniqueNames.physical)
      expect(techniqueUse('physical', name, 1)?.inReview).toBe(false);
    expect(techniqueUse('karma', 'Inexistente', 1)).toBeNull();
    expect(techniqueUse('unique', 'Projeção de Karma', 1)).toBeNull();
    const imbuicao = techniqueUse('karma', 'Imbuição de Karma', 3);
    expect([imbuicao?.activationPe, imbuicao?.activationPk, imbuicao?.maintenancePk, imbuicao?.diceCount]).toEqual([2, 5, 3, 3]);
    const reconstituicao = techniqueUse('karma', 'Reconstituição de Karma', 3);
    expect([reconstituicao?.activationPe, reconstituicao?.activationPk, reconstituicao?.effectKind]).toEqual([5, 14, 'manual']);
  });

  it('dano parametrizado desconta PE/PK e detalha as parcelas', () => {
    fixedDie(3); // 2d8 = 4+4
    const s = sheet([unique('Lâmina do Julgamento', 2, {
      category: 'Ofensiva', type: 'ativa', effectKind: 'dano', diceCount: 2, diceSides: 8,
      attribute: 'INT', activationPe: 3, activationPk: 4,
    })]);
    const a = use(s, 'Lâmina do Julgamento');
    expect(a.sheet.resources).toEqual({ pv: 30, pe: 9, pk: 11 });
    expect(a.details['peCost']).toBe(3);
    expect(a.details['pkCost']).toBe(4);
    expect(a.details['diceTotal']).toBe(8);
    expect(a.details['attributeValue']).toBe(5);
    expect(a.details['damage']).toBe(13);
  });

  it('sem saldo de PE ou PK não cobra nada', () => {
    const ability = unique('Explosão', 1, { effectKind: 'dano', diceCount: 1, activationPe: 3, activationPk: 4 });
    const semPe = sheet([ability], { pv: 30, pe: 2, pk: 15 });
    expect(() => use(semPe, 'Explosão')).toThrow('PE insuficiente');
    expect(semPe.resources).toEqual({ pv: 30, pe: 2, pk: 15 });
    const semPk = sheet([ability], { pv: 30, pe: 12, pk: 3 });
    expect(() => use(semPk, 'Explosão')).toThrow('PK insuficiente');
    expect(semPk.resources).toEqual({ pv: 30, pe: 12, pk: 3 });
  });

  it('legada sem params e manualUse não cobram automaticamente', () => {
    const legada = sheet([unique('Poder Antigo', 3)]);
    expect(() => use(legada, 'Poder Antigo')).toThrow('não parametrizada — uso manual');
    expect(legada.resources).toEqual({ pv: 30, pe: 12, pk: 15 });
    const manual = sheet([unique('Invocação Maior', 3, {
      category: 'Invocação', type: 'sustentada', effectKind: 'manual', manualUse: true,
      activationPe: 4, activationPk: 6, maintenancePk: 3,
    })]);
    expect(() => use(manual, 'Invocação Maior')).toThrow('uso manual com o mestre');
    expect(manual.resources).toEqual({ pv: 30, pe: 12, pk: 15 });
  });

  it('INT permanente abaixo do mínimo do nível impede o uso sem cobrar', () => {
    const s = sheet([unique('Segredo Profundo', 3, { effectKind: 'dano', diceCount: 4, activationPe: 4, activationPk: 6 })]);
    s.points.INT = 1; // permanente 2 < 5 (nível III)
    expect(() => use(s, 'Segredo Profundo')).toThrow('INT permanente 2 abaixo do mínimo 5');
    expect(s.resources).toEqual({ pv: 30, pe: 12, pk: 15 });
  });

  it('cura aplica em PV limitada ao máximo, com rolado × curado', () => {
    fixedDie(7); // 2d8 = 8+8, +⌊INT/2⌋=2 => 18 rolados
    const s = sheet([karma('Cura de Karma', 2)], { pv: 38, pe: 12, pk: 15 });
    const a = use(s, 'Cura de Karma');
    expect(a.details['rolled']).toBe(18);
    expect(a.details['healed']).toBe(2);
    expect(a.sheet.resources).toEqual({ pv: 40, pe: 9, pk: 11 });
  });

  it('técnica de Karma em nível inferior usa custo e efeito próprios', () => {
    fixedDie(0); // 1d8 = 1, +INT 5
    const s = sheet([karma('Projeção de Karma', 3)]);
    const inferior = use(s, 'Projeção de Karma', { useLevel: 1 });
    expect(inferior.details['useLevel']).toBe(1);
    expect(inferior.details['inReview']).toBe(true);
    expect(inferior.details['damage']).toBe(6);
    expect(inferior.sheet.resources).toEqual({ pv: 30, pe: 10, pk: 13 });
    const cheio = use(sheet([karma('Projeção de Karma', 3)]), 'Projeção de Karma', { useLevel: 3 });
    expect(cheio.details['damage']).toBe(8); // 3d8=3 + INT 5
    expect(cheio.sheet.resources).toEqual({ pv: 30, pe: 8, pk: 9 });
    expect(() => use(s, 'Projeção de Karma', { useLevel: 4 })).toThrow('acima do aprendido');
  });

  it('sustentada cobra manutenção no turno e encerra sem PK, sem saldo negativo', () => {
    const s = sheet([karma('Barreira de Karma', 3)]);
    const ativa = use(s, 'Barreira de Karma');
    expect(ativa.sheet.resources).toEqual({ pv: 30, pe: 8, pk: 9 });
    expect(ativa.state.activeAbilities).toHaveLength(1);
    expect(ativa.state.activeAbilities[0]?.barrier).toBe(20); // 15 + INT 5
    expect(ativa.state.activeAbilities[0]?.maintenancePk).toBe(3);
    // Já ativa: erro claro, sem cobrar de novo.
    expect(() => use(ativa.sheet, 'Barreira de Karma', {}, ativa.state)).toThrow('já está ativa');
    const turno = applySheetAction(ativa.sheet, [], ativa.state, act('turn'), false);
    expect(turno.sheet.resources?.pk).toBe(6);
    expect(turno.state.activeAbilities).toHaveLength(1);
    expect(turno.details['maintenance']).toEqual([
      { abilityId: 'Barreira de Karma', name: 'Barreira de Karma', peCost: 0, pkCost: 3 },
    ]);
    const semPk = { ...turno.sheet, resources: { pv: 30, pe: 8, pk: 2 } };
    const encerrada = applySheetAction(semPk, [], turno.state, act('turn'), false);
    expect(encerrada.sheet.resources?.pk).toBe(2);
    expect(encerrada.state.activeAbilities).toHaveLength(0);
    expect(encerrada.details['endedAbilities']).toHaveLength(1);
  });

  it('end-ability encerra sem custo e remove os bônus', () => {
    const s = sheet([karma('Fortificação de Karma', 2)]);
    const ativa = use(s, 'Fortificação de Karma');
    expect(sumBonuses(ativa.sheet.equipmentEffects ?? [], 'rdPhysical')).toBe(3); // 2 + ⌊INT/4⌋
    expect(sumBonuses(ativa.sheet.equipmentEffects ?? [], 'rdEnergy')).toBe(3);
    const fim = applySheetAction(ativa.sheet, [], ativa.state, act('end-ability', { abilityId: 'Fortificação de Karma' }), false);
    expect(fim.state.activeAbilities).toHaveLength(0);
    expect(fim.sheet.resources).toEqual(ativa.sheet.resources);
    expect(sumBonuses(fim.sheet.equipmentEffects ?? [], 'rdPhysical')).toBe(0);
    expect(() => applySheetAction(fim.sheet, [], fim.state, act('end-ability', { abilityId: 'Fortificação de Karma' }), false))
      .toThrow('não está ativa');
  });

  it('Regeneração cura no turno seguinte, após a manutenção', () => {
    fixedDie(2); // 1d6 = 3, +⌊INT/4⌋=1
    const s = sheet([karma('Regeneração de Karma', 1)]);
    const ativa = use(s, 'Regeneração de Karma');
    expect(ativa.sheet.resources).toEqual({ pv: 30, pe: 10, pk: 12 }); // sem cura imediata
    const turno = applySheetAction(ativa.sheet, [], ativa.state, act('turn'), false);
    expect(turno.sheet.resources).toEqual({ pv: 34, pe: 10, pk: 11 });
    expect((turno.details['regen'] as Record<string, unknown>[])[0]?.['healed']).toBe(4);
  });

  it('passivas parametrizadas não acumulam (maior prevalece) e ônus aplica', () => {
    const s = sheet([
      unique('Pele de Pedra', 2, { category: 'Fortalecimento', type: 'passiva', effectKind: 'bonus', stat: 'damage', flat: 2 }),
      unique('Força Bruta', 3, {
        category: 'Fortalecimento', type: 'passiva', effectKind: 'bonus', stat: 'damage', flat: 3,
        drawbackStat: 'accuracy', drawbackValue: -1,
      }),
    ]);
    const bonuses = equipmentBonuses(s, [], combatStateSchema.parse({}));
    expect(sumBonuses(bonuses, 'damage')).toBe(3);
    expect(sumBonuses(bonuses, 'accuracy')).toBe(-1);
    expect(bonuses.find((b) => b.stat === 'damage' && b.value === 3)?.source).toBe('Força Bruta');
  });

  it('barreira absorve físico/energético antes do PV; mental não consome', () => {
    const s = sheet([karma('Barreira de Karma', 1)]); // reserva 5 + INT 5 = 10
    const ativa = use(s, 'Barreira de Karma');
    expect(ativa.state.activeAbilities[0]?.barrier).toBe(10);
    const mental = applySheetAction(ativa.sheet, [], ativa.state,
      act('receive-damage', { amount: 3, damageKind: 'mental' }), false);
    expect(mental.sheet.resources?.pv).toBe(27);
    expect(mental.details['barrierAbsorbed']).toBe(0);
    expect(mental.state.activeAbilities[0]?.barrier).toBe(10);
    const parcial = applySheetAction(mental.sheet, [], mental.state,
      act('receive-damage', { amount: 6, damageKind: 'physical' }), false);
    expect(parcial.sheet.resources?.pv).toBe(27);
    expect(parcial.details['barrierAbsorbed']).toBe(6);
    expect(parcial.state.activeAbilities[0]?.barrier).toBe(4);
    const excedente = applySheetAction(parcial.sheet, [], parcial.state,
      act('receive-damage', { amount: 10, damageKind: 'energy' }), false);
    expect(excedente.details['barrierAbsorbed']).toBe(4);
    expect(excedente.details['personalDamage']).toBe(6);
    expect(excedente.sheet.resources?.pv).toBe(21);
    expect(excedente.state.activeAbilities).toHaveLength(0); // reserva zerada encerra
  });

  it('técnica física com Reação consome a reação e o bônus expira no turno', () => {
    const s = sheet([physical('Guarda Firme'), physical('Golpe Preciso')]);
    const guarda = use(s, 'Guarda Firme');
    expect(guarda.sheet.resources?.pe).toBe(10);
    expect(guarda.state.reaction).toBe(false);
    expect(sumBonuses(guarda.sheet.equipmentEffects ?? [], 'ca')).toBe(2);
    const fim = applySheetAction(guarda.sheet, [], guarda.state,
      act('end-ability', { abilityId: 'Guarda Firme' }), false);
    expect(() => use(fim.sheet, 'Guarda Firme', {}, fim.state)).toThrow('Reação indisponível');
    const golpe = use(sheet([physical('Golpe Preciso')]), 'Golpe Preciso');
    expect(sumBonuses(golpe.sheet.equipmentEffects ?? [], 'accuracy')).toBe(2);
    const turno = applySheetAction(golpe.sheet, [], golpe.state, act('turn'), false);
    expect(turno.state.activeAbilities).toHaveLength(0);
    expect(turno.details['expiredAbilities']).toHaveLength(1);
    expect(sumBonuses(turno.sheet.equipmentEffects ?? [], 'accuracy')).toBe(0);
    expect(turno.state.reaction).toBe(true);
  });

  it('condição parametrizada cobra e registra efeito manual declarado', () => {
    const s = sheet([physical('Rasteira')]);
    const a = use(s, 'Rasteira');
    expect(a.sheet.resources?.pe).toBe(9);
    expect(a.details['manual']).toBe(true);
    expect(a.details['condition']).toBe('Derrubado');
    expect(a.state.activeAbilities).toHaveLength(0);
  });
});

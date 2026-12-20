import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, act } from '@testing-library/react';
import { extractRollCard, isRollAction } from '@/lib/nagan/roll-card';
import { toAdminRolls } from '@/lib/nagan/admin.functions';
import { RollToastViewport, showRollCard } from './RollToast';
import { SheetCombatControls } from './SheetCombat';
import { combatStateSchema } from '@/lib/nagan/combat-model';
import { emptySheet } from '@/lib/nagan/rules';

describe('cartão de rolagem', () => {
  it('extrai total e parcelas de teste, ataque e dano', () => {
    expect(extractRollCard('Atletismo', { output: '1d20: 14 + FOR: 4 = 18', total: 18 })).toMatchObject({ total: 18 });
    expect(extractRollCard('Teste de ataque: Espada', { roll: 19, bonus: 4, critical: true, output: '1d20: 19 = 23' })).toMatchObject({ total: 23 });
    expect(extractRollCard('Acerto: Espada', { damage: 11, hit: true, output: '1d10: 7 + FOR: 4 = 11' })).toMatchObject({ total: 11 });
    expect(extractRollCard('Equipado: Espada', { reason: '' })).toBeNull();
    expect(isRollAction('roll', { output: '1d6: 4 = 4', total: 4 })).toBe(true);
    expect(isRollAction('equip', { output: '1d6: 4 = 4', total: 4 })).toBe(false);
  });

  it('mostra retângulo com dado, nome e resultado, e fecha', () => {
    render(<RollToastViewport />);
    act(() => showRollCard({ title: 'Atletismo', total: 18, summary: '1d20: 14 + FOR: 4 = 18', characterName: 'Lina' }));
    expect(screen.getByText('Lina')).toBeTruthy();
    expect(screen.getByText('18')).toBeTruthy();
    expect(screen.getByText(/1d20: 14/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Fechar resultado da rolagem'));
    expect(screen.queryByText('18')).toBeNull();
  });
});

describe('feed de rolagens do ADM', () => {
  const actions = [
    { id: '1', sheet_id: 's1', actor_id: 'outro', kind: 'roll', label: 'Atletismo', details: { output: '1d20: 14 = 18', total: 18 }, created_at: '2026-12-20T23:00:00Z' },
    { id: '2', sheet_id: 's1', actor_id: 'admin', kind: 'roll', label: 'Própria', details: { output: '1d20: 10 = 10', total: 10 }, created_at: '2026-12-20T23:00:01Z' },
    { id: '3', sheet_id: 's1', actor_id: 'outro', kind: 'equip', label: 'Equipado', details: {}, created_at: '2026-12-20T23:00:02Z' },
  ];
  it('inclui nome do personagem e exclui a própria rolagem do ADM', () => {
    const rolls = toAdminRolls(actions, new Map([['s1', 'Lina']]), 'admin');
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toMatchObject({ characterName: 'Lina', total: 18 });
  });
});

describe('Aparar simplificado', () => {
  it('só oferece Demolidor, sem marcação de crítico', () => {
    const sheet = emptySheet('Jogador');
    sheet.identity.name = 'Lina';
    render(
      <SheetCombatControls
        sheet={sheet}
        items={[]}
        state={combatStateSchema.parse({ inCombat: true })}
        editable
        busy={false}
        act={vi.fn(async () => true)}
      />,
    );
    expect(screen.getByLabelText('Ataque adversário demolidor')).toBeTruthy();
    expect(screen.queryByLabelText('Ataque adversário foi crítico')).toBeNull();
    expect(screen.queryByText(/crítico natural/i)).toBeNull();
  });

  it('ataque pendente crítico torna o Aparar indisponível com explicação curta', () => {
    const sheet = emptySheet('Jogador');
    const state = combatStateSchema.parse({
      inCombat: true,
      pending: { itemId: 'x', roll: 20, dice: [20], bonus: 4, attribute: 'FOR', hit: true, critical: true, activation: '', ammunitionId: '', cost: 2 },
    });
    render(<SheetCombatControls sheet={sheet} items={[]} state={state} editable busy={false} act={vi.fn(async () => true)} />);
    expect(screen.getByText('Ataque crítico não pode ser aparado.')).toBeTruthy();
  });
});

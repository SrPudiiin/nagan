import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@tanstack/react-start', () => ({
  useServerFn: (fn: unknown) => fn,
}));
vi.mock('@/lib/player.functions', () => ({
  unlockPlayerAdmin: vi.fn(),
  lockPlayerAdmin: vi.fn(async () => ({ ok: true })),
  savePlayerRecord: vi.fn(),
  deletePlayerRecord: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ subscribe: () => () => undefined }),
}));
vi.mock('./AdminSheets', () => ({
  AdminSheets: () => <div>FICHAS DOS JOGADORES · PT E PA · EXCLUIR FICHA</div>,
}));
vi.mock('../RankingManager', () => ({ RankingManager: () => null }));
vi.mock('../PlayerParty', () => ({ PlayerParty: () => null }));
vi.mock('./ProgressionApprovals', () => ({ ProgressionApprovals: () => null }));

import { PlayerAdmin } from '../PlayerAdmin';

const world = {
  records: [
    {
      id: 'rec-1',
      kind: 'character',
      name: 'Lina',
      description: '',
      visibility: 'public',
      owner_id: 'user-1',
      hp_current: 10,
      hp_max: 10,
      mana_current: 5,
      mana_max: 5,
      karma: 0,
      category: '',
      rewards: '',
      status: 'available',
      floor_number: null,
      additional_info: '',
      manual_rank: null,
      created_at: '2026-12-20T00:00:00Z',
    },
  ],
  members: [],
  sheets: [{ id: 'sheet-1', record_id: 'rec-1' }],
  username: 'Emanuel',
  userId: 'user-1',
  adminUntil: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
};

function renderAdmin() {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <PlayerAdmin world={world as any} />
    </QueryClientProvider>,
  );
}

describe('ADM: caminho natural para PT/PA e exclusão de ficha', () => {
  it('abre direto em Fichas · PT/PA', () => {
    renderAdmin();
    expect(screen.getByText(/FICHAS DOS JOGADORES/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fichas · PT/PA' })).toBeTruthy();
  });

  it('em Jogadores, aponta para Fichas e a lixeira de quem tem ficha redireciona', () => {
    renderAdmin();
    fireEvent.click(screen.getByRole('button', { name: 'Jogadores' }));
    expect(screen.getByText(/PT\/PA, atributos permanentes e exclusão de ficha/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Excluir Lina'));
    expect(screen.getByText(/FICHAS DOS JOGADORES/)).toBeTruthy();
  });
});

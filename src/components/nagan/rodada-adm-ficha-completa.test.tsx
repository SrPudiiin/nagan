import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const sheetRow = {
  id: 'sheet-1',
  ownerId: 'user-2',
  ownerUsername: 'colega',
  mine: false,
  status: 'active',
  version: 3,
  name: 'Lina Ventânia',
  player: 'Colega',
  ego: false,
  attributes: { FOR: 2, AGI: 3, VIG: 2, INT: 2, ESP: 2, COR: 2 },
  pa: 1,
  pt: 4,
  allowManual: false,
};

const listAdminSheets = vi.fn(async () => ({
  version: 'adm-2026-12-21-exclusao-total',
  auditUnavailable: true,
  missingMigrations: ['0011'],
  audit: [],
  orphanRecordsError: null,
  orphanRecords: [
    {
      id: 'rec-orfao',
      name: 'Registro Legado',
      ownerId: 'user-2',
      ownerUsername: 'colega',
      visibility: 'public',
      createdAt: '2026-12-10T12:00:00.000Z',
    },
  ],
  sheets: [sheetRow],
}));
const adminDeleteSheet = vi.fn(async () => ({ ok: true, name: 'Lina Ventânia', viaFallback: true, attempts: [], warnings: [], orphansCleaned: 1 }));
const adminDeleteOrphanRecord = vi.fn(async () => ({ ok: true, name: 'Registro Legado', viaFallback: false, attempts: [], warnings: [] }));
const getAdminDiagnostics = vi.fn(async () => ({
  version: 'adm-2026-12-21-exclusao-total',
  serverNow: new Date().toISOString(),
  checks: [
    { label: 'Versão do código no servidor', ok: true, detail: 'adm-2026-12-21-exclusao-total' },
    { label: 'RPC admin_delete_sheet (0011/0012)', ok: false, detail: 'não existe neste banco ([PGRST202] Could not find the function)' },
  ],
}));

vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/nagan/admin.functions', () => ({
  listAdminSheets: (...args: unknown[]) => listAdminSheets(...(args as [])),
  adminAdjustPoints: vi.fn(),
  adminSetAttributes: vi.fn(),
  adminDeleteSheet: (...args: unknown[]) => adminDeleteSheet(...(args as [])),
  adminDeleteOrphanRecord: (...args: unknown[]) => adminDeleteOrphanRecord(...(args as [])),
  getAdminDiagnostics: (...args: unknown[]) => getAdminDiagnostics(...(args as [])),
}));
vi.mock('@/lib/nagan/queries', () => ({
  naganSheetOptions: (id: string) => ({
    queryKey: ['nagan-sheet', id],
    queryFn: async () => ({ username: 'Emanuel', row: { id, sheet: {}, version: 3, status: 'active' } }),
  }),
}));
vi.mock('./CharacterSheet', () => ({
  CharacterSheet: (props: Record<string, unknown>) => (
    <div>
      <p>FICHA COMPLETA ADM {String(props['id'])}</p>
      <button onClick={() => (props['onEdit'] as () => void)()}>Editar ficha completa</button>
      <button onClick={() => (props['onManage'] as () => void)()}>PT/PA e atributos</button>
      <button onClick={() => (props['onDelete'] as () => void)()}>Excluir ficha</button>
      <button onClick={() => (props['onBack'] as () => void)()}>Voltar às fichas</button>
    </div>
  ),
}));
vi.mock('./CharacterWizard', () => ({
  CharacterWizard: (props: Record<string, unknown>) => (
    <div>
      <p>EDITOR ADM {props['adminEdit'] ? 'todas as etapas' : ''}</p>
      <button onClick={() => (props['onBack'] as () => void)()}>Voltar à ficha</button>
    </div>
  ),
}));

import { AdminSheets } from './AdminSheets';

function renderAdmin(onSessionExpired = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    onSessionExpired,
    ...render(
      <QueryClientProvider client={client}>
        <AdminSheets onSessionExpired={onSessionExpired} />
      </QueryClientProvider>,
    ),
  };
}

describe('ADM: ficha completa, edição e exclusão pelo painel', () => {
  beforeEach(() => {
    sessionStorage.clear();
    listAdminSheets.mockClear();
    adminDeleteSheet.mockClear();
    adminDeleteSheet.mockResolvedValue({ ok: true, name: 'Lina Ventânia', viaFallback: true, attempts: [], warnings: [], orphansCleaned: 1 });
    adminDeleteOrphanRecord.mockClear();
  });

  it('lista com dono, aviso de migração e botões de ver/editar/excluir', async () => {
    renderAdmin();
    expect(await screen.findByText(/Lina Ventânia/)).toBeTruthy();
    expect(screen.getByText(/colega · active · PA 1 · PT 4/)).toBeTruthy();
    expect(screen.getByText(/Migrações ainda não aplicadas neste banco:/)).toBeTruthy();
    expect(screen.getByText(/caminho alternativo no servidor/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Ver ficha completa/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /PT\/PA e atributos/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Excluir$/ })).toBeTruthy();
    expect(screen.getByText(/Versão do painel: adm-2026-12-21-exclusao-total/)).toBeTruthy();
    expect(screen.getByText(/Motivo é opcional/)).toBeTruthy();
  });

  it('diagnóstico do ADM mostra versão, RPC ausente e último erro', async () => {
    sessionStorage.setItem('player-adm-last-error', '21/12/2026 — [23503] foreign key');
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: /Mostrar diagnóstico/ }));
    expect(await screen.findByText(/RPC admin_delete_sheet/)).toBeTruthy();
    expect(screen.getByText(/não existe neste banco/)).toBeTruthy();
    expect(screen.getByText(/Último erro de ação do ADM:.*23503/)).toBeTruthy();
  });

  it('abre a ficha completa dentro do painel e o editor ADM, preservando o lugar', async () => {
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: /Ver ficha completa/ }));
    expect(await screen.findByText(/FICHA COMPLETA ADM sheet-1/)).toBeTruthy();
    expect(sessionStorage.getItem('player-adm-viewing-sheet')).toBe('sheet-1');
    fireEvent.click(screen.getByRole('button', { name: 'Editar ficha completa' }));
    expect(await screen.findByText(/EDITOR ADM todas as etapas/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar à ficha' }));
    expect(await screen.findByText(/FICHA COMPLETA ADM sheet-1/)).toBeTruthy();
  });

  it('restaura a ficha aberta ao reabrir a sessão ADM', async () => {
    sessionStorage.setItem('player-adm-viewing-sheet', 'sheet-1');
    renderAdmin();
    expect(await screen.findByText(/FICHA COMPLETA ADM sheet-1/)).toBeTruthy();
  });

  it('exclui pela lista com nome normalizado (sem acento/caixa) e SEM motivo', async () => {
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: /^Excluir$/ }));
    const confirm = await screen.findByLabelText('Digite o nome do personagem');
    const button = screen.getByRole('button', { name: /Excluir ficha permanentemente/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(confirm, { target: { value: '  lina   ventania ' } });
    // Motivo vazio não bloqueia mais (pedido do Emanuel).
    expect((screen.getByLabelText('Motivo da exclusão') as HTMLInputElement).placeholder).toContain('opcional');
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(adminDeleteSheet).toHaveBeenCalled());
    expect(adminDeleteSheet).toHaveBeenCalledWith({
      data: { sheetId: 'sheet-1', confirmName: '  lina   ventania ', reason: '' },
    });
  });

  it('lista registro sem ficha e exclui órfão com confirmação pelo nome, sem motivo', async () => {
    renderAdmin();
    expect(await screen.findByText(/REGISTROS DE PERSONAGEM SEM FICHA \(1\)/)).toBeTruthy();
    expect(screen.getByText(/Registro Legado/)).toBeTruthy();
    expect(screen.getByText(/colega · público · criado em/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Excluir registro$/ }));
    const confirm = await screen.findByLabelText('Digite o nome do registro órfão');
    const button = screen.getByRole('button', { name: /Excluir registro permanentemente/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(confirm, { target: { value: 'registro legado' } });
    expect((screen.getByLabelText('Motivo da exclusão do registro órfão') as HTMLInputElement).placeholder).toContain('opcional');
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(adminDeleteOrphanRecord).toHaveBeenCalled());
    expect(adminDeleteOrphanRecord).toHaveBeenCalledWith({
      data: { recordId: 'rec-orfao', confirmName: 'registro legado', reason: '' },
    });
  });

  it('sessão expirada na exclusão avisa o painel para reabrir sem perder o lugar', async () => {
    adminDeleteSheet.mockRejectedValueOnce(
      new Error('Sessão administrativa expirada: digite a senha do ADM novamente para continuar de onde parou.'),
    );
    const { onSessionExpired } = renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: /^Excluir$/ }));
    fireEvent.change(await screen.findByLabelText('Digite o nome do personagem'), {
      target: { value: 'Lina Ventânia' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Excluir ficha permanentemente/ }));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
  });
});

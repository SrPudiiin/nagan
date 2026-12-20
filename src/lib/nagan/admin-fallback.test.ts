import { describe, expect, it } from 'vitest';
import {
  confirmNameMatches,
  fallbackAdjustPoints,
  fallbackDeleteSheet,
  fallbackSetAttributes,
  isMissingFunctionError,
  isMissingTableError,
  normalizeConfirmName,
  type AdminDbClient,
} from './admin-fallback';

// Cliente privilegiado falso, suficiente para os padrões do fallback.
function fakeDb(options: { auditTable?: boolean; rpcError?: string } = {}) {
  const state = {
    sheets: new Set(['sheet-1']),
    ranking: [{ record_id: 'rec-1' }],
    audit: [] as Array<Record<string, unknown>>,
    events: [] as Array<Record<string, unknown>>,
    history: [] as Array<Record<string, unknown>>,
    progression: { sheet_id: 'sheet-1', pa: 2, pt: 3, pa_received: 2, pt_received: 3, version: 7 },
    commits: [] as Array<Record<string, unknown>>,
  };
  const missingTable = { code: 'PGRST205', message: "Could not find the table 'public.player_admin_audit' in the schema cache" };

  function query(table: string) {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Record<string, unknown> = {};
    const filters: Array<[string, unknown]> = [];
    const run = () => {
      if (table === 'player_admin_audit' && !options.auditTable) return { data: null, error: missingTable };
      if (op === 'insert') {
        const row = { id: `id-${Math.random()}`, ...payload };
        if (table === 'player_admin_audit') state.audit.push(row);
        if (table === 'player_ranking_events') state.events.push(payload);
        if (table === 'player_progression_history') state.history.push(payload);
        return { data: row, error: null };
      }
      if (op === 'delete') {
        if (table === 'player_ranking') state.ranking = state.ranking.filter((r) => r.record_id !== filters[0]?.[1]);
        if (table === 'player_admin_audit') state.audit = state.audit.filter((r) => r['id'] !== filters[0]?.[1]);
        if (table === 'player_ranking_events') state.events = state.events.filter((r) => r['id'] !== filters[0]?.[1]);
        return { data: null, error: null };
      }
      if (op === 'update' && table === 'player_progression') {
        const p = state.progression;
        const matches = filters.every(([col, value]) => (p as Record<string, unknown>)[col] === value);
        if (!matches) return { data: null, error: null };
        Object.assign(p, payload);
        return { data: { pa: p.pa, pt: p.pt }, error: null };
      }
      // select
      if (table === 'player_character_sheets') {
        const id = filters.find(([col]) => col === 'id')?.[1] as string;
        return { data: state.sheets.has(id) ? { id } : null, error: null };
      }
      if (table === 'user_roles') {
        return { data: { expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString() }, error: null };
      }
      if (table === 'player_progression_history') {
        const requestId = filters.find(([col]) => col === 'request_id')?.[1];
        const found = state.history.find((h) => h['request_id'] === requestId);
        return { data: found ? { pa_after: found['pa_after'], pt_after: found['pt_after'] } : null, error: null };
      }
      return { data: null, error: null };
    };
    const chain: Record<string, unknown> = {
      insert: (value: Record<string, unknown>) => { op = 'insert'; payload = value; return chain; },
      update: (value: Record<string, unknown>) => { op = 'update'; payload = value; return chain; },
      delete: () => { op = 'delete'; return chain; },
      select: () => chain,
      eq: (col: string, value: unknown) => { filters.push([col, value]); return chain; },
      single: async () => run(),
      maybeSingle: async () => run(),
      then: (resolve: (value: unknown) => void) => resolve(run()),
    };
    return chain;
  }

  const client: AdminDbClient = {
    from: (table: string) => query(table),
    rpc: async (fn: string, args?: Record<string, unknown>) => {
      if (options.rpcError) return { data: null, error: { message: options.rpcError } };
      if (fn === 'delete_nagan_sheet') state.sheets.delete(args?.['_id'] as string);
      if (fn === 'commit_nagan_sheet') state.commits.push(args ?? {});
      return { data: args?.['_id'] ?? null, error: null };
    },
  };
  return { client, state };
}

const deleteInput = {
  actorId: 'adm-1',
  sheetId: 'sheet-1',
  sheetName: 'Lina Ventania',
  ownerId: 'user-1',
  status: 'active',
  recordId: 'rec-1',
  reason: 'ficha de teste',
};

describe('confirmação de exclusão e detecção de migração ausente', () => {
  it('nome confere ignorando caixa, acentos e espaços extras', () => {
    expect(normalizeConfirmName('  LINA   Ventânia ')).toBe('lina ventania');
    expect(confirmNameMatches('lina ventania', 'Lina Ventânia')).toBe(true);
    expect(confirmNameMatches('Lina', 'Lina Ventânia')).toBe(false);
    expect(confirmNameMatches('', 'Lina')).toBe(false);
  });
  it('detecta RPC/tabela ausente sem confundir com erro de regra', () => {
    expect(isMissingFunctionError({ code: 'PGRST202', message: 'x' })).toBe(true);
    expect(isMissingFunctionError({ message: 'Could not find the function public.admin_delete_sheet in the schema cache' })).toBe(true);
    expect(isMissingFunctionError({ message: 'Acesso negado: ação exclusiva do administrador.' })).toBe(false);
    expect(isMissingTableError({ code: '42P01', message: 'relation does not exist' })).toBe(true);
    expect(isMissingTableError(null)).toBe(false);
  });
});

describe('fallback de exclusão sem a migração 0011', () => {
  it('exclui com auditoria alternativa, remove ranking e confirma o sumiço', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(result.auditTable).toBe('player_ranking_events');
    expect(state.sheets.has('sheet-1')).toBe(false);
    expect(state.ranking).toHaveLength(0);
    expect(state.events).toHaveLength(1);
    expect(String(state.events[0]?.['name'])).toContain('[ADM] delete-sheet: Lina Ventania');
    expect(state.events[0]?.['description']).toBe('ficha de teste');
  });
  it('usa player_admin_audit quando a tabela existe', async () => {
    const { client, state } = fakeDb({ auditTable: true });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(result.auditTable).toBe('player_admin_audit');
    expect(state.audit).toHaveLength(1);
    expect(state.events).toHaveLength(0);
  });
  it('se a exclusão falha, remove a auditoria e propaga o erro (sem sucesso falso)', async () => {
    const { client, state } = fakeDb({ auditTable: true, rpcError: 'Access denied' });
    await expect(fallbackDeleteSheet(client, deleteInput)).rejects.toThrow('Access denied');
    expect(state.sheets.has('sheet-1')).toBe(true);
    expect(state.audit).toHaveLength(0);
  });
});

describe('sessão ADM reverificada no fallback', () => {
  it('sessão vencida não toca em nada', async () => {
    const { client, state } = fakeDb({ auditTable: true });
    const expiredClient: AdminDbClient = {
      from: (table: string) =>
        table === 'user_roles'
          ? { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { expires_at: new Date(Date.now() - 1000).toISOString() }, error: null }) }) }) }) }
          : client.from(table),
      rpc: client.rpc,
    };
    await expect(fallbackDeleteSheet(expiredClient, deleteInput)).rejects.toThrow(/Sessão administrativa expirada/);
    expect(state.sheets.has('sheet-1')).toBe(true);
    expect(state.ranking).toHaveLength(1);
    expect(state.audit).toHaveLength(0);
  });
});

describe('fallback de PT/PA sem a migração 0011', () => {
  const input = {
    actorId: 'adm-1',
    sheetId: 'sheet-1',
    sheetName: 'Lina',
    progressionVersion: 7,
    paBefore: 2,
    ptBefore: 3,
    paReceived: 2,
    ptReceived: 3,
    paDelta: 5,
    ptDelta: -1,
    requestId: 'req-1',
    reason: 'recompensa',
    details: {},
  };
  it('ajusta com guarda de versão, histórico e recebidos', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    await expect(fallbackAdjustPoints(client, input)).resolves.toEqual({ pa: 7, pt: 2 });
    expect(state.progression).toMatchObject({ pa: 7, pt: 2, pa_received: 7, version: 8 });
    expect(state.history).toHaveLength(1);
    expect(state.history[0]).toMatchObject({ kind: 'admin-adjust', actor_id: 'adm-1', pa_after: 7, pt_after: 2 });
  });
  it('mesma solicitação não credita duas vezes', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    await fallbackAdjustPoints(client, input);
    const again = await fallbackAdjustPoints(client, { ...input, progressionVersion: 8, paBefore: 7, ptBefore: 2 });
    expect(again).toEqual({ pa: 7, pt: 2 });
    expect(state.history).toHaveLength(1);
  });
  it('saldo negativo e versão divergente são recusados sem gravar', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    await expect(fallbackAdjustPoints(client, { ...input, ptDelta: -99 })).rejects.toThrow(/negativo/);
    await expect(fallbackAdjustPoints(client, { ...input, progressionVersion: 99 })).rejects.toThrow(/outra janela/);
    expect(state.progression.pa).toBe(2);
    expect(state.history).toHaveLength(0);
  });
});

describe('fallback de atributos sem a migração 0011', () => {
  it('audita antes e grava pelo commit_nagan_sheet', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    await fallbackSetAttributes(client, {
      actorId: 'adm-1',
      sheetId: 'sheet-1',
      sheetName: 'Lina',
      sheetVersion: 4,
      status: 'active',
      sheet: { identity: { name: 'Lina' } },
      resources: { pv: 40 },
      before: { FOR: 2 },
      after: { FOR: 5 },
      reason: 'correção do mestre',
    });
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0]).toMatchObject({ _actor: 'adm-1', _expected_version: 4 });
    expect(state.events).toHaveLength(1);
  });
  it('falha no commit remove a auditoria e propaga', async () => {
    const { client, state } = fakeDb({ auditTable: true, rpcError: 'Version conflict' });
    await expect(
      fallbackSetAttributes(client, {
        actorId: 'adm-1', sheetId: 'sheet-1', sheetName: 'Lina', sheetVersion: 4,
        status: 'active', sheet: {}, resources: {}, before: {}, after: {}, reason: 'x',
      }),
    ).rejects.toThrow(/Version conflict/);
    expect(state.audit).toHaveLength(0);
  });
});

import { describe, expect, it } from 'vitest';
import {
  confirmNameMatches,
  fallbackAdjustPoints,
  fallbackDeleteSheet,
  fallbackSetAttributes,
  formatDbError,
  isMissingFunctionError,
  isMissingTableError,
  normalizeConfirmName,
  tryWriteAdminAudit,
  type AdminDbClient,
} from './admin-fallback';
import { classifyRpcProbe } from './admin.functions';

// Cliente privilegiado falso com as FKs reais que importam:
// player_ranking_history.participant_id e
// player_ranking_notifications.history_id NÃO cascateiam (0005) — apagar o
// participante com histórico falha com 23503, como no banco real.
function fakeDb(options: {
  auditTable?: boolean;
  auditFails?: boolean;
  eventsFails?: boolean;
  rpcError?: string;
  ranked?: boolean;
  historyFails?: boolean;
} = {}) {
  const state = {
    sheets: new Set(['sheet-1']),
    records: new Set(['rec-1']),
    ranking: options.ranked
      ? [{ id: 'part-1', record_id: 'rec-1' }]
      : [{ id: 'part-1', record_id: 'rec-1' }],
    rankingHistory: options.ranked ? [{ id: 'hist-1', participant_id: 'part-1' }] : [],
    rankingNotifications: options.ranked ? [{ id: 'notif-1', history_id: 'hist-1' }] : [],
    audit: [] as Array<Record<string, unknown>>,
    events: [] as Array<Record<string, unknown>>,
    history: [] as Array<Record<string, unknown>>,
    progression: { sheet_id: 'sheet-1', pa: 2, pt: 3, pa_received: 2, pt_received: 3, version: 7 },
    sheetVersion: 4,
    commits: [] as Array<Record<string, unknown>>,
  };
  const missingTable = { code: 'PGRST205', message: "Could not find the table 'public.player_admin_audit' in the schema cache" };

  function query(table: string) {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Record<string, unknown> = {};
    const filters: Array<[string, unknown]> = [];
    const inFilters: Array<[string, unknown[]]> = [];
    const match = (row: Record<string, unknown>) =>
      filters.every(([col, value]) => row[col] === value) &&
      inFilters.every(([col, values]) => values.includes(row[col]));
    const run = (): { data: any; error: any } => { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (table === 'player_admin_audit' && !options.auditTable) return { data: null, error: missingTable };
      if (op === 'insert') {
        if (table === 'player_admin_audit' && options.auditFails) {
          return { data: null, error: { code: '42501', message: 'permission denied for table player_admin_audit' } };
        }
        if (table === 'player_ranking_events' && options.eventsFails) {
          return { data: null, error: { code: '42P01', message: 'relation "public.player_ranking_events" does not exist' } };
        }
        if (table === 'player_progression_history' && options.historyFails) {
          return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
        }
        const row = { id: `id-${Math.random()}`, ...payload };
        if (table === 'player_admin_audit') state.audit.push(row);
        if (table === 'player_ranking_events') state.events.push(payload);
        if (table === 'player_progression_history') state.history.push(payload);
        return { data: row, error: null };
      }
      if (op === 'delete') {
        if (table === 'player_ranking_notifications') {
          state.rankingNotifications = state.rankingNotifications.filter((r) => !match(r as Record<string, unknown>));
        }
        if (table === 'player_ranking_history') {
          const ids = state.rankingHistory.filter((r) => match(r as Record<string, unknown>)).map((r) => r.id);
          if (state.rankingNotifications.some((n) => ids.includes(n.history_id))) {
            return { data: null, error: { code: '23503', message: 'update or delete on table "player_ranking_history" violates foreign key constraint' } };
          }
          state.rankingHistory = state.rankingHistory.filter((r) => !ids.includes(r.id));
        }
        if (table === 'player_ranking') {
          const ids = state.ranking.filter((r) => match(r as Record<string, unknown>)).map((r) => r.id);
          if (state.rankingHistory.some((h) => ids.includes(h.participant_id))) {
            return { data: null, error: { code: '23503', message: 'update or delete on table "player_ranking" violates foreign key constraint "player_ranking_history_participant_id_fkey"' } };
          }
          state.ranking = state.ranking.filter((r) => !ids.includes(r.id));
        }
        if (table === 'player_records') {
          const id = filters.find(([col]) => col === 'id')?.[1] as string;
          state.records.delete(id);
          if (id === 'rec-1') state.sheets.delete('sheet-1'); // cascata record_id
        }
        if (table === 'player_character_sheets') {
          const id = filters.find(([col]) => col === 'id')?.[1] as string;
          state.sheets.delete(id);
        }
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
      if (op === 'update' && table === 'player_character_sheets') {
        const versionFilter = filters.find(([col]) => col === 'version')?.[1];
        if (versionFilter !== state.sheetVersion) return { data: null, error: null };
        state.sheetVersion = payload['version'] as number;
        return { data: { id: 'sheet-1', version: state.sheetVersion }, error: null };
      }
      // select
      if (table === 'player_character_sheets') {
        const id = filters.find(([col]) => col === 'id')?.[1] as string;
        return { data: state.sheets.has(id) ? { id } : null, error: null };
      }
      if (table === 'player_ranking') {
        return { data: state.ranking.filter((r) => match(r as Record<string, unknown>)), error: null };
      }
      if (table === 'player_ranking_history') {
        return { data: state.rankingHistory.filter((r) => match(r as Record<string, unknown>)), error: null };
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
      in: (col: string, values: unknown[]) => { inFilters.push([col, values]); return chain; },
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
};

describe('confirmação de exclusão e detecção de erro do PostgREST', () => {
  it('nome confere ignorando caixa, acentos e espaços extras', () => {
    expect(normalizeConfirmName('  LINA   Ventânia ')).toBe('lina ventania');
    expect(confirmNameMatches('lina ventania', 'Lina Ventânia')).toBe(true);
    expect(confirmNameMatches('Lina', 'Lina Ventânia')).toBe(false);
    expect(confirmNameMatches('', 'Lina')).toBe(false);
  });
  it('detecta RPC ausente nos códigos reais, sem confundir com erro de regra', () => {
    expect(isMissingFunctionError({ code: 'PGRST202', message: 'x' })).toBe(true);
    expect(isMissingFunctionError({ code: 'PGRST203', message: 'Could not choose the best candidate function' })).toBe(true);
    expect(isMissingFunctionError({ code: '42883', message: 'function does not exist' })).toBe(true);
    expect(isMissingFunctionError({ message: 'Could not find the function public.admin_delete_sheet in the schema cache' })).toBe(true);
    expect(isMissingFunctionError({ code: '42501', message: 'permission denied for function' })).toBe(false);
    expect(isMissingFunctionError({ message: 'Acesso negado: ação exclusiva do administrador.' })).toBe(false);
    expect(isMissingTableError({ code: 'PGRST205', message: 'x' })).toBe(true);
    expect(isMissingTableError({ code: '42P01', message: 'relation does not exist' })).toBe(true);
    expect(isMissingTableError(null)).toBe(false);
    expect(formatDbError({ code: '23503', message: 'foreign key' })).toBe('[23503] foreign key');
  });
  it('classifica sonda de RPC do diagnóstico sem vazar segredo', () => {
    expect(classifyRpcProbe({ code: 'PGRST202', message: 'Could not find the function' }).exists).toBe(false);
    expect(classifyRpcProbe({ code: '42501', message: 'permission denied for function admin_delete_sheet' }).exists).toBe(true);
    expect(classifyRpcProbe({ message: 'Ficha não encontrada.' }).exists).toBe(true);
    expect(classifyRpcProbe(null).exists).toBe(true);
  });
});

describe('exclusão em cascata sem motivo', () => {
  it('exclui sem motivo, com auditoria alternativa e confirma o sumiço', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(result.auditTable).toBe('player_ranking_events');
    expect(state.sheets.has('sheet-1')).toBe(false);
    expect(state.ranking).toHaveLength(0);
    expect(state.events).toHaveLength(1);
    expect(state.events[0]?.['description']).toBe('');
    expect(result.attempts.some((a) => a.ok && a.step.includes('delete_nagan_sheet'))).toBe(true);
  });
  it('ficha ranqueada com histórico e notificações: limpa na ordem das FKs e exclui', async () => {
    const { client, state } = fakeDb({ auditTable: true, ranked: true });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(state.sheets.has('sheet-1')).toBe(false);
    expect(state.ranking).toHaveLength(0);
    expect(state.rankingHistory).toHaveLength(0);
    expect(state.rankingNotifications).toHaveLength(0);
    expect(result.attempts.filter((a) => a.step.startsWith('ranking')).every((a) => a.ok)).toBe(true);
  });
  it('auditoria falhando nas duas tabelas não bloqueia a exclusão', async () => {
    const { client, state } = fakeDb({ auditTable: true, auditFails: true, eventsFails: true, ranked: true });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(state.sheets.has('sheet-1')).toBe(false);
    expect(result.auditTable).toBeNull();
    expect(result.warnings.join(' ')).toContain('Auditoria não gravada');
    expect(result.warnings.join(' ')).toContain('42501');
  });
  it('RPC delete_nagan_sheet falhando cai para delete direto e exclui', async () => {
    const { client, state } = fakeDb({ auditTable: true, rpcError: 'Access denied' });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(state.sheets.has('sheet-1')).toBe(false);
    expect(result.attempts.some((a) => !a.ok && a.step.includes('delete_nagan_sheet'))).toBe(true);
    expect(result.attempts.some((a) => a.ok && a.step.includes('delete direto'))).toBe(true);
  });
  it('tryWriteAdminAudit devolve aviso com códigos, sem lançar', async () => {
    const { client } = fakeDb({ auditTable: false, eventsFails: true });
    const result = await tryWriteAdminAudit(client, {
      actorId: 'adm-1', sheetId: 'sheet-1', sheetName: 'Lina', action: 'delete-sheet', details: {},
    });
    expect(result.ref).toBeNull();
    expect(result.warning).toContain('PGRST205');
    expect(result.warning).toContain('42P01');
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

describe('PT/PA sem motivo e sem reversão por auditoria', () => {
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
    details: {},
  };
  it('ajusta sem motivo, com guarda de versão, histórico e recebidos', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    const result = await fallbackAdjustPoints(client, input);
    expect(result).toMatchObject({ pa: 7, pt: 2 });
    expect(state.progression).toMatchObject({ pa: 7, pt: 2, pa_received: 7, version: 8 });
    expect(state.history).toHaveLength(1);
    expect(state.history[0]).toMatchObject({ kind: 'admin-adjust', actor_id: 'adm-1', reason: '', pa_after: 7, pt_after: 2 });
  });
  it('histórico falhando não reverte o saldo confirmado; vira aviso', async () => {
    const { client, state } = fakeDb({ auditTable: false, historyFails: true });
    const result = await fallbackAdjustPoints(client, input);
    expect(result).toMatchObject({ pa: 7, pt: 2 });
    expect(state.progression.pa).toBe(7);
    expect(result.warnings.join(' ')).toContain('Histórico de progressão não gravado');
  });
  it('mesma solicitação não credita duas vezes', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    await fallbackAdjustPoints(client, input);
    const again = await fallbackAdjustPoints(client, { ...input, progressionVersion: 8, paBefore: 7, ptBefore: 2 });
    expect(again).toMatchObject({ pa: 7, pt: 2 });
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

describe('atributos sem motivo, com cascata de gravação', () => {
  const input = {
    actorId: 'adm-1',
    sheetId: 'sheet-1',
    sheetName: 'Lina',
    sheetVersion: 4,
    status: 'active',
    sheet: { identity: { name: 'Lina' } },
    resources: { pv: 40 },
    before: { FOR: 2 },
    after: { FOR: 5 },
  };
  it('audita e grava pelo commit_nagan_sheet, sem motivo', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    const result = await fallbackSetAttributes(client, input);
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0]).toMatchObject({ _actor: 'adm-1', _expected_version: 4 });
    expect(state.events).toHaveLength(1);
    expect(state.events[0]?.['description']).toBe('');
    expect(result.attempts.some((a) => a.ok && a.step.includes('commit_nagan_sheet'))).toBe(true);
  });
  it('commit falhando cai para update direto guardado por versão', async () => {
    const { client, state } = fakeDb({ auditTable: true, rpcError: 'function commit_nagan_sheet does not exist' });
    const result = await fallbackSetAttributes(client, input);
    expect(state.sheetVersion).toBe(5);
    expect(result.attempts.some((a) => a.ok && a.step.includes('update direto'))).toBe(true);
  });
  it('versão divergente nos dois caminhos falha com tentativas exatas', async () => {
    const { client } = fakeDb({ auditTable: true, rpcError: 'Version conflict' });
    await expect(fallbackSetAttributes(client, { ...input, sheetVersion: 99 })).rejects.toThrow(/Tentativas:/);
    await expect(fallbackSetAttributes(client, { ...input, sheetVersion: 99 })).rejects.toThrow(/Version conflict/);
  });
});

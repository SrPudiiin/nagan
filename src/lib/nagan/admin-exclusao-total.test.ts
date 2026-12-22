import { describe, expect, it } from 'vitest';
import {
  cleanupCharacterResidues,
  fallbackDeleteOrphanRecord,
  fallbackDeleteSheet,
  listOrphanCharacterRecords,
  orphanCharacterRecords,
  sameCharacterOrphans,
  verifyCharacterFullyDeleted,
  type AdminDbClient,
  type CharacterRecordRow,
} from './admin-fallback';

// Banco falso com as FKs reais que importam para a exclusão total:
// - player_character_sheets.record_id CASCADE (apagar registro apaga ficha)
// - player_party_members.character_id/party_id CASCADE
// - player_ranking.record_id SET NULL (participante sobrevive órfão!)
// - player_ranking_history.participant_id e
//   player_ranking_notifications.history_id SEM cascata (23503)
type Row = Record<string, unknown>;

function fakeDb(options: {
  auditTable?: boolean;
  recordDeleteDeniedIds?: string[];
  rankingDeleteDenied?: boolean;
  rpcDeletesSheetOnly?: boolean;
} = {}) {
  const state = {
    sheets: new Map<string, Row>([
      ['sheet-1', { id: 'sheet-1', record_id: 'rec-1', owner_id: 'user-1' }],
      // Outra ficha válida do mesmo dono/nome: nunca pode ser tocada.
      ['sheet-2', { id: 'sheet-2', record_id: 'rec-valido', owner_id: 'user-1' }],
    ]),
    records: new Map<string, Row>([
      ['rec-1', { id: 'rec-1', kind: 'character', name: 'Lina Ventânia', owner_id: 'user-1', visibility: 'public', created_at: '2026-12-01T00:00:00Z' }],
      // Órfão duplicado do mesmo dono/nome: mantém o personagem em Personagens.
      ['rec-orfao', { id: 'rec-orfao', kind: 'character', name: 'lina ventania', owner_id: 'user-1', visibility: 'public', created_at: '2026-12-02T00:00:00Z' }],
      // Órfão de OUTRO dono com o mesmo nome: personagem de outra pessoa.
      ['rec-outro', { id: 'rec-outro', kind: 'character', name: 'Lina Ventânia', owner_id: 'user-2', visibility: 'public', created_at: '2026-12-03T00:00:00Z' }],
      // Registro válido com ficha do mesmo dono/nome.
      ['rec-valido', { id: 'rec-valido', kind: 'character', name: 'Lina Ventânia', owner_id: 'user-1', visibility: 'public', created_at: '2026-12-04T00:00:00Z' }],
      // Outro kind com o mesmo nome/dono.
      ['rec-criatura', { id: 'rec-criatura', kind: 'creature', name: 'Lina Ventânia', owner_id: 'user-1', visibility: 'public', created_at: '2026-12-05T00:00:00Z' }],
      ['party-1', { id: 'party-1', kind: 'party', name: 'Party Um', owner_id: 'user-1', visibility: 'public', created_at: '2026-12-01T00:00:00Z' }],
    ]),
    ranking: [
      { id: 'part-1', record_id: 'rec-1' },
      { id: 'part-orfao', record_id: 'rec-orfao' },
    ] as Row[],
    rankingHistory: [
      { id: 'hist-1', participant_id: 'part-1' },
      { id: 'hist-orfao', participant_id: 'part-orfao' },
    ] as Row[],
    rankingNotifications: [
      { id: 'notif-1', history_id: 'hist-1' },
      { id: 'notif-orfao', history_id: 'hist-orfao' },
    ] as Row[],
    partyMembers: [
      { id: 'pm-1', party_id: 'party-1', character_id: 'rec-1' },
      { id: 'pm-orfao', party_id: 'party-1', character_id: 'rec-orfao' },
      { id: 'pm-valido', party_id: 'party-1', character_id: 'rec-valido' },
    ] as Row[],
    audit: [] as Row[],
    events: [] as Row[],
  };
  const missingTable = { code: 'PGRST205', message: "Could not find the table 'public.player_admin_audit' in the schema cache" };

  function deleteRecord(id: string) {
    state.records.delete(id);
    for (const [sheetId, sheet] of state.sheets) {
      if (sheet['record_id'] === id) state.sheets.delete(sheetId); // CASCADE
    }
    state.partyMembers = state.partyMembers.filter(
      (m) => m['character_id'] !== id && m['party_id'] !== id,
    ); // CASCADE
    for (const participant of state.ranking) {
      if (participant['record_id'] === id) participant['record_id'] = null; // SET NULL
    }
  }

  function query(table: string) {
    let op: 'select' | 'insert' | 'delete' = 'select';
    let payload: Row = {};
    const filters: Array<[string, unknown]> = [];
    const inFilters: Array<[string, unknown[]]> = [];
    const match = (row: Row) =>
      filters.every(([col, value]) => row[col] === value) &&
      inFilters.every(([col, values]) => values.includes(row[col]));
    const rowsOf = (): Row[] => {
      switch (table) {
        case 'player_character_sheets': return [...state.sheets.values()];
        case 'player_records': return [...state.records.values()];
        case 'player_ranking': return state.ranking;
        case 'player_ranking_history': return state.rankingHistory;
        case 'player_ranking_notifications': return state.rankingNotifications;
        case 'player_party_members': return state.partyMembers;
        case 'player_admin_audit': return state.audit;
        case 'player_ranking_events': return state.events;
        default: return [];
      }
    };
    const run = (): { data: unknown; error: unknown } => {
      if (table === 'player_admin_audit' && !options.auditTable) return { data: null, error: missingTable };
      if (table === 'user_roles') {
        return { data: { expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString() }, error: null };
      }
      if (op === 'insert') {
        const row = { id: `id-${Math.random()}`, ...payload };
        if (table === 'player_admin_audit') state.audit.push(row);
        if (table === 'player_ranking_events') state.events.push(payload);
        return { data: row, error: null };
      }
      if (op === 'delete') {
        const targets = rowsOf().filter(match);
        if (table === 'player_ranking_notifications') {
          state.rankingNotifications = state.rankingNotifications.filter((r) => !match(r));
        } else if (table === 'player_ranking_history') {
          const ids = targets.map((r) => r['id']);
          if (state.rankingNotifications.some((n) => ids.includes(n['history_id']))) {
            return { data: null, error: { code: '23503', message: 'foreign key constraint' } };
          }
          state.rankingHistory = state.rankingHistory.filter((r) => !match(r));
        } else if (table === 'player_ranking') {
          if (options.rankingDeleteDenied) {
            return { data: null, error: { code: '42501', message: 'permission denied for table player_ranking' } };
          }
          const ids = targets.map((r) => r['id']);
          if (state.rankingHistory.some((h) => ids.includes(h['participant_id']))) {
            return { data: null, error: { code: '23503', message: 'foreign key constraint "player_ranking_history_participant_id_fkey"' } };
          }
          state.ranking = state.ranking.filter((r) => !match(r));
        } else if (table === 'player_party_members') {
          state.partyMembers = state.partyMembers.filter((r) => !match(r));
        } else if (table === 'player_records') {
          for (const target of targets) {
            if (options.recordDeleteDeniedIds?.includes(target['id'] as string)) {
              return { data: null, error: { code: '42501', message: 'permission denied for table player_records' } };
            }
            deleteRecord(target['id'] as string);
          }
        } else if (table === 'player_character_sheets') {
          for (const target of targets) state.sheets.delete(target['id'] as string);
        }
        return { data: null, error: null };
      }
      return { data: rowsOf().filter(match), error: null };
    };
    const chain: Record<string, unknown> = {
      insert: (value: Row) => { op = 'insert'; payload = value; return chain; },
      delete: () => { op = 'delete'; return chain; },
      select: () => chain,
      eq: (col: string, value: unknown) => { filters.push([col, value]); return chain; },
      in: (col: string, values: unknown[]) => { inFilters.push([col, values]); return chain; },
      order: () => chain,
      limit: () => chain,
      single: async () => {
        const result = run();
        const data = Array.isArray(result.data) ? (result.data[0] ?? null) : result.data;
        return { data, error: result.error };
      },
      maybeSingle: async () => {
        const result = run();
        const data = Array.isArray(result.data) ? (result.data[0] ?? null) : result.data;
        return { data, error: result.error };
      },
      then: (resolve: (value: unknown) => void) => resolve(run()),
    };
    return chain;
  }

  const client: AdminDbClient = {
    from: (table: string) => query(table),
    rpc: async (fn: string, args?: Record<string, unknown>) => {
      if (fn === 'delete_nagan_sheet') {
        const sheet = state.sheets.get(args?.['_id'] as string);
        if (sheet && !options.rpcDeletesSheetOnly && sheet['record_id']) {
          deleteRecord(sheet['record_id'] as string); // 0002: apaga o registro
        } else if (sheet) {
          state.sheets.delete(sheet['id'] as string);
        }
      }
      return { data: args?.['_id'] ?? null, error: null };
    },
  };
  return { client, state };
}

const deleteInput = {
  actorId: 'adm-1',
  sheetId: 'sheet-1',
  sheetName: 'Lina Ventânia',
  ownerId: 'user-1',
  status: 'active',
  recordId: 'rec-1',
};

describe('órfãos: quem entra e quem nunca entra', () => {
  const records = [
    { id: 'a', kind: 'character', name: 'Lina Ventânia', owner_id: 'user-1', visibility: 'public', created_at: '2026-01-01' },
    { id: 'b', kind: 'character', name: 'lina ventania', owner_id: 'user-1', visibility: 'public', created_at: '2026-01-02' },
    { id: 'c', kind: 'character', name: 'Lina Ventânia', owner_id: 'user-2', visibility: 'public', created_at: '2026-01-03' },
    { id: 'd', kind: 'creature', name: 'Lina Ventânia', owner_id: 'user-1', visibility: 'public', created_at: '2026-01-04' },
    { id: 'e', kind: 'character', name: 'Outro Nome', owner_id: 'user-1', visibility: 'public', created_at: '2026-01-05' },
  ] as CharacterRecordRow[];
  it('órfão é personagem sem ficha; com ficha e outro kind ficam fora', () => {
    expect(orphanCharacterRecords(records, new Set(['a'])).map((o) => o.id)).toEqual(['b', 'c', 'e']);
  });
  it('mesmo personagem = mesmo dono + mesmo nome normalizado + sem ficha', () => {
    const orphans = sameCharacterOrphans(records, new Set(['a']), {
      ownerId: 'user-1',
      name: 'Lina Ventânia',
    });
    expect(orphans.map((o) => o.id)).toEqual(['b']); // c é de outro dono, d é criatura
  });
});

describe('exclusão total pelo ADM', () => {
  it('ficha + registro + ranking + party + órfão duplicado somem; válido e outro dono ficam', async () => {
    const { client, state } = fakeDb({ auditTable: true });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(result.orphansCleaned).toBe(1);
    expect(state.sheets.has('sheet-1')).toBe(false);
    expect(state.records.has('rec-1')).toBe(false);
    expect(state.records.has('rec-orfao')).toBe(false); // não mantém em Personagens
    expect(state.ranking).toHaveLength(0);
    expect(state.rankingHistory).toHaveLength(0);
    expect(state.rankingNotifications).toHaveLength(0);
    expect(state.partyMembers.map((m) => m['id'])).toEqual(['pm-valido']);
    // Intocados: outra ficha válida, órfão de outro dono, criatura, party.
    expect(state.sheets.has('sheet-2')).toBe(true);
    expect(state.records.has('rec-valido')).toBe(true);
    expect(state.records.has('rec-outro')).toBe(true);
    expect(state.records.has('rec-criatura')).toBe(true);
    expect(state.records.has('party-1')).toBe(true);
    expect(result.attempts.some((a) => a.ok && a.step === 'verificação de exclusão completa')).toBe(true);
  });

  it('RPC que apaga só a ficha: registro vinculado remanescente também é limpo', async () => {
    const { client, state } = fakeDb({ auditTable: true, rpcDeletesSheetOnly: true });
    const result = await fallbackDeleteSheet(client, deleteInput);
    expect(state.records.has('rec-1')).toBe(false);
    expect(state.records.has('rec-orfao')).toBe(false);
    expect(result.orphansCleaned).toBe(1);
  });

  it('resíduo que não deu para limpar vira erro exato, nunca sucesso parcial', async () => {
    const { client, state } = fakeDb({ auditTable: true, recordDeleteDeniedIds: ['rec-orfao'] });
    await expect(fallbackDeleteSheet(client, deleteInput)).rejects.toThrow(/exclusão do personagem .* ficou incompleta/);
    await expect(fallbackDeleteSheet(client, deleteInput)).rejects.toThrow(/rec-orfao/);
    // A ficha caiu, mas o órfão continua — e foi denunciado, não escondido.
    expect(state.sheets.has('sheet-1')).toBe(false);
    expect(state.records.has('rec-orfao')).toBe(true);
  });

  it('verificação detecta participante do ranking órfão via SET NULL (por id)', async () => {
    const { client, state } = fakeDb({ auditTable: true, rankingDeleteDenied: true });
    const attempts: Array<{ step: string; ok: boolean; detail: string }> = [];
    state.sheets.delete('sheet-1'); // ficha já apagada; sobrou o registro
    // Simula caminho sem permissão no ranking (sessão ADM autenticada):
    // registro apaga, record_id vira NULL, participante continua.
    const cleanup = await cleanupCharacterResidues(
      client,
      { sheetId: 'sheet-1', recordId: 'rec-1', ownerId: 'user-1', name: 'Lina Ventânia' },
      attempts,
    );
    expect(state.records.has('rec-1')).toBe(false);
    expect(state.ranking.some((p) => p['record_id'] === null)).toBe(true);
    expect(cleanup.residues.join(' ')).toMatch(/participante do ranking/);
  });

  it('verifyCharacterFullyDeleted lista cada fonte que sobrou', async () => {
    const { client } = fakeDb({ auditTable: true });
    const residues = await verifyCharacterFullyDeleted(client, {
      sheetId: 'sheet-1',
      recordIds: ['rec-1'],
      ownerId: 'user-1',
      name: 'Lina Ventânia',
    });
    const text = residues.join('; ');
    expect(text).toMatch(/player_character_sheets/);
    expect(text).toMatch(/player_records rec-1/);
    expect(text).toMatch(/player_ranking record_id=rec-1/);
    expect(text).toMatch(/player_party_members character_id=rec-1/);
    expect(text).toMatch(/registro órfão do mesmo personagem/);
    expect(text).not.toMatch(/rec-outro/); // outro dono não é resíduo
  });
});

describe('limpeza de órfãos já existentes', () => {
  it('lista só registros de personagem sem ficha', async () => {
    const { client } = fakeDb({ auditTable: true });
    const orphans = await listOrphanCharacterRecords(client);
    expect(orphans.map((o) => o.id)).toEqual(['rec-orfao', 'rec-outro']);
    expect(orphans[0]).toMatchObject({ name: 'lina ventania', ownerId: 'user-1', visibility: 'public' });
  });

  it('exclui órfão sem motivo, com ranking/party, e verifica que sumiu', async () => {
    const { client, state } = fakeDb({ auditTable: false });
    const result = await fallbackDeleteOrphanRecord(client, {
      actorId: 'adm-1',
      recordId: 'rec-orfao',
      confirmName: 'LINA VENTANIA',
    });
    expect(result.name).toBe('lina ventania');
    expect(state.records.has('rec-orfao')).toBe(false);
    expect(state.ranking.map((p) => p['id'])).toEqual(['part-1']);
    expect(state.partyMembers.some((m) => m['character_id'] === 'rec-orfao')).toBe(false);
    expect(state.events).toHaveLength(1); // auditoria alternativa, motivo vazio
    expect(state.events[0]?.['description']).toBe('');
    // Ficha e registro válido intocados.
    expect(state.sheets.has('sheet-1')).toBe(true);
    expect(state.records.has('rec-1')).toBe(true);
  });

  it('recusa registro com ficha, outro kind e nome errado — sem apagar nada', async () => {
    const { client, state } = fakeDb({ auditTable: true });
    await expect(
      fallbackDeleteOrphanRecord(client, { actorId: 'adm-1', recordId: 'rec-1', confirmName: 'Lina Ventânia' }),
    ).rejects.toThrow(/tem ficha de personagem vinculada/);
    await expect(
      fallbackDeleteOrphanRecord(client, { actorId: 'adm-1', recordId: 'rec-criatura', confirmName: 'Lina Ventânia' }),
    ).rejects.toThrow(/não personagem/);
    await expect(
      fallbackDeleteOrphanRecord(client, { actorId: 'adm-1', recordId: 'rec-orfao', confirmName: 'Nome Errado' }),
    ).rejects.toThrow(/não confere/);
    expect(state.records.size).toBe(6);
    expect(state.ranking).toHaveLength(2);
  });

  it('órfão que não apaga reporta resíduo em vez de sucesso', async () => {
    const { client, state } = fakeDb({ auditTable: true, recordDeleteDeniedIds: ['rec-orfao'] });
    await expect(
      fallbackDeleteOrphanRecord(client, { actorId: 'adm-1', recordId: 'rec-orfao', confirmName: 'lina ventania' }),
    ).rejects.toThrow(/Exclusão incompleta do registro/);
    expect(state.records.has('rec-orfao')).toBe(true);
  });
});

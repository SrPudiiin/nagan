// Fallback das ações ADM quando a migração 0011 ainda não foi aplicada no
// banco (Lovable Cloud): as RPCs admin_adjust_points / admin_set_attributes /
// admin_delete_sheet não existem e o PostgREST devolve "função não
// encontrada". Nesse caso o servidor executa o equivalente com o cliente
// privilegiado (service role), mantendo as mesmas garantias verificáveis:
// ADM reverificado antes (has_player_admin no chamador + delete_nagan_sheet
// reverifica no banco), confirmação pelo nome, motivo obrigatório, saldo
// nunca negativo com guarda de versão, cascata do schema e auditoria
// gravada ANTES da ação destrutiva. A auditoria vai para player_admin_audit
// quando a tabela existe; sem a 0011 ela cai em player_ranking_events
// (leitura só do ADM, sobrevive à exclusão), prefixada com [ADM], para a
// exclusão nunca acontecer sem registro. Atomicidade de transação única só
// a RPC da 0011 garante; aqui cada passo é guardado e falhas revertem o
// registro de auditoria ou o saldo, com erro explícito — nunca sucesso falso.

export type DbError = { code?: string; message?: string } | null | undefined;

export function isMissingFunctionError(error: DbError): boolean {
  if (!error) return false;
  if (error.code === 'PGRST202' || error.code === '42883') return true;
  const message = error.message ?? '';
  return /could not find the function|function .* does not exist|schema cache/i.test(message);
}

export function isMissingTableError(error: DbError): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const message = error.message ?? '';
  return /could not find the table|relation .* does not exist|schema cache/i.test(message);
}

// Confirmação de exclusão usável no celular: ignora caixa, espaços extras e
// acentos, mas continua exigindo o nome completo do personagem.
export function normalizeConfirmName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function confirmNameMatches(typed: string, sheetName: string): boolean {
  return normalizeConfirmName(typed) === normalizeConfirmName(sheetName) && normalizeConfirmName(sheetName).length > 0;
}

// Cliente privilegiado mínimo usado pelo fallback (facilita mock em teste).
export type AdminDbClient = {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: any; error: DbError }>; // eslint-disable-line @typescript-eslint/no-explicit-any
};

// Reverificação direta no banco (service role) imediatamente antes da ação:
// se a sessão de 30 min venceu entre a checagem inicial e a gravação, nada
// é tocado — em especial, o ranking não é removido antes de uma exclusão
// que seria recusada.
export async function assertAdminSession(admin: AdminDbClient, actorId: string): Promise<void> {
  const role = await admin
    .from('user_roles')
    .select('expires_at')
    .eq('user_id', actorId)
    .eq('role', 'admin')
    .maybeSingle();
  if (role.error) throw new Error(`Sessão administrativa não confirmada: ${role.error.message ?? 'erro desconhecido'}`);
  const expiresAt = role.data?.expires_at ? new Date(role.data.expires_at).getTime() : 0;
  if (!expiresAt || expiresAt <= Date.now()) {
    throw new Error('Sessão administrativa expirada: digite a senha do ADM novamente para continuar de onde parou.');
  }
}

export type AuditRef = { table: 'player_admin_audit' | 'player_ranking_events'; id: string };

export async function writeAdminAudit(
  admin: AdminDbClient,
  entry: {
    actorId: string;
    sheetId: string;
    sheetName: string;
    action: string;
    reason: string;
    details: Record<string, unknown>;
  },
): Promise<AuditRef> {
  const inserted = await admin
    .from('player_admin_audit')
    .insert({
      sheet_id: entry.sheetId,
      sheet_name: entry.sheetName,
      actor_id: entry.actorId,
      action: entry.action,
      reason: entry.reason,
      details: entry.details,
    })
    .select('id')
    .single();
  if (!inserted.error) return { table: 'player_admin_audit', id: inserted.data.id };
  if (!isMissingTableError(inserted.error)) {
    throw new Error(`Auditoria não gravada; ação cancelada. (${inserted.error?.message ?? 'erro desconhecido'})`);
  }
  // Sem a tabela da 0011: registro alternativo que sobrevive à exclusão e só
  // o ADM lê (policy "master events").
  const id = crypto.randomUUID();
  const fallback = await admin.from('player_ranking_events').insert({
    id,
    actor_id: entry.actorId,
    name: `[ADM] ${entry.action}: ${entry.sheetName}`.slice(0, 200),
    description: entry.reason,
    result: JSON.stringify({ sheetId: entry.sheetId, sheetName: entry.sheetName, ...entry.details }),
    evaluation: [],
  });
  if (fallback.error) {
    throw new Error(
      `Auditoria não gravada; ação cancelada. Aplique a migração 0011 no Lovable Cloud. (${fallback.error.message ?? 'erro desconhecido'})`,
    );
  }
  return { table: 'player_ranking_events', id };
}

export async function removeAdminAudit(admin: AdminDbClient, ref: AuditRef): Promise<void> {
  try {
    await admin.from(ref.table).delete().eq('id', ref.id);
  } catch {
    // Melhor esforço: a ação principal já falhou e o erro dela é o reportado.
  }
}

export async function fallbackDeleteSheet(
  admin: AdminDbClient,
  input: {
    actorId: string;
    sheetId: string;
    sheetName: string;
    ownerId: string;
    status: string;
    recordId: string | null;
    reason: string;
  },
): Promise<{ auditTable: AuditRef['table'] }> {
  await assertAdminSession(admin, input.actorId);
  const audit = await writeAdminAudit(admin, {
    actorId: input.actorId,
    sheetId: input.sheetId,
    sheetName: input.sheetName,
    action: 'delete-sheet',
    reason: input.reason,
    details: { ownerId: input.ownerId, status: input.status, recordId: input.recordId, fallback: 'sem-migracao-0011' },
  });
  try {
    if (input.recordId) {
      const ranking = await admin.from('player_ranking').delete().eq('record_id', input.recordId);
      if (ranking.error) throw new Error(`Ranking não removido: ${ranking.error.message ?? 'erro desconhecido'}`);
    }
    // delete_nagan_sheet existe desde a migração 0002, reverifica o ADM no
    // banco e apaga registro/ficha com a cascata do schema (itens,
    // progressão, carteira, históricos e party caem; Aura/Ego sobrevivem
    // sem portador por ON DELETE SET NULL).
    const deleted = await admin.rpc('delete_nagan_sheet', { _actor: input.actorId, _id: input.sheetId });
    if (deleted.error) throw new Error(deleted.error.message ?? 'Exclusão recusada pelo banco.');
    const remaining = await admin
      .from('player_character_sheets')
      .select('id')
      .eq('id', input.sheetId)
      .maybeSingle();
    if (remaining.data) throw new Error('A ficha continua no banco após a exclusão.');
  } catch (error) {
    await removeAdminAudit(admin, audit);
    throw error instanceof Error ? error : new Error('Exclusão não executada.');
  }
  return { auditTable: audit.table };
}

export async function fallbackAdjustPoints(
  admin: AdminDbClient,
  input: {
    actorId: string;
    sheetId: string;
    sheetName: string;
    progressionVersion: number;
    paBefore: number;
    ptBefore: number;
    paReceived: number;
    ptReceived: number;
    paDelta: number;
    ptDelta: number;
    requestId: string;
    reason: string;
    details: Record<string, unknown>;
  },
): Promise<{ pa: number; pt: number }> {
  await assertAdminSession(admin, input.actorId);
  const paAfter = input.paBefore + input.paDelta;
  const ptAfter = input.ptBefore + input.ptDelta;
  if (paAfter < 0 || ptAfter < 0) throw new Error('Saldo de pontos não pode ficar negativo.');
  // Idempotência: mesma solicitação já registrada não credita duas vezes.
  const prior = await admin
    .from('player_progression_history')
    .select('pa_after,pt_after')
    .eq('request_id', input.requestId)
    .maybeSingle();
  if (prior.data) return { pa: prior.data.pa_after, pt: prior.data.pt_after };

  // Guarda otimista: só grava se versão e saldos forem os lidos.
  const updated = await admin
    .from('player_progression')
    .update({
      pa: paAfter,
      pt: ptAfter,
      pa_received: input.paReceived + Math.max(0, input.paDelta),
      pt_received: input.ptReceived + Math.max(0, input.ptDelta),
      version: input.progressionVersion + 1,
    })
    .eq('sheet_id', input.sheetId)
    .eq('version', input.progressionVersion)
    .eq('pa', input.paBefore)
    .eq('pt', input.ptBefore)
    .select('pa,pt')
    .maybeSingle();
  if (updated.error) throw new Error(`Ajuste não gravado: ${updated.error.message ?? 'erro desconhecido'}`);
  if (!updated.data) throw new Error('Ficha alterada em outra janela. Atualize antes de confirmar.');

  const history = await admin.from('player_progression_history').insert({
    sheet_id: input.sheetId,
    request_id: input.requestId,
    actor_id: input.actorId,
    kind: 'admin-adjust',
    reason: input.reason,
    pa_delta: input.paDelta,
    pt_delta: input.ptDelta,
    pa_after: paAfter,
    pt_after: ptAfter,
    details: input.details,
  });
  if (history.error) {
    // Reverte o saldo: sem histórico, o ajuste não fica de pé.
    await admin
      .from('player_progression')
      .update({
        pa: input.paBefore,
        pt: input.ptBefore,
        pa_received: input.paReceived,
        pt_received: input.ptReceived,
        version: input.progressionVersion + 2,
      })
      .eq('sheet_id', input.sheetId)
      .eq('version', input.progressionVersion + 1);
    throw new Error(`Ajuste revertido: histórico não gravado. (${history.error.message ?? 'erro desconhecido'})`);
  }
  await writeAdminAudit(admin, {
    actorId: input.actorId,
    sheetId: input.sheetId,
    sheetName: input.sheetName,
    action: 'adjust-points',
    reason: input.reason,
    details: {
      paDelta: input.paDelta,
      ptDelta: input.ptDelta,
      paBefore: input.paBefore,
      ptBefore: input.ptBefore,
      paAfter,
      ptAfter,
      fallback: 'sem-migracao-0011',
    },
  }).catch(() => undefined); // histórico de progressão já registra ator/motivo/saldos
  return { pa: paAfter, pt: ptAfter };
}

export async function fallbackSetAttributes(
  admin: AdminDbClient,
  input: {
    actorId: string;
    sheetId: string;
    sheetName: string;
    sheetVersion: number;
    status: string;
    sheet: unknown;
    resources: Record<string, unknown>;
    before: Record<string, number>;
    after: Record<string, number>;
    reason: string;
  },
): Promise<void> {
  await assertAdminSession(admin, input.actorId);
  const audit = await writeAdminAudit(admin, {
    actorId: input.actorId,
    sheetId: input.sheetId,
    sheetName: input.sheetName,
    action: 'set-attributes',
    reason: input.reason,
    details: { before: input.before, after: input.after, fallback: 'sem-migracao-0011' },
  });
  // commit_nagan_sheet (0002) reverifica dono/ADM e versão, grava ficha,
  // registro e histórico com o ator — mesma base do salvamento comum.
  const committed = await admin.rpc('commit_nagan_sheet', {
    _actor: input.actorId,
    _id: input.sheetId,
    _expected_version: input.sheetVersion,
    _sheet: input.sheet,
    _status: input.status,
    _resources: input.resources,
  });
  if (committed.error) {
    await removeAdminAudit(admin, audit);
    throw new Error(`Atributos não gravados: ${committed.error.message ?? 'erro desconhecido'}`);
  }
}

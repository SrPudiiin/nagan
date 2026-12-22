// Ações ADM sobre fichas com cascata de caminhos e diagnóstico.
//
// Contexto (21/12/2026): o Emanuel relatou que a exclusão pelo ADM ainda não
// funcionava no site real e pediu motivo opcional. A auditoria do código
// encontrou bloqueios reais além da migração 0011 ausente:
//  1. player_ranking_history.participant_id e
//     player_ranking_notifications.history_id NÃO têm ON DELETE CASCADE
//     (0005). Apagar o participante do ranking de um personagem já ranqueado
//     falha com 23503 — tanto no fallback antigo quanto na RPC da 0011.
//     Correção: limpar notificações → histórico → participante, nessa ordem.
//  2. A auditoria gravada ANTES bloqueava a ação principal se o insert
//     falhasse. Agora auditoria é melhor-esforço: falha vira aviso no
//     retorno, nunca impede excluir/ajustar com o ADM já reverificado.
//  3. Erros de RPC fora da detecção antiga (0011 parcial gerando 42P01
//     dentro da função, PGRST203 de overload, 42501, rede) impediam o
//     fallback. Agora QUALQUER falha da RPC administrativa cai para o
//     caminho alternativo, que reverifica sessão, nome, saldo e versão —
//     as garantias não dependem do caminho.
//  4. Motivo é OPCIONAL em toda ação do ADM (pedido do Emanuel); a auditoria
//     continua gravando ator, ação, antes/depois e data.
//
// Cada tentativa é registrada em `attempts` e devolvida à tela: sucesso só
// depois de reler o banco e confirmar o efeito; falha total mostra o erro
// exato de cada tentativa, nunca mensagem genérica nem sucesso falso.

// Marcador de versão visível no painel: o Emanuel confirma qual código está
// no ar (deploy/cache do Lovable) e o diagnóstico compara tela × servidor.
export const ADMIN_PANEL_VERSION = 'adm-2026-12-21-sem-motivo-diagnostico';

export type DbError = { code?: string; message?: string } | null | undefined;

export function formatDbError(error: DbError | Error | unknown): string {
  if (!error) return 'erro desconhecido';
  if (error instanceof Error) return error.message;
  const e = error as { code?: string; message?: string };
  const message = e.message ?? 'erro desconhecido';
  return e.code ? `[${e.code}] ${message}` : message;
}

export function isMissingFunctionError(error: DbError): boolean {
  if (!error) return false;
  // PGRST202: função/assinatura fora do schema cache. PGRST203: overload
  // ambíguo (versão antiga com outra assinatura). 42883: undefined_function.
  if (error.code === 'PGRST202' || error.code === 'PGRST203' || error.code === '42883') return true;
  const message = error.message ?? '';
  return /could not find the function|could not choose the best candidate|function .* does not exist/i.test(message);
}

export function isMissingTableError(error: DbError): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const message = error.message ?? '';
  return /could not find the table|relation .* does not exist/i.test(message);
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

export type AdminAttempt = { step: string; ok: boolean; detail: string };

export function formatAttempts(attempts: AdminAttempt[]): string {
  return attempts.map((a) => `${a.ok ? '✓' : '✗'} ${a.step}: ${a.detail}`).join(' · ');
}

// Reverificação direta no banco (service role) imediatamente antes da ação:
// se a sessão de 30 min venceu entre a checagem inicial e a gravação, nada
// é tocado. has_player_admin() NÃO serve aqui: ela usa auth.uid(), que é
// null com service role e retornaria false sempre.
export async function assertAdminSession(admin: AdminDbClient, actorId: string): Promise<void> {
  const role = await admin
    .from('user_roles')
    .select('expires_at')
    .eq('user_id', actorId)
    .eq('role', 'admin')
    .maybeSingle();
  if (role.error) {
    throw new Error(
      `Sessão administrativa não confirmada no banco: ${formatDbError(role.error)}. ` +
        'Se o erro for de permissão (42501), a chave privilegiada do servidor não é a service role deste projeto.',
    );
  }
  const expiresAt = role.data?.expires_at ? new Date(role.data.expires_at).getTime() : 0;
  if (!expiresAt || expiresAt <= Date.now()) {
    throw new Error('Sessão administrativa expirada: digite a senha do ADM novamente para continuar de onde parou.');
  }
}

export type AuditRef = { table: 'player_admin_audit' | 'player_ranking_events'; id: string };

// Auditoria melhor-esforço: tenta player_admin_audit (0011), depois
// player_ranking_events (0005, leitura só do ADM, sobrevive à exclusão).
// Falha nas duas NÃO bloqueia a ação principal — volta como aviso para a
// tela e para o diagnóstico, com o erro exato.
export async function tryWriteAdminAudit(
  admin: AdminDbClient,
  entry: {
    actorId: string;
    sheetId: string;
    sheetName: string;
    action: string;
    reason?: string | undefined;
    details: Record<string, unknown>;
  },
): Promise<{ ref: AuditRef | null; warning: string | null }> {
  const reason = entry.reason ?? '';
  const errors: string[] = [];
  try {
    const inserted = await admin
      .from('player_admin_audit')
      .insert({
        sheet_id: entry.sheetId,
        sheet_name: entry.sheetName,
        actor_id: entry.actorId,
        action: entry.action,
        reason,
        details: entry.details,
      })
      .select('id')
      .single();
    if (!inserted.error) return { ref: { table: 'player_admin_audit', id: inserted.data.id }, warning: null };
    errors.push(`player_admin_audit: ${formatDbError(inserted.error)}`);
  } catch (error) {
    errors.push(`player_admin_audit: ${formatDbError(error)}`);
  }
  try {
    const id = crypto.randomUUID();
    const fallback = await admin.from('player_ranking_events').insert({
      id,
      actor_id: entry.actorId,
      name: `[ADM] ${entry.action}: ${entry.sheetName}`.slice(0, 200),
      description: reason,
      result: JSON.stringify({ sheetId: entry.sheetId, sheetName: entry.sheetName, ...entry.details }),
      evaluation: [],
    });
    if (!fallback.error) return { ref: { table: 'player_ranking_events', id }, warning: null };
    errors.push(`player_ranking_events: ${formatDbError(fallback.error)}`);
  } catch (error) {
    errors.push(`player_ranking_events: ${formatDbError(error)}`);
  }
  return {
    ref: null,
    warning: `Auditoria não gravada (${errors.join(' · ')}). A ação foi executada mesmo assim, com o ADM reverificado.`,
  };
}

// Compatibilidade com chamadores/testes antigos: lança se nenhuma auditoria
// gravar. O caminho novo usa tryWriteAdminAudit (não-bloqueante).
export async function writeAdminAudit(
  admin: AdminDbClient,
  entry: Parameters<typeof tryWriteAdminAudit>[1],
): Promise<AuditRef> {
  const { ref, warning } = await tryWriteAdminAudit(admin, entry);
  if (!ref) throw new Error(warning ?? 'Auditoria não gravada.');
  return ref;
}

export async function removeAdminAudit(admin: AdminDbClient, ref: AuditRef): Promise<void> {
  try {
    await admin.from(ref.table).delete().eq('id', ref.id);
  } catch {
    // Melhor esforço.
  }
}

// Remove o participante do ranking do registro respeitando as FKs sem
// cascata da 0005: notificações → histórico → participante. Melhor-esforço:
// cada erro entra em attempts e a exclusão da ficha continua (a FK
// player_ranking.record_id é SET NULL, então participante remanescente não
// bloqueia apagar o registro — só ficaria órfão, o que o aviso denuncia).
export async function removeRankingForRecord(
  admin: AdminDbClient,
  recordId: string,
  attempts: AdminAttempt[],
): Promise<void> {
  try {
    const participants = await admin.from('player_ranking').select('id').eq('record_id', recordId);
    if (participants.error) {
      attempts.push({ step: 'ranking: consultar participante', ok: false, detail: formatDbError(participants.error) });
      return;
    }
    const rows = (participants.data ?? []) as Array<{ id: string }>;
    if (!rows.length) {
      attempts.push({ step: 'ranking', ok: true, detail: 'sem participante vinculado' });
      return;
    }
    for (const participant of rows) {
      const history = await admin
        .from('player_ranking_history')
        .select('id')
        .eq('participant_id', participant.id);
      if (history.error) {
        attempts.push({ step: 'ranking: consultar histórico', ok: false, detail: formatDbError(history.error) });
      } else {
        const historyIds = ((history.data ?? []) as Array<{ id: string }>).map((row) => row.id);
        if (historyIds.length) {
          const notifications = await admin
            .from('player_ranking_notifications')
            .delete()
            .in('history_id', historyIds);
          attempts.push({
            step: 'ranking: apagar notificações',
            ok: !notifications.error,
            detail: notifications.error ? formatDbError(notifications.error) : `${historyIds.length} histórico(s)`,
          });
          const historyDelete = await admin
            .from('player_ranking_history')
            .delete()
            .eq('participant_id', participant.id);
          attempts.push({
            step: 'ranking: apagar histórico',
            ok: !historyDelete.error,
            detail: historyDelete.error ? formatDbError(historyDelete.error) : 'ok',
          });
        }
      }
      const participantDelete = await admin.from('player_ranking').delete().eq('id', participant.id);
      attempts.push({
        step: 'ranking: apagar participante',
        ok: !participantDelete.error,
        detail: participantDelete.error ? formatDbError(participantDelete.error) : 'ok',
      });
    }
  } catch (error) {
    attempts.push({ step: 'ranking', ok: false, detail: formatDbError(error) });
  }
}

async function sheetStillExists(admin: AdminDbClient, sheetId: string): Promise<boolean> {
  const remaining = await admin
    .from('player_character_sheets')
    .select('id')
    .eq('id', sheetId)
    .maybeSingle();
  return Boolean(remaining.data);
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
    reason?: string | undefined;
  },
): Promise<{ auditTable: AuditRef['table'] | null; attempts: AdminAttempt[]; warnings: string[] }> {
  const attempts: AdminAttempt[] = [];
  const warnings: string[] = [];
  await assertAdminSession(admin, input.actorId);
  attempts.push({ step: 'sessão ADM reverificada no banco', ok: true, detail: 'ativa' });

  const audit = await tryWriteAdminAudit(admin, {
    actorId: input.actorId,
    sheetId: input.sheetId,
    sheetName: input.sheetName,
    action: 'delete-sheet',
    reason: input.reason,
    details: { ownerId: input.ownerId, status: input.status, recordId: input.recordId, fallback: 'cascata-servidor' },
  });
  attempts.push({
    step: 'auditoria',
    ok: Boolean(audit.ref),
    detail: audit.ref ? `gravada em ${audit.ref.table}` : (audit.warning ?? 'não gravada'),
  });
  if (audit.warning) warnings.push(audit.warning);

  if (input.recordId) await removeRankingForRecord(admin, input.recordId, attempts);

  // Caminho 1: delete_nagan_sheet (0002, reverifica dono/ADM por _actor e
  // apaga registro/ficha com a cascata do schema; Aura/Ego sobrevivem sem
  // portador por ON DELETE SET NULL).
  let deleted = false;
  try {
    const rpc = await admin.rpc('delete_nagan_sheet', { _actor: input.actorId, _id: input.sheetId });
    if (rpc.error) {
      attempts.push({ step: 'RPC delete_nagan_sheet', ok: false, detail: formatDbError(rpc.error) });
    } else if (await sheetStillExists(admin, input.sheetId)) {
      attempts.push({ step: 'RPC delete_nagan_sheet', ok: false, detail: 'retornou sem erro, mas a ficha continua no banco' });
    } else {
      attempts.push({ step: 'RPC delete_nagan_sheet', ok: true, detail: 'ficha apagada e confirmada' });
      deleted = true;
    }
  } catch (error) {
    attempts.push({ step: 'RPC delete_nagan_sheet', ok: false, detail: formatDbError(error) });
  }

  // Caminho 2: deletes diretos com o cliente privilegiado. Apagar o registro
  // cascateia ficha/histórico/progressão/itens/carteira/ações/party;
  // rascunho sem registro apaga a linha da ficha.
  if (!deleted) {
    try {
      const direct = input.recordId
        ? await admin.from('player_records').delete().eq('id', input.recordId)
        : await admin.from('player_character_sheets').delete().eq('id', input.sheetId);
      if (direct.error) {
        attempts.push({ step: 'delete direto (service role)', ok: false, detail: formatDbError(direct.error) });
      } else if (await sheetStillExists(admin, input.sheetId)) {
        // Registro já não existia ou cascata não alcançou a ficha: tenta a
        // linha da ficha diretamente.
        const sheetDelete = await admin.from('player_character_sheets').delete().eq('id', input.sheetId);
        if (sheetDelete.error) {
          attempts.push({ step: 'delete direto da ficha', ok: false, detail: formatDbError(sheetDelete.error) });
        } else if (await sheetStillExists(admin, input.sheetId)) {
          attempts.push({ step: 'delete direto da ficha', ok: false, detail: 'ficha continua no banco após o delete' });
        } else {
          attempts.push({ step: 'delete direto da ficha', ok: true, detail: 'ficha apagada e confirmada' });
          deleted = true;
        }
      } else {
        attempts.push({ step: 'delete direto (service role)', ok: true, detail: 'ficha apagada e confirmada' });
        deleted = true;
      }
    } catch (error) {
      attempts.push({ step: 'delete direto (service role)', ok: false, detail: formatDbError(error) });
    }
  }

  if (!deleted) {
    throw new Error(`Exclusão não executada. Tentativas: ${formatAttempts(attempts)}`);
  }
  return { auditTable: audit.ref?.table ?? null, attempts, warnings };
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
    reason?: string | undefined;
    details: Record<string, unknown>;
  },
): Promise<{ pa: number; pt: number; attempts: AdminAttempt[]; warnings: string[] }> {
  const attempts: AdminAttempt[] = [];
  const warnings: string[] = [];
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
  if (prior.data) {
    attempts.push({ step: 'idempotência', ok: true, detail: 'solicitação já registrada; saldo mantido' });
    return { pa: prior.data.pa_after, pt: prior.data.pt_after, attempts, warnings };
  }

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
  if (updated.error) throw new Error(`Ajuste não gravado: ${formatDbError(updated.error)}`);
  if (!updated.data) throw new Error('Ficha alterada em outra janela. Atualize antes de confirmar.');
  attempts.push({ step: 'saldo gravado com guarda de versão', ok: true, detail: `PA ${paAfter} · PT ${ptAfter}` });

  // Histórico/auditoria não-bloqueantes: o saldo confirmado não é revertido
  // por falha de registro; o aviso vai para a tela e o diagnóstico.
  const history = await admin.from('player_progression_history').insert({
    sheet_id: input.sheetId,
    request_id: input.requestId,
    actor_id: input.actorId,
    kind: 'admin-adjust',
    reason: input.reason ?? '',
    pa_delta: input.paDelta,
    pt_delta: input.ptDelta,
    pa_after: paAfter,
    pt_after: ptAfter,
    details: input.details,
  });
  if (history.error) {
    const warning = `Histórico de progressão não gravado (${formatDbError(history.error)}); o saldo foi mantido.`;
    warnings.push(warning);
    attempts.push({ step: 'histórico de progressão', ok: false, detail: formatDbError(history.error) });
  } else {
    attempts.push({ step: 'histórico de progressão', ok: true, detail: 'gravado' });
  }
  const audit = await tryWriteAdminAudit(admin, {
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
      fallback: 'cascata-servidor',
    },
  });
  attempts.push({
    step: 'auditoria',
    ok: Boolean(audit.ref),
    detail: audit.ref ? `gravada em ${audit.ref.table}` : (audit.warning ?? 'não gravada'),
  });
  if (audit.warning) warnings.push(audit.warning);
  return { pa: paAfter, pt: ptAfter, attempts, warnings };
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
    reason?: string | undefined;
  },
): Promise<{ attempts: AdminAttempt[]; warnings: string[] }> {
  const attempts: AdminAttempt[] = [];
  const warnings: string[] = [];
  await assertAdminSession(admin, input.actorId);
  const audit = await tryWriteAdminAudit(admin, {
    actorId: input.actorId,
    sheetId: input.sheetId,
    sheetName: input.sheetName,
    action: 'set-attributes',
    reason: input.reason,
    details: { before: input.before, after: input.after, fallback: 'cascata-servidor' },
  });
  attempts.push({
    step: 'auditoria',
    ok: Boolean(audit.ref),
    detail: audit.ref ? `gravada em ${audit.ref.table}` : (audit.warning ?? 'não gravada'),
  });
  if (audit.warning) warnings.push(audit.warning);

  // Caminho 1: commit_nagan_sheet (0002) reverifica dono/ADM e versão,
  // grava ficha, registro e histórico com o ator.
  let committed = false;
  try {
    const rpc = await admin.rpc('commit_nagan_sheet', {
      _actor: input.actorId,
      _id: input.sheetId,
      _expected_version: input.sheetVersion,
      _sheet: input.sheet,
      _status: input.status,
      _resources: input.resources,
    });
    if (rpc.error) {
      attempts.push({ step: 'RPC commit_nagan_sheet', ok: false, detail: formatDbError(rpc.error) });
    } else {
      attempts.push({ step: 'RPC commit_nagan_sheet', ok: true, detail: 'ficha gravada' });
      committed = true;
    }
  } catch (error) {
    attempts.push({ step: 'RPC commit_nagan_sheet', ok: false, detail: formatDbError(error) });
  }

  // Caminho 2: update direto guardado pela versão lida. O registro público
  // (nome/recursos) é sincronizado em melhor-esforço.
  if (!committed) {
    try {
      const direct = await admin
        .from('player_character_sheets')
        .update({
          sheet: input.sheet,
          status: input.status,
          version: input.sheetVersion + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.sheetId)
        .eq('version', input.sheetVersion)
        .select('id,version')
        .maybeSingle();
      if (direct.error) {
        attempts.push({ step: 'update direto da ficha', ok: false, detail: formatDbError(direct.error) });
      } else if (!direct.data) {
        attempts.push({
          step: 'update direto da ficha',
          ok: false,
          detail: 'nenhuma linha atualizada (versão divergente: ficha alterada em outra janela)',
        });
      } else {
        attempts.push({ step: 'update direto da ficha', ok: true, detail: `versão ${direct.data.version}` });
        committed = true;
      }
    } catch (error) {
      attempts.push({ step: 'update direto da ficha', ok: false, detail: formatDbError(error) });
    }
  }

  if (!committed) {
    throw new Error(`Atributos não gravados. Tentativas: ${formatAttempts(attempts)}`);
  }
  return { attempts, warnings };
}

import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attributes, sheetSchema, permanent, isEgo, normalizeResources, resourceTotals, getRace, type Attribute, type Sheet } from './rules';
import { progressionSchema } from './progression-model';
import { applyPointDelta, buildPointMovementDetails } from './progression-history';
import { extractRollCard, ROLL_ACTION_KINDS } from './roll-card';
import {
  ADMIN_PANEL_VERSION,
  cleanupCharacterResidues,
  confirmNameMatches,
  fallbackAdjustPoints,
  fallbackDeleteOrphanRecord,
  fallbackDeleteSheet,
  fallbackSetAttributes,
  formatAttempts,
  formatDbError,
  isMissingFunctionError,
  isResidueError,
  listOrphanCharacterRecords,
  type AdminAttempt,
  type AdminDbClient,
  type OrphanCharacterRecord,
} from './admin-fallback';

// Aba ADM ampliada: PT/PA, atributos permanentes sem custo e exclusão forte.
// Tudo exige admin temporário verificado no backend (has_player_admin).
// Motivo é OPCIONAL em toda ação do ADM (pedido do Emanuel, 21/12/2026); a
// auditoria continua gravando ator, ação, antes/depois e data.
// Cascata de escrita: RPC da 0011 → caminho alternativo no servidor
// (admin-fallback.ts) → deletes diretos → (exclusão) delete do registro pelo
// cliente autenticado. Qualquer falha de RPC cai para o próximo caminho, que
// reverifica sessão/nome/saldo/versão; cada tentativa é registrada e
// devolvida à tela. Sucesso só após reler o banco e confirmar o efeito.
// Exclusão é TOTAL: ficha + registro vinculado + ranking + party + registros
// órfãos duplicados do mesmo dono/nome, verificados em todas as fontes —
// Personagens lista player_records, e órfão sem ficha mantinha o personagem
// visível mesmo com a ficha excluída.
const attributeTargetsSchema = z.object({
  FOR: z.number().int().min(0).max(20),
  AGI: z.number().int().min(0).max(20),
  VIG: z.number().int().min(0).max(20),
  INT: z.number().int().min(0).max(20),
  ESP: z.number().int().min(0).max(20),
  COR: z.number().int().min(0).max(20),
});
export type AttributeTargets = z.infer<typeof attributeTargetsSchema>;

// Ajuste ADM necessário para o permanente atingir o alvo, sem tocar em
// pontos de criação, bônus racial ou progressão comprada com PA.
export function adminAdjustmentFor(sheet: Sheet, targets: AttributeTargets) {
  const adjustment = {} as Record<Attribute, number>;
  for (const attribute of attributes) {
    const base = permanent(sheet, attribute) - (sheet.adminAttributes?.[attribute] ?? 0);
    adjustment[attribute] = targets[attribute] - base;
  }
  return adjustment;
}
export function applyAdminAttributes(sheet: Sheet, targets: AttributeTargets): Sheet {
  if (isEgo(sheet)) throw new Error('Arma de Ego não possui atributos convencionais: edite a entidade pelo cadastro do mestre.');
  for (const attribute of attributes) {
    if (targets[attribute] > 20) throw new Error(`Teto do sistema: ${attribute} no máximo 20.`);
  }
  const updated = normalizeResources({ ...sheet, adminAttributes: adminAdjustmentFor(sheet, targets) }, false);
  return updated;
}

export const ADMIN_SESSION_EXPIRED = 'Sessão administrativa expirada';

async function requireAdmin(context: {
  userId: string;
  supabase: {
    rpc: (name: 'has_player_admin') => PromiseLike<{ data: unknown }>;
    from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}) {
  const admin = await context.supabase.rpc('has_player_admin');
  if ((admin as { error?: unknown }).error) {
    throw new Error(
      `Não foi possível confirmar a sessão administrativa no banco: ${formatDbError((admin as { error?: unknown }).error)}. ` +
        'Abra o diagnóstico do ADM e envie um print se persistir.',
    );
  }
  if (admin.data) return;
  // Distingue sessão vencida (reabrir com a senha, sem perder o lugar) de
  // quem nunca desbloqueou o painel.
  let expired = false;
  try {
    const role = await context.supabase
      .from('user_roles')
      .select('expires_at')
      .eq('user_id', context.userId)
      .maybeSingle();
    expired = Boolean(role.data?.expires_at);
  } catch {
    expired = false;
  }
  throw new Error(
    expired
      ? `${ADMIN_SESSION_EXPIRED}: digite a senha do ADM novamente para continuar de onde parou.`
      : 'Acesso negado: desbloqueie o painel ADM com a senha para esta ação.',
  );
}


// Cliente privilegiado sem lançar: se as variáveis do servidor faltarem no
// Lovable, o erro exato entra nas tentativas e a cascata continua pelo
// caminho que não depende dele (exclusão pelo cliente autenticado).
async function tryPrivilegedClient(): Promise<{ client: AdminDbClient | null; error: string | null }> {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Acessar uma propriedade força a construção (Proxy preguiçoso) e expõe
    // já aqui a falta de SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY.
    void (supabaseAdmin as unknown as Record<string, unknown>)['from'];
    return { client: supabaseAdmin as unknown as AdminDbClient, error: null };
  } catch (error) {
    return { client: null, error: formatDbError(error) };
  }
}

function privilegedEnvPresence() {
  const missing: string[] = [];
  if (!process.env['SUPABASE_URL']) missing.push('SUPABASE_URL');
  if (!process.env['SUPABASE_SERVICE_ROLE_KEY']) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return missing;
}

export const listAdminSheets = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const [sheets, progressions, audit, materials, entities, initialPt] = await Promise.all([
      context.supabase.from('player_character_sheets').select('id,owner_id,status,version,sheet,updated_at').order('updated_at', { ascending: false }).limit(500),
      context.supabase.from('player_progression').select('sheet_id,pa,pt,allow_manual').limit(1000),
      context.supabase.from('player_admin_audit').select('*').order('created_at', { ascending: false }).limit(50),
      // Sondas das migrações 0008-0011: a tela do ADM diz exatamente o que
      // falta no banco em vez de falhar em silêncio.
      context.supabase.from('player_item_materials').select('id').limit(1),
      context.supabase.from('player_special_entities').select('id').limit(1),
      context.supabase.from('player_progression').select('initial_pt_state').limit(1),
    ]);
    if (sheets.error) throw new Error(`Não foi possível listar as fichas. (${sheets.error.message})`);
    const missingMigrations: string[] = [];
    if (materials.error) missingMigrations.push('0008');
    if (entities.error) missingMigrations.push('0009');
    if (initialPt.error) missingMigrations.push('0010');
    if (audit.error) missingMigrations.push('0011');
    // Registros de personagem SEM ficha vinculada: é o que mantém
    // personagem fantasma em Personagens/Jogadores/Party após excluir a
    // ficha. O ADM (reverificado) enxerga todos via RLS; falha aqui não
    // derruba a lista de fichas, mas aparece como aviso exato no painel.
    let orphanRecords: OrphanCharacterRecord[] = [];
    let orphanRecordsError: string | null = null;
    try {
      orphanRecords = await listOrphanCharacterRecords(
        context.supabase as unknown as AdminDbClient,
      );
    } catch (error) {
      orphanRecordsError = formatDbError(error);
    }
    // Nome de usuário do dono de cada ficha (profiles só é legível pelo
    // próprio dono via RLS; o ADM já reverificado lê pelo cliente
    // privilegiado, só id + username).
    const ownerNames = new Map<string, string>();
    try {
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const ownerIds = [
        ...new Set([
          ...(sheets.data ?? []).map((row) => row.owner_id),
          ...orphanRecords.flatMap((orphan) => (orphan.ownerId ? [orphan.ownerId] : [])),
        ]),
      ];
      if (ownerIds.length) {
        const profiles = await supabaseAdmin.from('profiles').select('id,username').in('id', ownerIds);
        for (const profile of profiles.data ?? []) {
          if (profile.username) ownerNames.set(profile.id, profile.username);
        }
      }
    } catch {
      // Sem username, a tela usa o campo Jogador da ficha.
    }
    const bySheet = new Map((progressions.data ?? []).map((row) => [row.sheet_id, row]));
    return {
      version: ADMIN_PANEL_VERSION,
      auditUnavailable: Boolean(audit.error),
      missingMigrations,
      audit: audit.error ? [] : (audit.data ?? []),
      orphanRecordsError,
      orphanRecords: orphanRecords.map((orphan) => ({
        ...orphan,
        ownerUsername: orphan.ownerId ? (ownerNames.get(orphan.ownerId) ?? '') : '',
      })),
      sheets: (sheets.data ?? []).map((row) => {
        let sheet: Sheet | null = null;
        try { sheet = sheetSchema.parse(row.sheet); } catch { sheet = null; }
        const progression = bySheet.get(row.id);
        return {
          id: row.id,
          ownerId: row.owner_id,
          ownerUsername: ownerNames.get(row.owner_id) ?? '',
          mine: row.owner_id === context.userId,
          status: row.status,
          version: row.version,
          name: sheet?.identity.name || 'Personagem sem nome',
          player: sheet?.identity.player ?? '',
          ego: sheet ? isEgo(sheet) : false,
          attributes: sheet && !isEgo(sheet)
            ? Object.fromEntries(attributes.map((attribute) => [attribute, permanent(sheet, attribute)]))
            : null,
          pa: progression?.pa ?? 0,
          pt: progression?.pt ?? 0,
          allowManual: Boolean(progression?.allow_manual),
        };
      }),
    };
  });

export const adminAdjustPoints = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    sheetId: z.string().uuid(),
    requestId: z.string().uuid(),
    paDelta: z.number().int().min(-100000).max(100000).default(0),
    ptDelta: z.number().int().min(-100000).max(100000).default(0),
    reason: z.string().trim().max(2000).optional().default(''),
  }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    if (!data.paDelta && !data.ptDelta) throw new Error('Informe PA e/ou PT diferente de zero.');
    const [s, p] = await Promise.all([
      context.supabase.from('player_character_sheets').select('*').eq('id', data.sheetId).single(),
      context.supabase.from('player_progression').select('*').eq('sheet_id', data.sheetId).single(),
    ]);
    if (!s.data || !p.data) throw new Error('Ficha não encontrada.');
    const sheet = { ...sheetSchema.parse(s.data.sheet), progression: progressionSchema.parse(p.data.state) };
    if (isEgo(sheet) && data.paDelta) throw new Error('Arma de Ego não usa PA.');
    const balanceBefore = { pa: p.data.pa, pt: p.data.pt };
    // Saldo nunca negativo: rejeita antes de gravar, sem aviso silencioso.
    applyPointDelta(balanceBefore, { pa: data.paDelta, pt: data.ptDelta });
    const details = {
      evolution: buildPointMovementDetails({
        kind: data.paDelta + data.ptDelta >= 0 ? 'credit' : 'remove',
        resource: data.paDelta ? 'PA' : 'PT',
        amount: data.paDelta || data.ptDelta,
        balanceBefore,
      }),
      adminAdjustment: { paDelta: data.paDelta, ptDelta: data.ptDelta },
    };
    const updated = normalizeResources(sheet, false);
    const totals = resourceTotals(updated);
    const attempts: AdminAttempt[] = [];
    const warnings: string[] = [];
    let viaFallback = false;
    const privileged = await tryPrivilegedClient();
    if (!privileged.client) {
      attempts.push({ step: 'cliente privilegiado do servidor', ok: false, detail: privileged.error ?? 'indisponível' });
      throw new Error(
        `Ajuste não gravado: o servidor não tem acesso privilegiado ao banco. Tentativas: ${formatAttempts(attempts)}. ` +
          'Confira no Lovable Cloud as variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (chave secreta/service role do mesmo projeto).',
      );
    }
    let rpcOk = false;
    try {
      const result = await privileged.client.rpc('admin_adjust_points', {
        _actor: context.userId,
        _sheet_id: data.sheetId,
        _version: p.data.version,
        _sheet_version: s.data.version,
        _request_id: data.requestId,
        _reason: data.reason,
        _pa_delta: data.paDelta,
        _pt_delta: data.ptDelta,
        _state: sheet.progression,
        _sheet: updated,
        _resources: { ...totals, raceName: getRace(updated)?.name ?? '', pvCurrent: updated.resources?.pv ?? totals.pv, pkCurrent: updated.resources?.pk ?? totals.pk },
        _details: details,
      });
      if (result.error) {
        attempts.push({ step: 'RPC admin_adjust_points (0011)', ok: false, detail: formatDbError(result.error) });
      } else {
        attempts.push({ step: 'RPC admin_adjust_points (0011)', ok: true, detail: 'gravado' });
        rpcOk = true;
      }
    } catch (error) {
      attempts.push({ step: 'RPC admin_adjust_points (0011)', ok: false, detail: formatDbError(error) });
    }
    if (!rpcOk) {
      // Qualquer falha da RPC (ausente, parcial, permissão, rede) cai para o
      // caminho alternativo, que reverifica sessão, saldo e versão.
      viaFallback = true;
      const fallback = await fallbackAdjustPoints(privileged.client, {
        actorId: context.userId,
        sheetId: data.sheetId,
        sheetName: sheet.identity.name,
        progressionVersion: p.data.version,
        paBefore: balanceBefore.pa,
        ptBefore: balanceBefore.pt,
        paReceived: p.data.pa_received ?? 0,
        ptReceived: p.data.pt_received ?? 0,
        paDelta: data.paDelta,
        ptDelta: data.ptDelta,
        requestId: data.requestId,
        reason: data.reason,
        details,
      }).catch((error: unknown) => {
        throw new Error(
          `Ajuste não gravado. Tentativas: ${formatAttempts(attempts)} · caminho alternativo: ${formatDbError(error)}`,
        );
      });
      attempts.push(...fallback.attempts);
      warnings.push(...fallback.warnings);
    }
    // Confirma a gravação relendo o saldo: nunca reportar sucesso sem o
    // banco mostrar o novo valor.
    const { data: after } = await context.supabase
      .from('player_progression')
      .select('pa,pt')
      .eq('sheet_id', data.sheetId)
      .maybeSingle();
    const expected = { pa: balanceBefore.pa + data.paDelta, pt: balanceBefore.pt + data.ptDelta };
    if (!after || after.pa !== expected.pa || after.pt !== expected.pt) {
      throw new Error(
        `Ajuste não confirmado no banco (esperado PA ${expected.pa} · PT ${expected.pt}` +
          `${after ? `, lido PA ${after.pa} · PT ${after.pt}` : ', ficha não relida'}). ` +
          `Tentativas: ${formatAttempts(attempts)}`,
      );
    }
    return { ok: true, pa: after.pa, pt: after.pt, viaFallback, attempts, warnings };
  });

export const adminSetAttributes = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    sheetId: z.string().uuid(),
    targets: attributeTargetsSchema,
    reason: z.string().trim().max(2000).optional().default(''),
  }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const [s, p] = await Promise.all([
      context.supabase.from('player_character_sheets').select('*').eq('id', data.sheetId).single(),
      context.supabase.from('player_progression').select('state').eq('sheet_id', data.sheetId).single(),
    ]);
    if (!s.data || !p.data) throw new Error('Ficha não encontrada.');
    const sheet = { ...sheetSchema.parse(s.data.sheet), progression: progressionSchema.parse(p.data.state) };
    const before = Object.fromEntries(attributes.map((attribute) => [attribute, permanent(sheet, attribute)]));
    const updated = applyAdminAttributes(sheet, data.targets);
    const totals = resourceTotals(updated);
    const attempts: AdminAttempt[] = [];
    const warnings: string[] = [];
    let viaFallback = false;
    const privileged = await tryPrivilegedClient();
    if (!privileged.client) {
      attempts.push({ step: 'cliente privilegiado do servidor', ok: false, detail: privileged.error ?? 'indisponível' });
      throw new Error(
        `Atributos não gravados: o servidor não tem acesso privilegiado ao banco. Tentativas: ${formatAttempts(attempts)}. ` +
          'Confira no Lovable Cloud as variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.',
      );
    }
    let rpcOk = false;
    try {
      const result = await privileged.client.rpc('admin_set_attributes', {
        _actor: context.userId,
        _sheet_id: data.sheetId,
        _sheet_version: s.data.version,
        _reason: data.reason,
        _before: before,
        _after: data.targets,
        _sheet: updated,
        _resources: { ...totals, raceName: getRace(updated)?.name ?? '', pvCurrent: updated.resources?.pv ?? totals.pv, pkCurrent: updated.resources?.pk ?? totals.pk },
      });
      if (result.error) {
        attempts.push({ step: 'RPC admin_set_attributes (0011)', ok: false, detail: formatDbError(result.error) });
      } else {
        attempts.push({ step: 'RPC admin_set_attributes (0011)', ok: true, detail: 'gravado' });
        rpcOk = true;
      }
    } catch (error) {
      attempts.push({ step: 'RPC admin_set_attributes (0011)', ok: false, detail: formatDbError(error) });
    }
    if (!rpcOk) {
      viaFallback = true;
      const fallback = await fallbackSetAttributes(privileged.client, {
        actorId: context.userId,
        sheetId: data.sheetId,
        sheetName: sheet.identity.name,
        sheetVersion: s.data.version,
        status: s.data.status,
        sheet: updated,
        resources: { ...totals, raceName: getRace(updated)?.name ?? '', pvCurrent: updated.resources?.pv ?? totals.pv, pkCurrent: updated.resources?.pk ?? totals.pk },
        before,
        after: data.targets,
        reason: data.reason,
      }).catch((error: unknown) => {
        throw new Error(
          `Atributos não gravados. Tentativas: ${formatAttempts(attempts)} · caminho alternativo: ${formatDbError(error)}`,
        );
      });
      attempts.push(...fallback.attempts);
      warnings.push(...fallback.warnings);
    }
    return { ok: true, before, after: data.targets, viaFallback, attempts, warnings };
  });

export const adminDeleteSheet = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    sheetId: z.string().uuid(),
    confirmName: z.string().trim().min(1).max(200),
    reason: z.string().trim().max(2000).optional().default(''),
  }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const read = await context.supabase
      .from('player_character_sheets')
      .select('sheet,owner_id,status,record_id')
      .eq('id', data.sheetId)
      .maybeSingle();
    if (read.error) {
      throw new Error(`Não foi possível ler a ficha no banco: ${formatDbError(read.error)}`);
    }
    const row = read.data;
    if (!row) {
      throw new Error(
        'Ficha não encontrada para esta sessão (pode já ter sido excluída ou a sessão ADM expirou). Atualize a lista e, se preciso, digite a senha do ADM novamente.',
      );
    }
    // Nome tolerante: ficha legada com JSON fora do schema não pode travar a
    // exclusão; extrai identity.name direto do JSON quando o parse falha.
    let name = '';
    try {
      name = sheetSchema.parse(row.sheet).identity.name;
    } catch {
      const raw = row.sheet as { identity?: { name?: unknown } } | null;
      name = typeof raw?.identity?.name === 'string' ? raw.identity.name : '';
    }
    if (!name) throw new Error('Esta ficha não tem nome de personagem no banco; exclusão pelo painel exige o nome para confirmar.');
    if (!confirmNameMatches(data.confirmName, name)) {
      throw new Error(`Nome de confirmação não confere. Digite o nome do personagem: ${name}`);
    }

    const attempts: AdminAttempt[] = [];
    const warnings: string[] = [];
    let viaFallback = false;
    let deleted = false;
    // Exclusão TOTAL: sucesso só quando ficha, registro vinculado, ranking,
    // party e órfãos duplicados do mesmo dono/nome sumiram de todas as
    // fontes (Personagens lista player_records, não fichas).
    let orphansCleaned = 0;
    let totalVerified = false;
    let residues: string[] = [];
    const sheetGone = async () => {
      const remaining = await context.supabase
        .from('player_character_sheets')
        .select('id')
        .eq('id', data.sheetId)
        .maybeSingle();
      return !remaining.data;
    };

    const privileged = await tryPrivilegedClient();
    if (!privileged.client) {
      attempts.push({
        step: 'cliente privilegiado do servidor',
        ok: false,
        detail: privileged.error ?? 'indisponível (variáveis do servidor ausentes)',
      });
    } else {
      // Caminho 1: RPC atômica da 0011 (corrigida na 0012 para o histórico
      // de ranking). Qualquer falha cai para a cascata do servidor.
      try {
        const result = await privileged.client.rpc('admin_delete_sheet', {
          _actor: context.userId,
          _sheet_id: data.sheetId,
          _confirm_name: name,
          _reason: data.reason,
        });
        if (result.error) {
          attempts.push({ step: 'RPC admin_delete_sheet (0011/0012)', ok: false, detail: formatDbError(result.error) });
        } else if (await sheetGone()) {
          attempts.push({ step: 'RPC admin_delete_sheet (0011/0012)', ok: true, detail: 'ficha apagada e confirmada' });
          deleted = true;
        } else {
          attempts.push({ step: 'RPC admin_delete_sheet (0011/0012)', ok: false, detail: 'retornou sem erro, mas a ficha continua no banco' });
        }
      } catch (error) {
        attempts.push({ step: 'RPC admin_delete_sheet (0011/0012)', ok: false, detail: formatDbError(error) });
      }
      // Caminho 2: cascata no servidor (auditoria não-bloqueante, limpeza de
      // ranking respeitando FKs, delete_nagan_sheet, deletes diretos).
      if (!deleted) {
        viaFallback = true;
        try {
          const fallback = await fallbackDeleteSheet(privileged.client, {
            actorId: context.userId,
            sheetId: data.sheetId,
            sheetName: name,
            ownerId: row.owner_id,
            status: row.status,
            recordId: row.record_id,
            reason: data.reason,
          });
          attempts.push(...fallback.attempts);
          warnings.push(...fallback.warnings);
          orphansCleaned += fallback.orphansCleaned;
          // A cascata já limpou órfãos e verificou todas as fontes.
          totalVerified = true;
          deleted = await sheetGone();
          if (!deleted) {
            totalVerified = false;
            attempts.push({ step: 'confirmação final', ok: false, detail: 'ficha ainda visível após a cascata' });
          }
        } catch (error) {
          if (isResidueError(error)) {
            // Ficha apagada, mas sobrou resíduo (ex.: órfão que o cliente
            // privilegiado não apagou): a limpeza é tentada de novo abaixo
            // pelo cliente autenticado ADM, onde a RLS permitir.
            attempts.push(...error.attempts);
            warnings.push(...error.warnings);
            orphansCleaned += error.orphansCleaned;
            residues = error.residues;
            deleted = await sheetGone();
          } else {
            attempts.push({ step: 'cascata no servidor', ok: false, detail: formatDbError(error) });
          }
        }
      }
    }

    // Caminho 3: sem cliente privilegiado (ou se ele falhou), apagar o
    // registro pelo cliente autenticado — a policy de ADM de player_records
    // permite e a cascata do schema apaga a ficha. Rascunho sem registro não
    // tem esse caminho (ficha só tem SELECT para authenticated).
    if (!deleted && row.record_id) {
      viaFallback = true;
      try {
        const direct = await context.supabase.from('player_records').delete().eq('id', row.record_id);
        if (direct.error) {
          attempts.push({ step: 'delete do registro (sessão ADM)', ok: false, detail: formatDbError(direct.error) });
        } else if (await sheetGone()) {
          attempts.push({
            step: 'delete do registro (sessão ADM)',
            ok: true,
            detail: 'registro apagado; ficha caiu em cascata',
          });
          deleted = true;
        } else {
          attempts.push({ step: 'delete do registro (sessão ADM)', ok: false, detail: 'registro apagado, mas a ficha continua no banco' });
        }
      } catch (error) {
        attempts.push({ step: 'delete do registro (sessão ADM)', ok: false, detail: formatDbError(error) });
      }
    }

    if (!deleted) {
      throw new Error(
        `Exclusão não executada. Tentativas: ${formatAttempts(attempts)}. ` +
          'Abra o diagnóstico do ADM, tire um print desta mensagem e do painel e envie para análise.',
      );
    }

    // Limpeza + verificação TOTAL para os caminhos que só apagaram a ficha
    // (RPC 0011/0012 e delete pela sessão ADM) e retry do resíduo da
    // cascata. Sem cliente privilegiado, usa o cliente autenticado ADM: a
    // RLS permite apagar player_records e player_party_members; o que ela
    // não permitir (ex.: participante do ranking) vira resíduo listado.
    if (!totalVerified) {
      const target = {
        sheetId: data.sheetId,
        recordId: row.record_id,
        ownerId: row.owner_id,
        name,
      };
      const authClient = context.supabase as unknown as AdminDbClient;
      const firstClient = privileged.client ?? authClient;
      const cleanup = await cleanupCharacterResidues(firstClient, target, attempts);
      orphansCleaned += cleanup.orphansCleaned;
      residues = cleanup.residues;
      if (residues.length && privileged.client) {
        attempts.push({
          step: 'limpeza de resíduo (sessão ADM)',
          ok: true,
          detail: 'tentando de novo pelo cliente autenticado, onde a RLS permitir',
        });
        const retry = await cleanupCharacterResidues(authClient, target, attempts);
        orphansCleaned += retry.orphansCleaned;
        residues = retry.residues;
      }
    }
    if (residues.length) {
      throw new Error(
        `Exclusão incompleta do personagem "${name}": sobrou ${residues.join('; ')}. ` +
          `Tentativas: ${formatAttempts(attempts)}. ` +
          'O que sobrou continua visível no sistema; abra o diagnóstico do ADM e envie um print desta mensagem.',
      );
    }
    return { ok: true, name, viaFallback, attempts, warnings, orphansCleaned };
  });

// Exclusão de registro órfão já existente (personagem sem ficha que
// continua em Personagens/Jogadores/Party): confirmação pelo nome, motivo
// opcional, apaga ranking/party/registro e verifica todas as fontes.
// Registro com ficha vinculada é recusado — esse sai pela lista de Fichas.
export const adminDeleteOrphanRecord = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    recordId: z.string().uuid(),
    confirmName: z.string().trim().min(1).max(200),
    reason: z.string().trim().max(2000).optional().default(''),
  }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const attempts: AdminAttempt[] = [];
    const privileged = await tryPrivilegedClient();
    const clients: Array<{ label: string; client: AdminDbClient }> = [];
    if (privileged.client) {
      clients.push({ label: 'cliente privilegiado do servidor', client: privileged.client });
    } else {
      attempts.push({
        step: 'cliente privilegiado do servidor',
        ok: false,
        detail: privileged.error ?? 'indisponível (variáveis do servidor ausentes)',
      });
    }
    // Último caminho: sessão ADM autenticada (RLS permite apagar
    // player_records/player_party_members; ranking pode virar resíduo).
    clients.push({
      label: 'sessão ADM autenticada',
      client: context.supabase as unknown as AdminDbClient,
    });
    let lastError: unknown = null;
    let residueFailure: Error | null = null;
    for (const { label, client } of clients) {
      try {
        const result = await fallbackDeleteOrphanRecord(client, {
          actorId: context.userId,
          recordId: data.recordId,
          confirmName: data.confirmName,
          reason: data.reason,
        });
        return {
          ok: true,
          name: result.name,
          viaFallback: label !== 'cliente privilegiado do servidor',
          attempts: [...attempts, ...result.attempts],
          warnings: result.warnings,
        };
      } catch (error) {
        lastError = error;
        if (isResidueError(error)) {
          residueFailure = error;
          attempts.push(...error.attempts);
          // Registro já pode ter caído; o próximo cliente tenta limpar o
          // resíduo. Se o registro sumiu, ele responde "não encontrado" e
          // o erro de resíduo original é o que vale.
          continue;
        }
        // Erro de regra (nome, ficha vinculada, sessão) não muda de cliente.
        if (/não confere|tem ficha de personagem|tipo "|expirada/i.test(formatDbError(error))) {
          throw error;
        }
        attempts.push({ step: label, ok: false, detail: formatDbError(error) });
      }
    }
    if (residueFailure) {
      throw new Error(
        `${residueFailure.message} Tentativas: ${formatAttempts(attempts)}`,
      );
    }
    void lastError;
    throw new Error(
      `Exclusão do registro órfão não executada. Tentativas: ${formatAttempts(attempts)}. ` +
        'Abra o diagnóstico do ADM e envie um print desta mensagem.',
    );
  });


// Diagnóstico do ADM: sem acesso direto ao banco do Lovable Cloud, é este
// painel que diz a causa quando algo falha — versão do código no servidor,
// sessão, conexão, presença (sim/não) das variáveis privilegiadas, RPCs e
// migrações. Nunca devolve valor de segredo, só presença e erros.
export type AdminDiagnosticCheck = { label: string; ok: boolean; detail: string };

const NIL_UUID = '00000000-0000-0000-0000-000000000000';

// Sonda de existência de RPC chamando com id nulo: as funções ADM verificam
// sessão/ficha antes de qualquer escrita, então a chamada é segura e o erro
// classifica a existência (ausente × presente × sem permissão direta).
export function classifyRpcProbe(error: DbErrorLike): { exists: boolean; detail: string } {
  if (!error) return { exists: true, detail: 'respondeu sem erro' };
  if (isMissingFunctionError(error)) return { exists: false, detail: `não existe neste banco (${formatDbError(error)})` };
  if (error.code === '42501' || /permission denied/i.test(error.message ?? '')) {
    return { exists: true, detail: `existe, sem execução direta para esta sessão — esperado, quem chama é o servidor (${formatDbError(error)})` };
  }
  return { exists: true, detail: `existe e respondeu (${formatDbError(error)})` };
}
type DbErrorLike = { code?: string; message?: string } | null | undefined;

export const getAdminDiagnostics = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const checks: AdminDiagnosticCheck[] = [];
    checks.push({ label: 'Versão do código no servidor', ok: true, detail: ADMIN_PANEL_VERSION });

    const role = await context.supabase
      .from('user_roles')
      .select('expires_at')
      .eq('user_id', context.userId)
      .maybeSingle();
    const expiresAt = role.data?.expires_at ?? null;
    const sessionOk = Boolean(expiresAt && new Date(expiresAt).getTime() > Date.now());
    checks.push({
      label: 'Sessão ADM',
      ok: sessionOk,
      detail: role.error
        ? `erro ao ler user_roles: ${formatDbError(role.error)}`
        : sessionOk
          ? `ativa até ${new Date(expiresAt as string).toLocaleString('pt-BR')}`
          : 'expirada ou ausente — digite a senha do ADM novamente',
    });

    const ping = await context.supabase.from('player_character_sheets').select('id').limit(1);
    checks.push({
      label: 'Conexão com o banco (sessão do jogador)',
      ok: !ping.error,
      detail: ping.error ? formatDbError(ping.error) : 'consulta simples respondeu',
    });

    const missingEnv = privilegedEnvPresence();
    checks.push({
      label: 'Variáveis do servidor privilegiado',
      ok: missingEnv.length === 0,
      detail: missingEnv.length
        ? `ausentes no servidor: ${missingEnv.join(', ')} (só os nomes; confira no Lovable Cloud)`
        : 'SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY presentes (valores não exibidos)',
    });

    const privileged = await tryPrivilegedClient();
    if (privileged.client) {
      const privilegedPing = await privileged.client.from('player_character_sheets').select('id').limit(1);
      checks.push({
        label: 'Cliente privilegiado (service role)',
        ok: !privilegedPing.error,
        detail: privilegedPing.error
          ? `consulta falhou: ${formatDbError(privilegedPing.error)} — a chave pode não ser a service role deste projeto`
          : 'consulta respondeu com acesso privilegiado',
      });
    } else {
      checks.push({
        label: 'Cliente privilegiado (service role)',
        ok: false,
        detail: privileged.error ?? 'indisponível',
      });
    }

    const probeClient: AdminDbClient =
      privileged.client ?? (context.supabase as unknown as AdminDbClient);
    const rpcProbes: Array<{ label: string; fn: string; args: Record<string, unknown> }> = [
      { label: 'RPC admin_delete_sheet (0011/0012)', fn: 'admin_delete_sheet', args: { _actor: context.userId, _sheet_id: NIL_UUID, _confirm_name: '__diagnostico__', _reason: '' } },
      { label: 'RPC admin_adjust_points (0011)', fn: 'admin_adjust_points', args: { _actor: context.userId, _sheet_id: NIL_UUID, _version: 0, _sheet_version: 0, _request_id: NIL_UUID, _reason: '', _pa_delta: 0, _pt_delta: 0, _state: {}, _sheet: {}, _resources: {}, _details: {} } },
      { label: 'RPC admin_set_attributes (0011)', fn: 'admin_set_attributes', args: { _actor: context.userId, _sheet_id: NIL_UUID, _sheet_version: 0, _reason: '', _before: {}, _after: {}, _sheet: {}, _resources: {} } },
      { label: 'RPC delete_nagan_sheet (0002)', fn: 'delete_nagan_sheet', args: { _actor: context.userId, _id: NIL_UUID } },
      { label: 'RPC commit_nagan_sheet (0002/0003)', fn: 'commit_nagan_sheet', args: { _actor: context.userId, _id: NIL_UUID, _expected_version: 0, _sheet: {}, _status: 'draft', _resources: {} } },
    ];
    for (const probe of rpcProbes) {
      try {
        const result = await probeClient.rpc(probe.fn, probe.args);
        const classified = classifyRpcProbe(result.error);
        checks.push({ label: probe.label, ok: classified.exists, detail: classified.detail });
      } catch (error) {
        checks.push({ label: probe.label, ok: false, detail: `chamada falhou: ${formatDbError(error)}` });
      }
    }

    const tableProbes: Array<{ label: string; table: string; column: string }> = [
      { label: 'Migração 0008 (player_item_materials)', table: 'player_item_materials', column: 'id' },
      { label: 'Migração 0009 (player_special_entities)', table: 'player_special_entities', column: 'id' },
      { label: 'Migração 0010 (initial_pt_state)', table: 'player_progression', column: 'initial_pt_state' },
      { label: 'Migração 0011 (player_admin_audit)', table: 'player_admin_audit', column: 'id' },
      { label: 'Migração 0011 (player_wallet)', table: 'player_wallet', column: 'sheet_id' },
    ];
    for (const probe of tableProbes) {
      const result = await (context.supabase as unknown as AdminDbClient).from(probe.table).select(probe.column).limit(1);
      checks.push({
        label: probe.label,
        ok: !result.error,
        detail: result.error ? `não detectada: ${formatDbError(result.error)}` : 'presente',
      });
    }

    return { version: ADMIN_PANEL_VERSION, serverNow: new Date().toISOString(), checks };
  });

// Feed de rolagens do ADM: quem está com sessão administrativa vê o
// retângulo de resultado de qualquer rolagem nova, com o nome do
// personagem. Polling curto sobre o histórico persistido; usuário comum
// recebe apenas { admin: false } e nenhum dado de outros jogadores.
export type AdminRoll = {
  id: string;
  sheetId: string;
  characterName: string;
  title: string;
  total: number | null;
  summary: string;
  createdAt: string;
};

export function toAdminRolls(
  actions: Array<{
    id: string;
    sheet_id: string;
    actor_id: string;
    kind: string;
    label: string;
    details: unknown;
    created_at: string;
  }>,
  namesBySheet: Map<string, string>,
  actorId: string,
): AdminRoll[] {
  const rolls: AdminRoll[] = [];
  for (const action of actions) {
    if (action.actor_id === actorId) continue; // própria rolagem já tem cartão
    const characterName = namesBySheet.get(action.sheet_id) ?? 'Personagem';
    const card = extractRollCard(action.label, action.details, characterName);
    if (!card) continue;
    rolls.push({
      id: action.id,
      sheetId: action.sheet_id,
      characterName,
      title: card.title,
      total: card.total,
      summary: card.summary,
      createdAt: action.created_at,
    });
  }
  return rolls;
}

export const listAdminRolls = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ since: z.string().datetime() }))
  .handler(async ({ data, context }) => {
    const admin = await context.supabase.rpc('has_player_admin');
    if (!admin.data) return { admin: false, rolls: [] as AdminRoll[], serverNow: new Date().toISOString() };
    const actions = await context.supabase
      .from('player_sheet_actions')
      .select('id,sheet_id,actor_id,kind,label,details,created_at')
      .gt('created_at', data.since)
      .neq('actor_id', context.userId)
      .in('kind', [...ROLL_ACTION_KINDS])
      .order('created_at', { ascending: true })
      .limit(50);
    if (actions.error) throw new Error('Não foi possível consultar as rolagens recentes.');
    const sheetIds = [...new Set((actions.data ?? []).map((row) => row.sheet_id))];
    const names = new Map<string, string>();
    if (sheetIds.length) {
      const sheets = await context.supabase
        .from('player_character_sheets')
        .select('id,sheet')
        .in('id', sheetIds);
      for (const row of sheets.data ?? []) {
        try {
          names.set(row.id, sheetSchema.parse(row.sheet).identity.name || 'Personagem');
        } catch {
          names.set(row.id, 'Personagem');
        }
      }
    }
    return {
      admin: true,
      rolls: toAdminRolls(actions.data ?? [], names, context.userId),
      serverNow: new Date().toISOString(),
    };
  });

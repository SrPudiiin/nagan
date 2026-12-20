import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attributes, sheetSchema, permanent, isEgo, normalizeResources, resourceTotals, getRace, type Attribute, type Sheet } from './rules';
import { progressionSchema } from './progression-model';
import { applyPointDelta, buildPointMovementDetails } from './progression-history';
import { extractRollCard, ROLL_ACTION_KINDS } from './roll-card';
import {
  confirmNameMatches,
  fallbackAdjustPoints,
  fallbackDeleteSheet,
  fallbackSetAttributes,
  isMissingFunctionError,
  type AdminDbClient,
} from './admin-fallback';

// Aba ADM ampliada: PT/PA, atributos permanentes sem custo e exclusão forte.
// Tudo exige admin temporário verificado no backend (has_player_admin) e as
// gravações passam por RPCs service-only que reverificam o papel e gravam
// auditoria em player_admin_audit (migração 0011).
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
    // Nome de usuário do dono de cada ficha (profiles só é legível pelo
    // próprio dono via RLS; o ADM já reverificado lê pelo cliente
    // privilegiado, só id + username).
    const ownerNames = new Map<string, string>();
    try {
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const ownerIds = [...new Set((sheets.data ?? []).map((row) => row.owner_id))];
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
      auditUnavailable: Boolean(audit.error),
      missingMigrations,
      audit: audit.error ? [] : (audit.data ?? []),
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
    reason: z.string().trim().min(1).max(2000),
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
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const result = await supabaseAdmin.rpc('admin_adjust_points', {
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
    let viaFallback = false;
    if (result.error) {
      if (!isMissingFunctionError(result.error)) {
        throw new Error(`Ajuste não gravado: ${result.error.message}`);
      }
      // Migração 0011 ausente: caminho alternativo no servidor, com guarda
      // de versão/saldo, histórico e auditoria (admin-fallback.ts).
      viaFallback = true;
      await fallbackAdjustPoints(supabaseAdmin as unknown as AdminDbClient, {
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
      });
    }
    // Confirma a gravação relendo o saldo: nunca reportar sucesso sem o
    // banco mostrar o novo valor (feedback do Emanuel: ajuste "sumia").
    const { data: after } = await context.supabase
      .from('player_progression')
      .select('pa,pt')
      .eq('sheet_id', data.sheetId)
      .maybeSingle();
    const expected = { pa: balanceBefore.pa + data.paDelta, pt: balanceBefore.pt + data.ptDelta };
    if (!after || after.pa !== expected.pa || after.pt !== expected.pt) {
      throw new Error(
        'Ajuste não confirmado no banco. Atualize a lista e tente novamente; se persistir, confira as migrações no Lovable Cloud.',
      );
    }
    return { ok: true, pa: after.pa, pt: after.pt, viaFallback };
  });

export const adminSetAttributes = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    sheetId: z.string().uuid(),
    targets: attributeTargetsSchema,
    reason: z.string().trim().min(1).max(2000),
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
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const result = await supabaseAdmin.rpc('admin_set_attributes', {
      _actor: context.userId,
      _sheet_id: data.sheetId,
      _sheet_version: s.data.version,
      _reason: data.reason,
      _before: before,
      _after: data.targets,
      _sheet: updated,
      _resources: { ...totals, raceName: getRace(updated)?.name ?? '', pvCurrent: updated.resources?.pv ?? totals.pv, pkCurrent: updated.resources?.pk ?? totals.pk },
    });
    let viaFallback = false;
    if (result.error) {
      if (!isMissingFunctionError(result.error)) {
        throw new Error(`Atributos não gravados: ${result.error.message}`);
      }
      viaFallback = true;
      await fallbackSetAttributes(supabaseAdmin as unknown as AdminDbClient, {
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
      });
    }
    return { ok: true, before, after: data.targets, viaFallback };
  });

export const adminDeleteSheet = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    sheetId: z.string().uuid(),
    confirmName: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(2000),
  }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { data: row } = await context.supabase
      .from('player_character_sheets')
      .select('sheet,owner_id,status,record_id')
      .eq('id', data.sheetId)
      .maybeSingle();
    if (!row) throw new Error('Ficha não encontrada (pode já ter sido excluída). Atualize a lista.');
    const name = sheetSchema.parse(row.sheet).identity.name;
    if (!confirmNameMatches(data.confirmName, name)) {
      throw new Error(`Nome de confirmação não confere. Digite o nome do personagem: ${name}`);
    }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const result = await supabaseAdmin.rpc('admin_delete_sheet', {
      _actor: context.userId,
      _sheet_id: data.sheetId,
      _confirm_name: name,
      _reason: data.reason,
    });
    let viaFallback = false;
    if (result.error) {
      if (!isMissingFunctionError(result.error)) {
        throw new Error(`Exclusão não executada: ${result.error.message}`);
      }
      // Sem a RPC da 0011, exclui pelo caminho alternativo auditado.
      viaFallback = true;
      await fallbackDeleteSheet(supabaseAdmin as unknown as AdminDbClient, {
        actorId: context.userId,
        sheetId: data.sheetId,
        sheetName: name,
        ownerId: row.owner_id,
        status: row.status,
        recordId: row.record_id,
        reason: data.reason,
      });
    }
    // Confirma que a ficha sumiu de verdade antes de reportar sucesso.
    const { data: remaining } = await context.supabase
      .from('player_character_sheets')
      .select('id')
      .eq('id', data.sheetId)
      .maybeSingle();
    if (remaining) {
      throw new Error(
        'A ficha continua no banco após a exclusão. Atualize a lista e tente novamente; se persistir, confira as migrações no Lovable Cloud.',
      );
    }
    return { ok: true, name, viaFallback };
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

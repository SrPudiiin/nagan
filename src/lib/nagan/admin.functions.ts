import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attributes, sheetSchema, permanent, isEgo, normalizeResources, resourceTotals, getRace, type Attribute, type Sheet } from './rules';
import { progressionSchema } from './progression-model';
import { applyPointDelta, buildPointMovementDetails } from './progression-history';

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

async function requireAdmin(context: { supabase: { rpc: (name: 'has_player_admin') => PromiseLike<{ data: unknown }> } }) {
  const admin = await context.supabase.rpc('has_player_admin');
  if (!admin.data) throw new Error('Acesso negado: ação exclusiva do administrador.');
}

export const listAdminSheets = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const [sheets, progressions, audit] = await Promise.all([
      context.supabase.from('player_character_sheets').select('id,owner_id,status,version,sheet,updated_at').order('updated_at', { ascending: false }).limit(500),
      context.supabase.from('player_progression').select('sheet_id,pa,pt,allow_manual').limit(1000),
      context.supabase.from('player_admin_audit').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    if (sheets.error) throw new Error('Não foi possível listar as fichas.');
    const bySheet = new Map((progressions.data ?? []).map((row) => [row.sheet_id, row]));
    return {
      auditUnavailable: Boolean(audit.error),
      audit: audit.error ? [] : (audit.data ?? []),
      sheets: (sheets.data ?? []).map((row) => {
        let sheet: Sheet | null = null;
        try { sheet = sheetSchema.parse(row.sheet); } catch { sheet = null; }
        const progression = bySheet.get(row.id);
        return {
          id: row.id,
          ownerId: row.owner_id,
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
    if (result.error) throw new Error(`Ajuste não gravado: aplique a migração 0011. (${result.error.message})`);
    return { ok: true, pa: balanceBefore.pa + data.paDelta, pt: balanceBefore.pt + data.ptDelta };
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
    if (result.error) throw new Error(`Atributos não gravados: aplique a migração 0011. (${result.error.message})`);
    return { ok: true, before, after: data.targets };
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
    const { data: row } = await context.supabase.from('player_character_sheets').select('sheet').eq('id', data.sheetId).maybeSingle();
    if (!row) throw new Error('Ficha não encontrada.');
    const name = sheetSchema.parse(row.sheet).identity.name;
    if (data.confirmName !== name) throw new Error('Digite o nome exato do personagem para confirmar a exclusão.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const result = await supabaseAdmin.rpc('admin_delete_sheet', {
      _actor: context.userId,
      _sheet_id: data.sheetId,
      _confirm_name: data.confirmName,
      _reason: data.reason,
    });
    if (result.error) throw new Error(`Exclusão não executada: aplique a migração 0011. (${result.error.message})`);
    return { ok: true, name };
  });

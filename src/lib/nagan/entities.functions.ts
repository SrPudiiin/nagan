import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { combatStateSchema, itemSchema, profileSchema } from "./combat-model";
import {
  createEntityInputSchema,
  customItemInputSchema,
  specialEntitySchema,
  transferInputSchema,
  updateEntityInputSchema,
  type SpecialEntity,
} from "./entity-model";
import {
  adjustEntityIntegrity,
  applyEgoStage,
  applyEntityForm,
  bindEntity,
  buildCustomItemProfile,
  buildSpecialEntity,
  customItemInstances,
  entityItemInstance,
  entityState,
  planTransfer,
  restEntity,
} from "./entities";
import { applyItemFlags, equipmentBonuses } from "./combat";
import { getRace, normalizeResources, resourceTotals, sheetSchema } from "./rules";
import { progressionSchema } from "./progression-model";
import { egoStageLabels } from "./entity-model";

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Json;

export function entityFromRow(row: Record<string, unknown>): SpecialEntity {
  return specialEntitySchema.parse({
    id: row["id"],
    kind: row["kind"],
    name: row["name"],
    identity: row["identity"] ?? "",
    personality: row["personality"] ?? "",
    memories: row["memories"] ?? "",
    goals: row["goals"] ?? "",
    weaponForm: row["weapon_form"] ?? "",
    humanForm: row["human_form"] ?? "",
    heritage: row["heritage"] ?? "",
    intrinsicPower: row["intrinsic_power"] ?? "",
    className: row["class_name"] ?? "",
    stage: row["stage"] ?? null,
    currentForm: row["current_form"] ?? "arma",
    auraProperty: row["aura_property"] ?? null,
    baseModelId: row["base_model_id"] ?? "",
    material: row["material"] ?? "",
    compositionEffects: row["composition_effects"] ?? 0,
    baseProfile: row["base_profile"],
    profile: row["profile"],
    pv: row["pv"],
    dur: row["dur"],
    bearerSheetId: row["bearer_sheet_id"] ?? null,
    itemInstanceId: row["item_instance_id"] ?? null,
    resources: row["resources"] ?? {},
    notes: row["notes"] ?? "",
    version: row["version"] ?? 0,
  });
}

function entityToRow(entity: SpecialEntity) {
  return {
    id: entity.id,
    kind: entity.kind,
    name: entity.name,
    identity: entity.identity,
    personality: entity.personality,
    memories: entity.memories,
    goals: entity.goals,
    weapon_form: entity.weaponForm,
    human_form: entity.humanForm,
    heritage: entity.heritage,
    intrinsic_power: entity.intrinsicPower,
    class_name: entity.className,
    stage: entity.stage,
    current_form: entity.currentForm,
    aura_property: entity.auraProperty,
    base_model_id: entity.baseModelId,
    material: entity.material,
    composition_effects: entity.compositionEffects,
    base_profile: entity.baseProfile,
    profile: entity.profile,
    pv: entity.pv,
    dur: entity.dur,
    bearer_sheet_id: entity.bearerSheetId,
    item_instance_id: entity.itemInstanceId,
    resources: entity.resources,
    notes: entity.notes,
  };
}

async function requireAdmin(context: {
  supabase: { rpc: (fn: "has_player_admin") => PromiseLike<{ data: unknown }> };
}) {
  const { data } = await context.supabase.rpc("has_player_admin");
  return Boolean(data);
}

// Cadastro de Aura/Ego pelo mestre, com vínculo opcional já na criação.
export const createSpecialEntity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(createEntityInputSchema)
  .handler(async ({ data, context }) => {
    const admin = await requireAdmin(context);
    const built = buildSpecialEntity(data, admin);
    const entity: SpecialEntity = { ...built, bearerSheetId: data.bearerSheetId };
    const instance = data.bearerSheetId ? entityItemInstance(entity) : null;
    if (instance) entity.itemInstanceId = instance.id;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const commit = await supabaseAdmin.rpc("commit_special_entity", {
      _actor: context.userId,
      _request_id: crypto.randomUUID(),
      _expected_version: 0,
      _entity: json(entityToRow(entity)),
      _instance: instance ? json(instance) : null,
      _remove_instance_id: null,
      _label: `Entidade cadastrada: ${entity.name} (${entity.kind === "aura" ? "Aura" : "Ego"})`,
      _details: json({
        kind: entity.kind,
        stage: entity.stage,
        bearerSheetId: entity.bearerSheetId,
        state: entityState(entity),
        note: "Sem turno autônomo: recursos e atributos são do portador (9.10/9.11).",
      }),
    });
    if (commit.error) throw new Error(commit.error.message);
    return { id: commit.data, label: `Entidade cadastrada: ${entity.name}` };
  });

// Vínculo/desvínculo/troca de portador, estágio, forma, descanso e ajuste de
// integridade — sempre pelo mestre, preservando a integridade da entidade.
export const updateSpecialEntity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(updateEntityInputSchema)
  .handler(async ({ data, context }) => {
    const admin = await requireAdmin(context);
    if (!admin) throw new Error("Apenas o mestre (admin) gerencia Aura/Ego.");
    const row = await context.supabase
      .from("player_special_entities")
      .select("*")
      .eq("id", data.entityId)
      .single();
    if (row.error || !row.data) throw new Error("Entidade não encontrada.");
    const current = entityFromRow(row.data as Record<string, unknown>);
    let entity = current;
    let removeInstanceId: string | null = null;
    let label = "";
    if (data.action === "bind") {
      if (!data.bearerSheetId) throw new Error("Selecione o personagem portador.");
      entity = bindEntity(current, data.bearerSheetId);
      label = `Vínculo de ${entity.name} com novo portador`;
    } else if (data.action === "unbind") {
      removeInstanceId = current.itemInstanceId;
      entity = bindEntity(current, null);
      label = `Desvínculo de ${entity.name}`;
    } else if (data.action === "stage") {
      entity = applyEgoStage(current, data.stage);
      label = `${entity.name}: estágio ${egoStageLabels[data.stage]}`;
    } else if (data.action === "form") {
      entity = applyEntityForm(current, data.form);
      label = `${entity.name}: forma ${data.form}`;
    } else if (data.action === "rest") {
      entity = restEntity(current, data.restType);
      label = `${entity.name}: descanso ${data.restType === "short" ? "breve" : "longo"} do Ego`;
    } else {
      if (!data.reason.trim()) throw new Error("Informe o motivo do ajuste de integridade.");
      entity = adjustEntityIntegrity(current, data.pv, data.dur);
      label = `Integridade de ${entity.name} ajustada pelo mestre`;
    }
    const instance = entity.bearerSheetId ? entityItemInstance(entity) : null;
    if (instance) entity = { ...entity, itemInstanceId: instance.id };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const commit = await supabaseAdmin.rpc("commit_special_entity", {
      _actor: context.userId,
      _request_id: crypto.randomUUID(),
      _expected_version: data.expectedVersion,
      _entity: json(entityToRow(entity)),
      _instance: instance ? json(instance) : null,
      _remove_instance_id: removeInstanceId,
      _label: label,
      _details: json({
        action: data.action,
        reason: data.reason,
        before: {
          pv: current.pv,
          dur: current.dur,
          stage: current.stage,
          form: current.currentForm,
          bearerSheetId: current.bearerSheetId,
        },
        after: {
          pv: entity.pv,
          dur: entity.dur,
          stage: entity.stage,
          form: entity.currentForm,
          bearerSheetId: entity.bearerSheetId,
        },
        state: entityState(entity),
      }),
    });
    if (commit.error) throw new Error(commit.error.message);
    return { id: commit.data, label };
  });

// Transferência atômica entre personagens (dono da origem ou mestre).
export const transferItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(transferInputSchema)
  .handler(async ({ data, context }) => {
    const [s, i, p, a, dest] = await Promise.all([
      context.supabase
        .from("player_character_sheets")
        .select("*")
        .eq("id", data.originSheetId)
        .single(),
      context.supabase
        .from("player_item_instances")
        .select("*")
        .eq("sheet_id", data.originSheetId)
        .order("id")
        .limit(1000),
      context.supabase
        .from("player_progression")
        .select("state")
        .eq("sheet_id", data.originSheetId)
        .single(),
      context.supabase.rpc("has_player_admin"),
      context.supabase
        .from("player_character_sheets")
        .select("id,owner_id,status,sheet")
        .eq("id", data.destSheetId)
        .single(),
    ]);
    if (!s.data || s.error || i.error || p.error)
      throw new Error("Acesso negado à ficha de origem.");
    const admin = Boolean(a.data);
    if (s.data.owner_id !== context.userId && !admin)
      throw new Error("Transferência exige ser dono da ficha de origem ou mestre (admin).");
    if (!dest.data || dest.error || dest.data.status !== "active")
      throw new Error("Destino deve ser personagem ativo e visível.");
    if (s.data.version !== data.originVersion)
      throw new Error("Ficha alterada. Atualize antes de confirmar.");
    const state = combatStateSchema.parse(s.data.combat_state);
    if (state.pending) throw new Error("Confirme o ataque pendente antes de transferir.");
    const items = applyItemFlags(
      i.data.map((row) => itemSchema.parse(row)),
      state,
    );
    const item = items.find((x) => x.id === data.itemId);
    if (!item) throw new Error("Item não encontrado na ficha de origem.");
    const plan = planTransfer({
      item,
      quantity: data.quantity,
      originSheetId: data.originSheetId,
      destSheetId: data.destSheetId,
      actorId: context.userId,
      originOwnerId: s.data.owner_id,
      admin,
    });
    const originItems = plan.originItem
      ? items.map((x) => (x.id === item.id ? (plan.originItem as typeof x) : x))
      : items.filter((x) => x.id !== item.id);
    const sheet = {
      ...sheetSchema.parse(s.data.sheet),
      progression: progressionSchema.parse(p.data?.state),
    };
    sheet.equipmentEffects = equipmentBonuses(sheet, originItems, state);
    const normalized = normalizeResources(sheet, false);
    const originState = {
      ...state,
      totalDefense: state.totalDefense === item.id ? "" : state.totalDefense,
      fortified: state.fortified === item.id ? "" : state.fortified,
      thrownItems: state.thrownItems.filter((id) => id !== item.id),
      occupiedItems: state.occupiedItems.filter((id) => id !== item.id),
    };
    const destName = sheetSchema.parse(dest.data.sheet).identity.name;
    const totals = resourceTotals(normalized);
    const details = {
      item: item.profile.name,
      modelId: item.model_id,
      quality: item.quality,
      material: item.material,
      custom: item.profile.custom,
      quantity: data.quantity,
      pv: item.pv,
      dur: item.dur,
      unequipped: plan.unequipped,
      unbound: plan.unbound,
      reason: data.reason,
    };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const commit = await supabaseAdmin.rpc("commit_item_transfer", {
      _actor: context.userId,
      _request_id: crypto.randomUUID(),
      _request_id_dest: crypto.randomUUID(),
      _origin_sheet_id: data.originSheetId,
      _origin_version: data.originVersion,
      _dest_sheet_id: data.destSheetId,
      _item_id: data.itemId,
      _quantity: data.quantity,
      _new_item_id: plan.destItem.id,
      _origin_sheet: json(normalized),
      _origin_combat: json(originState),
      _origin_resources: json({
        ...totals,
        raceName: getRace(normalized)?.name ?? "",
        pvCurrent: normalized.resources?.pv ?? totals.pv,
        pkCurrent: normalized.resources?.pk ?? totals.pk,
      }),
      _label_out: `Transferido: ${item.profile.name} ×${data.quantity} → ${destName}`,
      _details_out: json({ ...details, direction: "out", destSheetId: data.destSheetId, destName }),
      _label_in: `Recebido: ${item.profile.name} ×${data.quantity}`,
      _details_in: json({ ...details, direction: "in", originSheetId: data.originSheetId }),
    });
    if (commit.error) throw new Error(commit.error.message);
    return { label: `Transferido: ${item.profile.name} ×${data.quantity} → ${destName}` };
  });

// Item personalizado do Mestre: cria e entrega, só registra, ou entrega um
// modelo customizado já registrado.
export const createCustomItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(customItemInputSchema)
  .handler(async ({ data, context }) => {
    const admin = await requireAdmin(context);
    if (!admin) throw new Error("Apenas o mestre (admin) cria item personalizado.");
    let modelId = data.existingModelId;
    let model: Record<string, unknown>;
    let instances: ReturnType<typeof customItemInstances> = [];
    if (modelId) {
      const row = await context.supabase
        .from("player_item_catalog")
        .select("id,name,category,model,custom")
        .eq("id", modelId)
        .single();
      if (row.error || !row.data || !row.data.custom)
        throw new Error("Modelo personalizado do Mestre não encontrado.");
      const definition = row.data.model as {
        quality?: string;
        material?: string;
        profile?: unknown;
      };
      const profile = profileSchema.parse(definition.profile);
      model = {
        id: modelId,
        name: row.data.name,
        category: row.data.category,
        quality: definition.quality,
        material: definition.material ?? "",
        profile,
      };
      instances = customItemInstances(
        {
          ...data,
          quality: (definition.quality ?? "Ferro") as typeof data.quality,
          material: definition.material ?? "",
        },
        profile,
        modelId,
      );
    } else {
      const profile = buildCustomItemProfile(data, admin);
      modelId = `custom-${crypto.randomUUID()}`;
      model = {
        id: modelId,
        name: data.name,
        category: data.category,
        quality: data.quality,
        material: data.material,
        profile,
      };
      instances = customItemInstances(data, profile, modelId);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const commit = await supabaseAdmin.rpc("commit_custom_item", {
      _actor: context.userId,
      _request_id: crypto.randomUUID(),
      _model: json(model),
      _instances: json(data.deliverSheetId ? instances : []),
      _sheet_id: data.deliverSheetId,
      _label: `Item do Mestre: ${String(model["name"])} ×${data.quantity}`,
      _details: json({
        modelId,
        quality: model["quality"],
        material: model["material"],
        quantity: data.quantity,
        delivered: Boolean(data.deliverSheetId),
        reason: data.reason,
      }),
    });
    if (commit.error) throw new Error(commit.error.message);
    return {
      modelId: commit.data,
      label: data.deliverSheetId
        ? `Item do Mestre entregue: ${String(model["name"])}`
        : `Item do Mestre registrado: ${String(model["name"])}`,
    };
  });

import { profileSchema, type Item, type ItemProfile } from "./combat-model";
import {
  allProperties,
  findModel,
  materialByName,
  modelProfile,
  validateMaterial,
  validateQualityLimits,
} from "./item-catalog";
import {
  specialEntitySchema,
  type CreateEntityInput,
  type CustomItemInput,
  type EgoStage,
  type SpecialEntity,
} from "./entity-model";

// Lógica pura da Fase 5 (Frente C). Sem turno autônomo: Aura/Ego agem pelos
// recursos e atributos do portador (9.10/9.11); a Propriedade de Aura exige
// cooperação declarada da consciência, resolvida com o mestre.

// Bônus estruturais do estágio do Ego SUBSTITUEM os anteriores (9.11).
export const egoStageBonus: Record<EgoStage, { pv: number; dur: number; rde: number }> = {
  I: { pv: 10, dur: 20, rde: 1 },
  II: { pv: 25, dur: 40, rde: 2 },
  III: { pv: 50, dur: 70, rde: 3 },
};

// Perfil da forma de arma do Ego: dano-base/alcance/crítico/propriedades do
// modelo Ferro, sem dados adicionais pela qualidade Ego (9.11); só a
// integridade recebe o bônus do estágio.
export function egoWeaponProfile(base: ItemProfile, stage: EgoStage): ItemProfile {
  const bonus = egoStageBonus[stage];
  return profileSchema.parse({
    ...base,
    pv: base.pv + bonus.pv,
    dur: base.dur + bonus.dur,
    rde: base.rde + bonus.rde,
  });
}

export type EntityState = "ativa" | "colapso" | "consciencia-extinta";
export function entityState(entity: Pick<SpecialEntity, "kind" | "pv">): EntityState {
  if (entity.pv > 0) return "ativa";
  // Ego a 0 PV entra em Colapso (consciência preservada); Aura a 0 PV tem a
  // consciência extinta e reconstrução física não a restaura (9.10/9.11).
  return entity.kind === "ego" ? "colapso" : "consciencia-extinta";
}
export const entityStateLabel: Record<EntityState, string> = {
  ativa: "Ativa",
  colapso:
    "Colapso — não ataca, defende, transmuta nem usa herança/Poder Intrínseco/classe/intervenções (9.11)",
  "consciencia-extinta":
    "Consciência extinta — reconstrução física não restaura consciência nem Propriedade de Aura (9.10)",
};

function requireAdmin(admin: boolean, what: string) {
  if (!admin)
    throw new Error(
      `Apenas o mestre (admin) pode ${what}. Jogador comum não cadastra Aura/Ego nem item do Mestre.`,
    );
}
export const canManageEntities = (admin: boolean) => admin;
export const canCreateCustomItem = (admin: boolean) => admin;
export function canTransfer(actorId: string, originOwnerId: string, admin: boolean) {
  return admin || actorId === originOwnerId;
}

function validateKnownProperties(properties: string[]) {
  for (const name of properties) {
    const base = name
      .replace(/\*$/, "")
      .replace(/ (?:\d+ m|\(\d+\)|(?:\d+)?d\d+)$/, "")
      .trim();
    if (!allProperties.some((p) => p.name === base))
      throw new Error(`Propriedade fora do catálogo do livro: ${name}.`);
  }
  if (new Set(properties).size !== properties.length) throw new Error("Propriedade duplicada.");
}

// Cadastro de entidade pelo mestre. Retorna a entidade pronta para persistir
// (sem vínculo aplicado: bearerSheetId/itemInstanceId são ligados no commit).
export function buildSpecialEntity(
  input: CreateEntityInput,
  admin: boolean,
  id = crypto.randomUUID(),
): SpecialEntity {
  requireAdmin(admin, "cadastrar Aura/Ego");
  const material = validateMaterial(input.material);
  let baseProfile: ItemProfile;
  let profile: ItemProfile;
  let compositionEffects = 0;
  if (input.kind === "aura") {
    if (!input.auraProperty?.name.trim())
      throw new Error(
        "Aura exige exatamente 1 Propriedade de Aura nomeada (9.10); ela não adquire uma segunda.",
      );
    const model = input.baseModelId ? findModel(input.baseModelId) : undefined;
    if (input.baseModelId && !model) throw new Error("Modelo de Aura não encontrado no catálogo.");
    if (model && model.category !== "Aura")
      throw new Error(
        "Modelo base de Aura deve ser uma Arma de Aura do catálogo (9.10) ou perfil próprio do mestre.",
      );
    if (model) {
      profile = modelProfile(model, "Aura", input.material);
      compositionEffects = profile.compositionEffects;
      baseProfile = profile;
    } else {
      if (!input.weaponForm.trim()) throw new Error("Informe a forma de arma da Aura (9.10).");
      if (input.customPv <= 0)
        throw new Error("Aura própria do mestre exige PV estrutural maior que zero (9.10).");
      validateKnownProperties(input.customProperties);
      compositionEffects = material && material.tier !== "convencional" ? 1 : 0;
      if (compositionEffects && material?.tier === "lendário") compositionEffects = 1;
      profile = profileSchema.parse({
        name: input.name,
        category: "Aura",
        section: "9.10",
        description: input.identity || `Arma de Aura — ${input.weaponForm}`,
        damage: input.customDamage,
        damageType: input.customDamageType,
        critical: input.customCritical,
        multiplier: input.customMultiplier,
        range: input.customRange,
        pv: input.customPv,
        dur: input.customDur,
        rde: input.customRde,
        properties: input.customProperties,
        natural: input.customProperties.filter((p) =>
          ["Leve", "Pesada", "Versátil", "Duas Mãos", "Alcance", "Arremessável", "Acrobática"].some(
            (n) => p.startsWith(n),
          ),
        ),
        auraProperty: `${input.auraProperty.name} — ${input.auraProperty.effect}`,
        compositionEffects,
        materialEffect:
          material && material.tier !== "convencional"
            ? String((material.original as Record<string, string>)["Efeito compatível"] ?? "")
            : "",
        materialManual: Boolean(material && material.tier !== "convencional"),
      });
      baseProfile = profile;
    }
    // Tetos da Frente B: até 3 especiais, até 2 efeitos de composição,
    // exatamente 1 Propriedade de Aura, nenhuma sobrenatural avulsa.
    validateQualityLimits({
      quality: "Aura",
      properties: profile.properties,
      category: profile.category,
      auraProperty: input.auraProperty.name,
      compositionEffects,
    });
    profile = profileSchema.parse({
      ...profile,
      name: input.name,
      auraProperty: `${input.auraProperty.name} — ${input.auraProperty.effect}`,
      entityId: id,
      entityKind: "aura",
      entityForm: "arma",
    });
    baseProfile = profile;
  } else {
    if (!input.baseModelId) throw new Error("Ego exige o modelo Ferro da forma original (9.11).");
    const model = findModel(input.baseModelId);
    if (!model) throw new Error("Modelo da forma original não encontrado no catálogo.");
    if (!["Armas corpo a corpo", "Armas à distância", "Escudos"].includes(model.category))
      throw new Error(
        "Forma original do Ego deve ser arma ou escudo do catálogo (perfil Ferro, 9.11).",
      );
    if (!input.humanForm.trim()) throw new Error("Informe a forma humana do Ego (9.11).");
    if (!input.intrinsicPower.trim()) throw new Error("Informe o Poder Intrínseco do Ego (9.11).");
    // Composição não muda permanentemente (9.11): material é registro, sem
    // delta estrutural nem efeito automático sobre o perfil Ferro.
    compositionEffects = material && material.tier !== "convencional" ? 1 : 0;
    baseProfile = modelProfile(model, "Ferro");
    profile = profileSchema.parse({
      ...egoWeaponProfile(baseProfile, input.stage),
      name: input.name,
      entityId: id,
      entityKind: "ego",
      entityForm: "arma",
    });
    baseProfile = profileSchema.parse({
      ...baseProfile,
      name: input.name,
      entityId: id,
      entityKind: "ego",
      entityForm: "arma",
    });
  }
  return specialEntitySchema.parse({
    id,
    kind: input.kind,
    name: input.name,
    identity: input.identity,
    personality: input.personality,
    memories: input.memories,
    goals: input.goals,
    weaponForm: input.weaponForm || profile.name,
    humanForm: input.kind === "ego" ? input.humanForm : "",
    heritage: input.kind === "ego" ? input.heritage : "",
    intrinsicPower: input.kind === "ego" ? input.intrinsicPower : "",
    className: input.kind === "ego" ? input.className : "",
    stage: input.kind === "ego" ? input.stage : null,
    currentForm: "arma",
    auraProperty: input.kind === "aura" ? input.auraProperty : null,
    baseModelId: input.baseModelId,
    material: input.material,
    compositionEffects,
    baseProfile,
    profile,
    pv: profile.pv,
    dur: profile.dur,
    bearerSheetId: null,
    itemInstanceId: null,
    resources: input.resources,
    notes: input.notes,
    version: 0,
  });
}

// Instância espelho no inventário do portador: é por ela que ataque, Aparar,
// Defesa Total e desgaste funcionam com as regras já existentes. A entidade
// continua sendo a fonte da integridade (sincronizada na RPC de ação).
export function entityItemInstance(
  entity: SpecialEntity,
  instanceId = entity.itemInstanceId ?? crypto.randomUUID(),
): Item {
  return {
    id: instanceId,
    model_id: entity.baseModelId || `custom-entity-${entity.id}`,
    quality: entity.kind === "aura" ? "Aura" : "Ego",
    material: entity.material,
    quantity: 1,
    profile: profileSchema.parse({
      ...entity.profile,
      entityId: entity.id,
      entityKind: entity.kind,
      entityForm: entity.currentForm,
    }),
    pv: entity.pv,
    dur: entity.dur,
    slot: "",
    bound: false,
    thrown: false,
    occupied: false,
    loaded: 0,
    notes:
      entity.kind === "aura"
        ? "Entidade especial (Aura, 9.10) — cadastro e vínculo pelo mestre; sem turno autônomo."
        : "Entidade especial (Ego, 9.11) — cadastro e vínculo pelo mestre; sem turno autônomo.",
  };
}

// Troca de estágio: bônus substituem; dano absoluto sofrido é preservado e
// Colapso (0 PV) não é encerrado por mudança de estágio — só descanso longo.
export function applyEgoStage(entity: SpecialEntity, stage: EgoStage): SpecialEntity {
  if (entity.kind !== "ego")
    throw new Error("Estágio I/II/III é regra de Ego (9.11), não de Aura.");
  const profile = profileSchema.parse({
    ...egoWeaponProfile(entity.baseProfile, stage),
    entityId: entity.id,
    entityKind: "ego",
    entityForm: entity.currentForm,
  });
  const lostPv = Math.max(0, entity.profile.pv - entity.pv);
  const lostDur = Math.max(0, entity.profile.dur - entity.dur);
  return {
    ...entity,
    stage,
    profile,
    pv: entity.pv === 0 ? 0 : Math.max(0, profile.pv - lostPv),
    dur: Math.max(0, profile.dur - lostDur),
  };
}

// Transmutação/troca de forma não restaura integridade (9.11).
export function applyEntityForm(entity: SpecialEntity, form: "arma" | "humana"): SpecialEntity {
  if (entity.kind !== "ego")
    throw new Error("Aura não possui forma humana nem transmutação (9.10).");
  if (entity.pv === 0 && form !== entity.currentForm)
    throw new Error("Ego em Colapso não transmuta (9.11); descanso longo encerra o Colapso.");
  return {
    ...entity,
    currentForm: form,
    profile: profileSchema.parse({ ...entity.profile, entityForm: form }),
  };
}

// Descanso do Ego (9.11): breve recupera metade da DUR máxima (piso);
// longo recupera toda DUR e PV e encerra Colapso. Aura não tem descanso
// próprio no livro — reparação pelo Ofício antes da destruição (9.10).
export function restEntity(entity: SpecialEntity, restType: "short" | "long"): SpecialEntity {
  if (entity.kind !== "ego")
    throw new Error(
      "Aura não possui descanso próprio (9.10): reparação pelo Ofício antes da destruição; consciência extinta não se restaura.",
    );
  if (restType === "short")
    return {
      ...entity,
      dur: Math.min(entity.profile.dur, entity.dur + Math.floor(entity.profile.dur / 2)),
    };
  return { ...entity, pv: entity.profile.pv, dur: entity.profile.dur };
}

// Ajuste de integridade pelo mestre (dano direto, efeito específico etc.),
// sempre dentro dos máximos e com motivo registrado no histórico.
export function adjustEntityIntegrity(
  entity: SpecialEntity,
  pv: number | null,
  dur: number | null,
): SpecialEntity {
  const nextPv = pv === null ? entity.pv : pv;
  const nextDur = dur === null ? entity.dur : dur;
  if (nextPv < 0 || nextPv > entity.profile.pv)
    throw new Error(`PV da entidade deve ficar entre 0 e ${entity.profile.pv}.`);
  if (nextDur < 0 || nextDur > entity.profile.dur)
    throw new Error(`DUR da entidade deve ficar entre 0 e ${entity.profile.dur}.`);
  if (entity.kind === "aura" && entity.pv === 0 && nextPv > 0)
    throw new Error(
      "Consciência da Aura extinta a 0 PV: reconstrução física não restaura consciência nem propriedade (9.10).",
    );
  return { ...entity, pv: nextPv, dur: nextDur };
}

// Vínculo/desvínculo/troca de portador preserva integridade, estágio e
// identidade: trocar de portador não restaura reservas (9.11; idem Aura).
export function bindEntity(entity: SpecialEntity, bearerSheetId: string | null): SpecialEntity {
  return { ...entity, bearerSheetId, itemInstanceId: bearerSheetId ? entity.itemInstanceId : null };
}

// Transferência entre personagens (plano puro; a RPC repete as guardas).
// Escolha documentada: item equipado/vinculado é desequipado e desvinculado
// na mesma ação atômica; chega guardado ao destino. Pilha parcial divide sem
// duplicar. Entidade Aura/Ego não transfere como item comum.
export function planTransfer(input: {
  item: Item;
  quantity: number;
  originSheetId: string;
  destSheetId: string;
  actorId: string;
  originOwnerId: string;
  admin: boolean;
  newItemId?: string;
}): { originItem: Item | null; destItem: Item; unequipped: boolean; unbound: boolean } {
  if (!canTransfer(input.actorId, input.originOwnerId, input.admin))
    throw new Error("Transferência exige ser dono da ficha de origem ou mestre (admin).");
  if (input.originSheetId === input.destSheetId)
    throw new Error("Destino deve ser outro personagem.");
  const { item, quantity } = input;
  if (item.profile.entityId || item.quality === "Aura" || item.quality === "Ego")
    throw new Error(
      "Aura/Ego não transferem como item comum: vínculo e troca de portador são cadastro do mestre (9.10/9.11).",
    );
  if (item.thrown) throw new Error("Arma arremessada: recupere-a antes de transferir.");
  if (item.occupied)
    throw new Error(
      "Equipamento ocupado contendo o alvo (Enredante): libere-o antes de transferir.",
    );
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > item.quantity)
    throw new Error(`Quantidade inválida: a pilha tem ${item.quantity}.`);
  const partial = quantity < item.quantity;
  const destItem: Item = {
    ...structuredClone(item),
    id: partial ? (input.newItemId ?? crypto.randomUUID()) : item.id,
    quantity,
    slot: "",
    bound: false,
    thrown: false,
    occupied: false,
    loaded: partial ? 0 : item.loaded,
  };
  return {
    originItem: partial ? { ...item, quantity: item.quantity - quantity } : null,
    destItem,
    unequipped: Boolean(item.slot),
    unbound: item.bound,
  };
}

// Item personalizado do Mestre: marcado custom, qualidade comum, material dos
// 21 do livro e tetos de propriedades da Frente B. Aura/Ego ficam de fora.
export function buildCustomItemProfile(input: CustomItemInput, admin: boolean): ItemProfile {
  requireAdmin(admin, "criar item personalizado do Mestre");
  if (input.quality === "Aura" || input.quality === "Ego")
    throw new Error(
      "Item do Mestre não cria Aura/Ego: use o cadastro de entidade especial (9.10/9.11).",
    );
  if (!input.name.trim()) throw new Error("Informe o nome do item personalizado.");
  if (!input.category.trim()) throw new Error("Informe a categoria do item personalizado.");
  if (input.category === "Aura")
    throw new Error("Categoria Aura é entidade especial, não item personalizado comum (9.10).");
  const material = validateMaterial(input.material);
  const specialMaterial = Boolean(material && material.tier !== "convencional");
  if (specialMaterial && input.quality !== "Mágica")
    throw new Error(
      `Material ${material?.tier} (${input.material}) só concede efeito em qualidade Mágica (9.4).`,
    );
  validateKnownProperties(input.properties);
  const compositionEffects = specialMaterial ? 1 : 0;
  validateQualityLimits({
    quality: input.quality,
    properties: input.properties,
    category: input.category,
    compositionEffects,
  });
  const bonuses =
    input.bonusStat && input.bonusValue !== 0
      ? [
          {
            source: input.name,
            stat: input.bonusStat,
            value: input.bonusValue,
            group: `accessory:${input.bonusStat}`,
          },
        ]
      : [];
  return profileSchema.parse({
    name: input.name,
    category: input.category,
    section: "Personalizado (Mestre)",
    description: input.description || "Item personalizado criado pelo Mestre.",
    damage: input.damage,
    damageType: input.damageType,
    critical: input.critical,
    multiplier: input.multiplier,
    range: input.range,
    pv: input.pv,
    dur: input.dur,
    rde: input.rde,
    ca: input.ca,
    rdPhysical: input.rdPhysical,
    rdEnergy: input.rdEnergy,
    slot: input.slot,
    proficiency: input.proficiency,
    properties: input.properties,
    natural: input.properties.filter((p) =>
      [
        "Leve",
        "Pesada",
        "Versátil",
        "Duas Mãos",
        "Alcance",
        "Arremessável",
        "Acrobática",
        "Ocultável",
        "Recarga",
        "Repetidora",
      ].some((n) => p.startsWith(n)),
    ),
    bonuses,
    chosenProperties: input.properties,
    compositionEffects,
    materialEffect: specialMaterial
      ? String((material?.original as Record<string, string>)["Efeito compatível"] ?? "")
      : "",
    materialManual: specialMaterial,
    custom: true,
  });
}

export function customItemInstances(
  input: CustomItemInput,
  profile: ItemProfile,
  modelId: string,
): Item[] {
  const make = (): Item => ({
    id: crypto.randomUUID(),
    model_id: modelId,
    quality: input.quality,
    material: input.material,
    quantity: 1,
    profile,
    pv: profile.pv,
    dur: profile.dur,
    slot: "",
    bound: false,
    thrown: false,
    occupied: false,
    loaded: 0,
    notes: "Item personalizado do Mestre.",
  });
  if (profile.pv > 0) return Array.from({ length: input.quantity }, make);
  return [{ ...make(), quantity: input.quantity }];
}

export { materialByName };

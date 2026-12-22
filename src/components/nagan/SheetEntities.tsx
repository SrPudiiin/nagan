import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Ghost, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { catalog, itemModels } from "@/lib/nagan/item-catalog";
import {
  auraPropertyCategories,
  egoStageLabels,
  egoStages,
  type EgoStage,
  type SpecialEntity,
} from "@/lib/nagan/entity-model";
import { entityState, entityStateLabel } from "@/lib/nagan/entities";
import { createSpecialEntity, updateSpecialEntity } from "@/lib/nagan/entities.functions";
import { useSheetWorkspace } from "./SheetWorkspace";

// Fase 5 (Frente C): Aura (9.10) e Ego (9.11) como entidades conscientes.
// Sem turno autônomo: agem pelos recursos/atributos do portador. Cadastro,
// vínculo, estágio, forma e descanso são do mestre; o portador declara a
// Propriedade de Aura com cooperação confirmada da consciência.
const emptyForm = {
  kind: "aura" as "aura" | "ego",
  name: "",
  identity: "",
  personality: "",
  memories: "",
  goals: "",
  weaponForm: "",
  humanForm: "",
  heritage: "",
  intrinsicPower: "",
  className: "",
  stage: "I" as EgoStage,
  baseModelId: "",
  material: "",
  bearerSheetId: "",
  auraName: "",
  auraCategory: "especial" as (typeof auraPropertyCategories)[number],
  auraConcept: "",
  auraEffect: "",
  auraCost: "",
  auraRange: "",
  auraDuration: "",
  auraTest: "",
  auraFrequency: "",
  auraLimitations: "",
  customDamage: "d8",
  customDamageType: "C",
  customPv: 40,
  customDur: 50,
  customRde: 3,
  customProperties: "",
  notes: "",
};

function IntegrityBar({
  label,
  value,
  max,
  tone,
}: {
  label: string;
  value: number;
  max: number;
  tone: string;
}) {
  return (
    <div className="space-y-1">
      <p className="font-mono text-xs text-muted-foreground">
        {label} {value}/{max}
      </p>
      <progress
        aria-label={label}
        className={`resource-bar ${tone}`}
        value={value}
        max={Math.max(1, max)}
      />
    </div>
  );
}

function EntityCard({ entity }: { entity: SpecialEntity }) {
  const { id, combat, editable, busy, act, refresh } = useSheetWorkspace();
  const update = useServerFn(updateSpecialEntity);
  const [working, setWorking] = useState(false);
  const [bearer, setBearer] = useState("");
  const [stage, setStage] = useState<EgoStage>(entity.stage ?? "I");
  const [pv, setPv] = useState(entity.pv);
  const [dur, setDur] = useState(entity.dur);
  const [reason, setReason] = useState("");
  const [cooperation, setCooperation] = useState(false);
  const [declaration, setDeclaration] = useState("");
  const state = entityState(entity);
  const boundHere = entity.bearerSheetId === id;
  const instance = combat.items.find((i) => i.profile.entityId === entity.id);

  async function run(
    action: "bind" | "unbind" | "stage" | "form" | "rest" | "integrity",
    extra: Record<string, unknown> = {},
  ) {
    if (working) return;
    setWorking(true);
    try {
      const result = await update({
        data: {
          entityId: entity.id,
          expectedVersion: entity.version,
          action,
          bearerSheetId: null,
          stage,
          form: entity.currentForm === "arma" ? "humana" : "arma",
          restType: "short",
          pv: null,
          dur: null,
          reason,
          ...extra,
        } as never,
      });
      await refresh();
      toast.success(result.label);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar a entidade.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <article className="min-w-0 rounded-sm border border-border bg-card p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={`mb-1 text-xs ${entity.kind === "aura" ? "text-term-warn" : "text-term-ok"}`}
          >
            {entity.kind === "aura" ? "Arma de Aura · Cap. 9.10" : "Arma de Ego · Cap. 9.11"}
            {entity.stage ? ` · Estágio ${egoStageLabels[entity.stage]}` : ""}
            {entity.kind === "ego" ? ` · Forma ${entity.currentForm}` : ""}
          </p>
          <h3 className="break-words text-lg">{entity.name}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {entity.weaponForm}
            {entity.material ? ` · ${entity.material}` : ""} ·{" "}
            {boundHere
              ? "Vinculada a este personagem"
              : entity.bearerSheetId
                ? "Vinculada a outro personagem"
                : "Sem portador (com o mestre)"}
          </p>
        </div>
        <span className="shrink-0 font-mono text-sm text-primary">
          {entity.profile.damage} {entity.profile.damageType}
        </span>
      </header>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <IntegrityBar
          label="PV estrutural"
          value={entity.pv}
          max={entity.profile.pv}
          tone="resource-hp"
        />
        <IntegrityBar
          label={`DUR · RDE ${entity.profile.rde}`}
          value={entity.dur}
          max={entity.profile.dur}
          tone="resource-pe"
        />
      </div>
      <p
        className={`mt-2 text-xs ${state === "ativa" ? "text-muted-foreground" : "text-term-warn"}`}
      >
        {entityStateLabel[state]}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Sem turno autônomo: utiliza recursos e atributos do portador.
        {instance?.slot ? ` Empunhada em ${instance.slot}.` : ""}
      </p>

      {entity.auraProperty && (
        <p className="mt-3 text-sm">
          <span className="text-term-warn">Propriedade de Aura — {entity.auraProperty.name}</span>{" "}
          <span className="text-muted-foreground">
            ({entity.auraProperty.category}) {entity.auraProperty.effect}
            {entity.auraProperty.cost ? ` Custo: ${entity.auraProperty.cost}.` : ""}
            {entity.auraProperty.frequency ? ` Frequência: ${entity.auraProperty.frequency}.` : ""}
          </span>
        </p>
      )}
      {entity.kind === "ego" && (
        <dl className="mt-3 space-y-1 text-sm text-muted-foreground">
          {entity.humanForm && <p>Forma humana: {entity.humanForm} (CA 10, mesma integridade)</p>}
          {entity.heritage && <p>Herança: {entity.heritage}</p>}
          {entity.intrinsicPower && <p>Poder Intrínseco: {entity.intrinsicPower}</p>}
          {entity.className && <p>Classe: {entity.className}</p>}
          {(entity.resources.pk ||
            entity.resources.classResources ||
            entity.resources.intervention) && (
            <p>
              Recursos/intervenção (manual):{" "}
              {[entity.resources.pk, entity.resources.classResources, entity.resources.intervention]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </dl>
      )}
      {(entity.personality || entity.memories || entity.goals || entity.identity) && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-primary">
            Identidade, personalidade, memórias e objetivos
          </summary>
          <div className="mt-2 space-y-2 leading-relaxed text-muted-foreground">
            {entity.identity && <p>Identidade/origem: {entity.identity}</p>}
            {entity.personality && <p>Personalidade: {entity.personality}</p>}
            {entity.memories && <p>Memórias: {entity.memories}</p>}
            {entity.goals && <p>Objetivos: {entity.goals}</p>}
            {entity.notes && <p>Notas do mestre: {entity.notes}</p>}
          </div>
        </details>
      )}

      {editable && boundHere && entity.kind === "aura" && instance && (
        <div className="mt-4 space-y-2 border-t border-border pt-3">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              aria-label="Consciência cooperou"
              checked={cooperation}
              onCheckedChange={(v) => setCooperation(v === true)}
            />
            A consciência cooperou com a ativação (9.10)
          </label>
          <Input
            aria-label="Declaração da Propriedade de Aura"
            placeholder="Declaração: como a propriedade é ativada"
            value={declaration}
            onChange={(e) => setDeclaration(e.target.value)}
          />
          <Button
            size="sm"
            disabled={busy || !instance.slot}
            onClick={() =>
              void act({
                kind: "aura-property",
                itemId: instance.id,
                cooperation,
                reason: declaration,
              })
            }
          >
            <Sparkles size={14} /> Declarar Propriedade de Aura
          </Button>
          {!instance.slot && (
            <p className="text-xs text-muted-foreground">
              Empunhe a arma para declarar a propriedade.
            </p>
          )}
        </div>
      )}

      {combat.admin && (
        <div className="mt-4 space-y-3 border-t border-border pt-3">
          <p className="text-xs text-primary">MESTRE</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              Portador
              <select
                className="system-select mt-1 block"
                aria-label={`Portador de ${entity.name}`}
                value={bearer}
                onChange={(e) => setBearer(e.target.value)}
              >
                <option value="">Selecionar personagem</option>
                <option value={id}>Este personagem</option>
                {(combat.transferTargets ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              variant="outline"
              disabled={working || !bearer}
              onClick={() => void run("bind", { bearerSheetId: bearer })}
            >
              Vincular / trocar portador
            </Button>
            {entity.bearerSheetId && (
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={() => void run("unbind")}
              >
                Desvincular
              </Button>
            )}
          </div>
          {entity.kind === "ego" && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm">
                Estágio
                <select
                  className="system-select mt-1 block"
                  aria-label={`Estágio de ${entity.name}`}
                  value={stage}
                  onChange={(e) => setStage(e.target.value as EgoStage)}
                >
                  {egoStages.map((s) => (
                    <option key={s} value={s}>
                      {egoStageLabels[s]}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={() => void run("stage")}
              >
                Aplicar estágio
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={() => void run("form")}
              >
                Transmutar para forma {entity.currentForm === "arma" ? "humana" : "arma"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={() => void run("rest", { restType: "short" })}
              >
                Descanso breve do Ego
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={() => void run("rest", { restType: "long" })}
              >
                Descanso longo do Ego
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              PV
              <Input
                aria-label={`PV de ${entity.name}`}
                type="number"
                min={0}
                value={pv}
                onChange={(e) => setPv(Number(e.target.value))}
              />
            </label>
            <label className="text-sm">
              DUR
              <Input
                aria-label={`DUR de ${entity.name}`}
                type="number"
                min={0}
                value={dur}
                onChange={(e) => setDur(Number(e.target.value))}
              />
            </label>
            <label className="min-w-40 flex-1 text-sm">
              Motivo do ajuste (opcional)
              <Input
                aria-label="Motivo do ajuste de integridade"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <Button
              size="sm"
              variant="outline"
              disabled={working}
              onClick={() => void run("integrity", { pv, dur })}
            >
              Ajustar integridade
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

export function SheetEntities() {
  const { id, combat, refresh } = useSheetWorkspace();
  const create = useServerFn(createSpecialEntity);
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const set = (key: keyof typeof emptyForm, value: string | number) =>
    setForm((f) => ({ ...f, [key]: value }));
  const auraModels = itemModels.filter((m) => m.category === "Aura");
  const egoModels = itemModels.filter((m) =>
    ["Armas corpo a corpo", "Armas à distância", "Escudos"].includes(m.category),
  );

  async function submit() {
    if (working) return;
    setWorking(true);
    try {
      const result = await create({
        data: {
          kind: form.kind,
          name: form.name,
          identity: form.identity,
          personality: form.personality,
          memories: form.memories,
          goals: form.goals,
          weaponForm: form.weaponForm,
          humanForm: form.humanForm,
          heritage: form.heritage,
          intrinsicPower: form.intrinsicPower,
          className: form.className,
          stage: form.stage,
          auraProperty:
            form.kind === "aura"
              ? {
                  name: form.auraName,
                  category: form.auraCategory,
                  concept: form.auraConcept,
                  effect: form.auraEffect,
                  cost: form.auraCost,
                  range: form.auraRange,
                  duration: form.auraDuration,
                  test: form.auraTest,
                  frequency: form.auraFrequency,
                  limitations: form.auraLimitations,
                }
              : null,
          baseModelId: form.baseModelId,
          material: form.material,
          customDamage: form.customDamage,
          customDamageType: form.customDamageType,
          customCritical: 20,
          customMultiplier: 2,
          customRange: 1.5,
          customPv: form.customPv,
          customDur: form.customDur,
          customRde: form.customRde,
          customProperties: form.customProperties
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean),
          bearerSheetId: form.bearerSheetId || null,
          resources: { pk: "", classResources: "", intervention: "" },
          notes: form.notes,
        } as never,
      });
      await refresh();
      toast.success(result.label);
      setOpen(false);
      setForm(emptyForm);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível cadastrar a entidade.");
    } finally {
      setWorking(false);
    }
  }

  const field = (label: string, key: keyof typeof emptyForm, placeholder = "") => (
    <label className="text-sm">
      {label}
      <Input
        aria-label={label}
        className="mt-1"
        placeholder={placeholder}
        value={String(form[key])}
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );

  return (
    <section className="mt-10">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl text-primary">
          <Ghost size={20} /> ENTIDADES ESPECIAIS — AURA E EGO
        </h2>
        {combat.admin && !combat.entitiesUnavailable && (
          <Button variant="outline" onClick={() => setOpen(true)}>
            <Plus size={16} /> Cadastrar Aura/Ego
          </Button>
        )}
      </header>
      {combat.entitiesUnavailable ? (
        <p className="border-y border-border py-6 text-sm text-term-warn">
          Cadastro de Aura/Ego indisponível: migração 0009 ainda não aplicada no banco.
        </p>
      ) : (combat.entities ?? []).length === 0 ? (
        <p className="border-y border-border py-6 text-sm text-muted-foreground">
          Nenhuma entidade Aura/Ego vinculada. São seres conscientes cadastrados e vinculados pelo
          mestre — nunca itens de catálogo ou loja (9.10/9.11).
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(combat.entities ?? []).map((entity) => (
            <EntityCard key={`${entity.id}-${entity.version}`} entity={entity} />
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Cadastrar entidade especial</DialogTitle>
            <DialogDescription>
              Aura (9.10) e Ego (9.11) são NPCs/seres conscientes do mestre, sem turno autônomo e
              sem preço de loja.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Tipo
              <select
                className="system-select mt-1 w-full"
                aria-label="Tipo de entidade"
                value={form.kind}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    kind: e.target.value as "aura" | "ego",
                    baseModelId: "",
                  }))
                }
              >
                <option value="aura">Arma de Aura (9.10)</option>
                <option value="ego">Arma de Ego (9.11)</option>
              </select>
            </label>
            {field("Nome da entidade", "name")}
            {field("Identidade / origem", "identity")}
            {field("Personalidade", "personality")}
            {field("Memórias", "memories")}
            {field("Objetivos", "goals")}
            {form.kind === "aura" ? (
              <>
                <label className="text-sm">
                  Modelo do catálogo 9.10 ou perfil próprio
                  <select
                    className="system-select mt-1 w-full"
                    aria-label="Modelo base da Aura"
                    value={form.baseModelId}
                    onChange={(e) => set("baseModelId", e.target.value)}
                  >
                    <option value="">Perfil próprio do mestre</option>
                    {auraModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                {field("Forma de arma", "weaponForm", "Ex.: Espadão")}
                {!form.baseModelId && (
                  <>
                    {field("Dano (ex.: 2d6)", "customDamage")}
                    {field("Tipo de dano (C/P/I)", "customDamageType")}
                    <label className="text-sm">
                      PV / DUR / RDE
                      <span className="mt-1 grid grid-cols-3 gap-2">
                        <Input
                          aria-label="PV da Aura própria"
                          type="number"
                          min={1}
                          value={form.customPv}
                          onChange={(e) => set("customPv", Number(e.target.value))}
                        />
                        <Input
                          aria-label="DUR da Aura própria"
                          type="number"
                          min={0}
                          value={form.customDur}
                          onChange={(e) => set("customDur", Number(e.target.value))}
                        />
                        <Input
                          aria-label="RDE da Aura própria"
                          type="number"
                          min={0}
                          value={form.customRde}
                          onChange={(e) => set("customRde", Number(e.target.value))}
                        />
                      </span>
                    </label>
                    {field(
                      "Propriedades especiais (até 3, separadas por vírgula)",
                      "customProperties",
                      "Ex.: Poderosa, Aparar",
                    )}
                  </>
                )}
                {field("Propriedade de Aura — nome (única)", "auraName")}
                <label className="text-sm">
                  Categoria da Propriedade de Aura
                  <select
                    className="system-select mt-1 w-full"
                    aria-label="Categoria da Propriedade de Aura"
                    value={form.auraCategory}
                    onChange={(e) => set("auraCategory", e.target.value)}
                  >
                    {auraPropertyCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                {field("Propriedade de Aura — efeito", "auraEffect")}
                {field("Propriedade de Aura — custo", "auraCost", "Ex.: 2 PK")}
                {field("Propriedade de Aura — frequência", "auraFrequency", "Ex.: 1/turno")}
                {field("Propriedade de Aura — limitações", "auraLimitations")}
              </>
            ) : (
              <>
                <label className="text-sm">
                  Forma original (modelo Ferro)
                  <select
                    className="system-select mt-1 w-full"
                    aria-label="Forma original do Ego"
                    value={form.baseModelId}
                    onChange={(e) => set("baseModelId", e.target.value)}
                  >
                    <option value="">Selecionar arma/escudo</option>
                    {egoModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.category}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  Estágio
                  <select
                    className="system-select mt-1 w-full"
                    aria-label="Estágio do Ego"
                    value={form.stage}
                    onChange={(e) => set("stage", e.target.value)}
                  >
                    {egoStages.map((s) => (
                      <option key={s} value={s}>
                        {egoStageLabels[s]}
                      </option>
                    ))}
                  </select>
                </label>
                {field("Forma humana", "humanForm")}
                {field("Herança", "heritage")}
                {field("Poder Intrínseco", "intrinsicPower")}
                {field("Classe (quando aplicável)", "className")}
              </>
            )}
            <label className="text-sm">
              Material / composição (21 do livro, 9.4)
              <select
                className="system-select mt-1 w-full"
                aria-label="Material da entidade"
                value={form.material}
                onChange={(e) => set("material", e.target.value)}
              >
                <option value="">Composição original</option>
                {(["convencional", "mágico", "lendário"] as const).map((tier) => (
                  <optgroup key={tier} label={tier}>
                    {catalog.materials
                      .filter((m) => m.tier === tier)
                      .map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Portador inicial
              <select
                className="system-select mt-1 w-full"
                aria-label="Portador inicial"
                value={form.bearerSheetId}
                onChange={(e) => set("bearerSheetId", e.target.value)}
              >
                <option value="">Sem portador (com o mestre)</option>
                <option value={id}>Este personagem</option>
                {(combat.transferTargets ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            {field("Notas do mestre", "notes")}
          </div>
          <Button disabled={working || !form.name.trim()} onClick={() => void submit()}>
            <Plus size={16} /> Cadastrar entidade
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}

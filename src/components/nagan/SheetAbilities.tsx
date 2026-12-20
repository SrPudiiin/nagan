import { useState } from "react";
import { Sparkles, Square, Swords } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import type { Sheet } from "@/lib/nagan/rules";
import type { Progression } from "@/lib/nagan/progression-model";
import type { CombatState } from "@/lib/nagan/combat-model";
import {
  describeParams,
  powerAmbiguities,
  powerCategories,
  powerDeviations,
  powerEffectKinds,
  powerExamples,
  powerReference,
  referenceParams,
  type AbilityParams,
  type PowerCategory,
} from "@/lib/nagan/power-model";
import { RacialText } from "./SheetParts";
import { useSheetWorkspace } from "./SheetWorkspace";

export type SheetAbility = Progression["abilities"][number];
export type ActiveAbility = CombatState["activeAbilities"][number];

const classGrades = ["Não manifestada", "Manifestação", "Consolidação", "Maestria", "Plenitude"];
const kindNames: Record<SheetAbility["kind"], string> = {
  unique: "Habilidade Única",
  karma: "Técnica Comum de Karma",
  physical: "Técnica Física",
};
const roman = ["", "I", "II", "III", "IV", "V"];

function costText(params: AbilityParams) {
  const parts: string[] = [];
  if (params.activationPe) parts.push(`${params.activationPe} PE`);
  if (params.activationPk) parts.push(`${params.activationPk} PK`);
  return parts.length ? parts.join(" + ") : "sem custo de ativação";
}

function AbilityCard({
  ability,
  active,
  editable,
  busy,
  onUse,
  onEnd,
}: {
  ability: SheetAbility;
  active?: ActiveAbility | undefined;
  editable: boolean;
  busy: boolean;
  onUse?: ((ability: SheetAbility, useLevel: number) => void) | undefined;
  onEnd?: ((ability: SheetAbility) => void) | undefined;
}) {
  const [useLevel, setUseLevel] = useState(ability.level);
  const params = ability.params;
  const usable = !!params && !params.manualUse && editable && !!onUse;
  return (
    <article className="border border-border bg-secondary/20 p-4 shadow-[0_0_18px_rgba(56,189,248,0.08)]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base text-primary">{ability.name}</h3>
        <span className="font-mono text-xs text-muted-foreground">
          {kindNames[ability.kind]}
          {ability.kind !== "physical" && ` · Nível ${roman[ability.level] ?? ability.level}`} ·{" "}
          {ability.cost} PT
        </span>
      </div>
      {params ? (
        <p className="mt-2 font-mono text-xs leading-relaxed text-foreground">
          {describeParams(params)}
        </p>
      ) : (
        <p className="mt-2 inline-block border border-term-warn/50 px-2 py-0.5 font-mono text-[11px] text-term-warn">
          não parametrizada — uso manual
        </p>
      )}
      {params?.manualUse && (
        <p className="mt-2 font-mono text-[11px] text-term-warn">uso manual com o mestre</p>
      )}
      {params?.condition && (
        <p className="mt-2 text-sm text-muted-foreground">
          Condição: {params.condition}
          {params.cd ? ` · CD ${params.cd}` : ""}
          {params.resistanceAttribute ? ` · resistência ${params.resistanceAttribute}` : ""}
        </p>
      )}
      {params?.particularLaw && (
        <p className="mt-2 text-sm text-muted-foreground">
          <span className="text-primary">Lei Particular:</span> {params.particularLaw}
        </p>
      )}
      {params?.limitations && (
        <p className="mt-2 text-sm text-muted-foreground">Limitações: {params.limitations}</p>
      )}
      {active && (
        <p className="mt-2 font-mono text-xs text-term-ok">
          Ativa
          {active.remainingTurns ? ` · ${active.remainingTurns} turno(s) restantes` : ""}
          {active.barrier ? ` · barreira ${active.barrier}` : ""}
          {active.maintenancePe || active.maintenancePk
            ? ` · manutenção ${[active.maintenancePe && `${active.maintenancePe} PE`, active.maintenancePk && `${active.maintenancePk} PK`].filter(Boolean).join(" + ")}/turno`
            : ""}
        </p>
      )}
      {ability.description && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-primary">Descrição</summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
            {ability.description}
          </p>
        </details>
      )}
      {(usable || (active && editable && onEnd)) && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {usable && params && (
            <>
              {ability.kind === "karma" && ability.level > 1 && (
                <label className="flex items-center gap-2 text-sm">
                  Nível de uso
                  <select
                    aria-label={`Nível de uso de ${ability.name}`}
                    className="system-select"
                    value={useLevel}
                    onChange={(e) => setUseLevel(Number(e.target.value))}
                  >
                    {Array.from({ length: ability.level }, (_, i) => i + 1).map((lv) => (
                      <option key={lv} value={lv}>
                        {roman[lv]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  const level = ability.kind === "karma" ? useLevel : ability.level;
                  if (
                    window.confirm(
                      `Usar ${ability.name} (nível ${roman[level] ?? level})? Custos: ${costText(params)}${params.maintenancePe || params.maintenancePk ? ` · manutenção ${params.maintenancePe} PE + ${params.maintenancePk} PK/turno` : ""}.`,
                    )
                  )
                    onUse?.(ability, level);
                }}
              >
                <Swords size={14} /> Usar
              </Button>
            </>
          )}
          {active && editable && onEnd && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Encerrar ${ability.name}?`)) onEnd(ability);
              }}
            >
              <Square size={14} /> Encerrar
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

export function SheetAbilities({
  sheet,
  activeAbilities = [],
  editable = false,
  busy = false,
  onUse,
  onEnd,
}: {
  sheet: Sheet;
  activeAbilities?: ActiveAbility[];
  editable?: boolean;
  busy?: boolean;
  onUse?: (ability: SheetAbility, useLevel: number) => void;
  onEnd?: (ability: SheetAbility) => void;
}) {
  const abilities = sheet.progression?.abilities ?? [];
  const groups: Array<[string, SheetAbility[]]> = [
    ["HABILIDADES ÚNICAS", abilities.filter((a) => a.kind === "unique")],
    [
      "TÉCNICAS",
      abilities.filter((a) => a.kind === "karma" || a.kind === "physical"),
    ],
  ];
  return (
    <div className="grid gap-8">
      {groups.map(([title, list]) => (
        <section key={title}>
          <h2 className="mb-5 flex items-center gap-2 border-b border-border pb-3 text-lg text-primary">
            <Sparkles size={18} /> {title}
          </h2>
          {list.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {list.map((ability) => (
                <AbilityCard
                  key={ability.id}
                  ability={ability}
                  active={activeAbilities.find((a) => a.abilityId === ability.id)}
                  editable={editable}
                  busy={busy}
                  onUse={onUse}
                  onEnd={onEnd}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhuma registrada. Adquira e evolua na aba Progressão.
            </p>
          )}
        </section>
      ))}
      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">
            HABILIDADES RACIAIS E HERANÇA
          </h2>
          <RacialText sheet={sheet} />
        </section>
        <section>
          <h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">PODER BASE</h2>
          {Object.entries(sheet.power)
            .filter(([, value]) => value)
            .map(([key, value]) => (
              <p key={key} className="mb-3 whitespace-pre-wrap break-words text-sm">
                {value}
              </p>
            ))}
          <p className="mt-4 text-xs text-term-warn">
            Conceito narrativo · sem benefício mecânico
          </p>
          <h2 className="mb-5 mt-8 border-b border-border pb-3 text-lg text-primary">CLASSE</h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Classe pretendida</dt>
              <dd className="mt-1">
                {sheet.intendedClass || "Não definida"} ·{" "}
                {classGrades[sheet.progression?.classGrade ?? 0]}
              </dd>
            </div>
            {sheet.specialization && (
              <div>
                <dt className="text-muted-foreground">Especialização</dt>
                <dd className="mt-1">{sheet.specialization}</dd>
              </div>
            )}
            {sheet.classIdentity && (
              <div>
                <dt className="text-muted-foreground">Identidade de classe</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words">{sheet.classIdentity}</dd>
              </div>
            )}
          </dl>
          <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
            Comprar, evoluir e editar parâmetros fica na aba Progressão; aqui é a leitura rápida
            em jogo.
          </p>
        </section>
      </div>
    </div>
  );
}

// Ligada ao workspace da ficha: dispara as ações de combate 'ability' /
// 'end-ability' pelo mesmo `act` que combate/inventário usam.
export function SheetAbilitiesPanel({ sheet }: { sheet: Sheet }) {
  const { combat, busy, editable, act } = useSheetWorkspace();
  return (
    <SheetAbilities
      sheet={sheet}
      activeAbilities={combat.state.activeAbilities}
      editable={editable}
      busy={busy}
      onUse={(ability, useLevel) =>
        void act({ kind: "ability", abilityId: ability.id, useLevel })
      }
      onEnd={(ability) => void act({ kind: "end-ability", abilityId: ability.id })}
    />
  );
}

// ---- Criador guiado (usado no diálogo de Habilidade Única da Progressão) ----

function NumberField({
  label,
  value,
  onChange,
  min = 0,
  step,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  step?: number;
}) {
  return (
    <label className="text-sm">
      {label}
      <Input
        aria-label={label}
        type="number"
        min={min}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function GuidedPowerFields({
  level,
  params,
  onChange,
}: {
  level: number;
  params: AbilityParams;
  onChange: (params: AbilityParams) => void;
}) {
  const set = (patch: Partial<AbilityParams>) => onChange({ ...params, ...patch });
  const deviations = powerDeviations(level, params);
  const conditional = params.category === "Condicional";
  return (
    <div className="grid gap-4 border border-border bg-secondary/20 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Categoria
          <select
            aria-label="Categoria"
            className="system-select mt-2 w-full"
            value={params.category}
            onChange={(e) => {
              const category = e.target.value as PowerCategory;
              onChange({
                ...referenceParams(level, category),
                particularLaw: params.particularLaw,
                limitations: params.limitations,
              });
            }}
          >
            {powerCategories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Tipo
          <select
            aria-label="Tipo"
            className="system-select mt-2 w-full"
            value={params.type}
            onChange={(e) => {
              const type = e.target.value as AbilityParams["type"];
              set({
                type,
                ...(type === "sustentada" && !params.maintenancePk && !params.maintenancePe
                  ? {
                      maintenancePk:
                        referenceParams(level, params.category).maintenancePk ||
                        powerReference.maintenancePk[Math.min(5, Math.max(1, level))],
                    }
                  : {}),
              });
            }}
          >
            <option value="ativa">Ativa</option>
            <option value="passiva">Passiva</option>
            <option value="sustentada">Sustentada</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Referência do capítulo 7 pré-preenchida para o nível {roman[level] ?? level}; tudo é
        editável e os desvios aparecem abaixo para o mestre. Trocar categoria ou nível recarrega
        a referência.
        {params.categoryBenefit && (
          <>
            {" "}
            Bônus: {params.categoryBenefit} · Ônus: {params.categoryDrawback}.
          </>
        )}
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField label="Ativação PE" value={params.activationPe} onChange={(v) => set({ activationPe: v })} />
        <NumberField label="Ativação PK" value={params.activationPk} onChange={(v) => set({ activationPk: v })} />
        <NumberField label="Manutenção PE/turno" value={params.maintenancePe} onChange={(v) => set({ maintenancePe: v })} />
        <NumberField label="Manutenção PK/turno" value={params.maintenancePk} onChange={(v) => set({ maintenancePk: v })} />
        <NumberField label="Alcance (m)" value={params.rangeM} step={0.5} onChange={(v) => set({ rangeM: v })} />
        <NumberField label="Raio (m)" value={params.radiusM} step={0.5} onChange={(v) => set({ radiusM: v })} />
        <NumberField label="Duração (turnos)" value={params.durationTurns} onChange={(v) => set({ durationTurns: v })} />
        <NumberField label="Preparação (rodadas)" value={params.preparationRounds} onChange={(v) => set({ preparationRounds: v })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Duração (texto)
          <Input
            aria-label="Duração (texto)"
            value={params.durationText}
            onChange={(e) => set({ durationText: e.target.value })}
            placeholder="Ex.: 1 cena, até o descanso…"
          />
        </label>
        <label className="text-sm">
          Frequência
          <Input
            aria-label="Frequência"
            value={params.frequency}
            onChange={(e) => set({ frequency: e.target.value })}
            placeholder="Ex.: 1× por combate"
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="text-sm">
          Efeito
          <select
            aria-label="Efeito"
            className="system-select mt-2 w-full"
            value={params.effectKind}
            onChange={(e) => set({ effectKind: e.target.value as AbilityParams["effectKind"] })}
          >
            {powerEffectKinds.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
        </label>
        <NumberField label="Dados" value={params.diceCount} onChange={(v) => set({ diceCount: v })} />
        <label className="text-sm">
          Dado
          <select
            aria-label="Dado"
            className="system-select mt-2 w-full"
            value={params.diceSides}
            onChange={(e) =>
              set({ diceSides: Number(e.target.value) as AbilityParams["diceSides"] })
            }
          >
            {[4, 6, 8, 10, 12, 20].map((sides) => (
              <option key={sides} value={sides}>
                d{sides}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Atributo do efeito
          <select
            aria-label="Atributo do efeito"
            className="system-select mt-2 w-full"
            value={params.attribute}
            onChange={(e) => set({ attribute: e.target.value as AbilityParams["attribute"] })}
          >
            <option value="">Nenhum</option>
            {["FOR", "AGI", "VIG", "INT", "ESP", "COR"].map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
            <option value="INT_HALF">⌊INT/2⌋</option>
            <option value="INT_QUARTER">⌊INT/4⌋</option>
          </select>
        </label>
        <NumberField label="Valor fixo" value={params.flat} min={-999} onChange={(v) => set({ flat: v })} />
        <label className="text-sm">
          Característica (stat)
          <Input
            aria-label="Característica (stat)"
            value={params.stat}
            onChange={(e) => set({ stat: e.target.value })}
            placeholder="Ex.: damage, movement, accuracy…"
          />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          Condição aplicada
          <Input
            aria-label="Condição aplicada"
            value={params.condition}
            onChange={(e) => set({ condition: e.target.value })}
          />
        </label>
        <NumberField label="CD" value={params.cd} onChange={(v) => set({ cd: v })} />
        <label className="text-sm">
          Resistência
          <select
            aria-label="Resistência"
            className="system-select mt-2 w-full"
            value={params.resistanceAttribute}
            onChange={(e) =>
              set({ resistanceAttribute: e.target.value as AbilityParams["resistanceAttribute"] })
            }
          >
            <option value="">Nenhuma</option>
            {["FOR", "AGI", "VIG", "INT", "ESP", "COR"].map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="text-sm">
        Lei Particular{conditional && <span className="text-term-warn"> * obrigatória (Condicional)</span>}
        <Textarea
          aria-label="Lei Particular"
          aria-required={conditional}
          className={conditional && !params.particularLaw.trim() ? "border-term-warn" : undefined}
          value={params.particularLaw}
          onChange={(e) => set({ particularLaw: e.target.value })}
          placeholder="Condição e consequência que regem esta habilidade"
        />
      </label>
      <label className="text-sm">
        Limitações
        <Textarea
          aria-label="Limitações"
          value={params.limitations}
          onChange={(e) => set({ limitations: e.target.value })}
        />
      </label>
      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2">
          <Checkbox
            aria-label="Consome Reação"
            checked={params.reactionCost}
            onCheckedChange={(v) => set({ reactionCost: v === true })}
          />
          Consome Reação
        </label>
        <label className="flex items-center gap-2">
          <Checkbox
            aria-label="Uso manual"
            checked={params.manualUse}
            onCheckedChange={(v) => set({ manualUse: v === true })}
          />
          Uso manual (sem botão Usar)
        </label>
      </div>
      <div aria-live="polite" className="border-t border-border pt-3 text-sm">
        {deviations.length ? (
          <>
            <p className="text-term-warn">Desvios da referência do livro:</p>
            <ul className="mt-1 list-inside list-disc text-muted-foreground">
              {deviations.map((deviation) => (
                <li key={deviation}>{deviation}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-term-ok">Sem desvios da referência do livro.</p>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-primary">Exemplos do livro (7.5-J)</summary>
        <ul className="mt-2 grid gap-2 text-muted-foreground">
          {powerExamples.map((example) => (
            <li key={example.name}>
              <span className="text-foreground">{example.name}:</span> {example.summary}
            </li>
          ))}
        </ul>
      </details>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">Ambiguidades do livro sinalizadas</summary>
        <ul className="mt-2 list-inside list-disc">
          {powerAmbiguities.map((ambiguity) => (
            <li key={ambiguity}>{ambiguity}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

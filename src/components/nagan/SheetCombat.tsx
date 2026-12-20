import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { permanent, resourceTotals, type Sheet } from "@/lib/nagan/rules";
import type { CombatState, Item } from "@/lib/nagan/combat-model";
import type { ActionInput } from "./SheetWorkspace";

// Campos do contrato das Fases 2–3. Ficam declarados aqui para a UI compilar
// e funcionar mesmo enquanto o backend paralelo ainda não integrou os campos
// em actionSchema; quando integrarem, estes tipos continuam compatíveis.
export type DamageKind = "physical" | "energy" | "mental" | "poison" | "bleeding" | "ignore-armor";

export type CombatActionInput = ActionInput & {
  damageKind?: DamageKind;
  applyRD?: boolean;
  attackerNatural20?: boolean;
  parryResolution?: "manual" | "allow" | "deny";
  targetVigor?: number | null;
  adjacentTarget?: boolean;
};

type Act = (input: CombatActionInput) => Promise<boolean>;
// counterattack entra no estado pelo backend das Fases 2–3.
type CombatStateView = CombatState & { counterattack?: boolean };

const damageKindLabels: Record<DamageKind, string> = {
  physical: "Físico",
  energy: "Energético",
  mental: "Mental",
  poison: "Veneno interno",
  bleeding: "Sangramento",
  "ignore-armor": "Ignora armadura",
};

const functional = (item: Item) => item.profile.pv === 0 || item.pv > 0;

function Reasons({ reasons }: { reasons: string[] }) {
  if (!reasons.length) return null;
  return (
    <ul className="mt-2 space-y-1 text-xs text-term-warn">
      {reasons.map((reason) => (
        <li key={reason}>{reason}</li>
      ))}
    </ul>
  );
}

function Confirmation({
  children,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  children: React.ReactNode;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="mt-4 border border-primary/40 bg-primary/5 p-4"
      role="group"
      aria-label="Confirmação da ação"
    >
      <div className="text-sm leading-relaxed">{children}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="outline" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

const cardClass = "rounded-sm border border-primary/30 bg-secondary/40 p-5 backdrop-blur";
const headingClass = "mb-3 text-sm tracking-wide text-primary";
const noteClass = "mt-2 text-xs leading-relaxed text-muted-foreground";

// Controles de combate da aba Combate. Só são renderizados para quem pode
// editar a ficha (visitante e rascunho não veem botões).
export function SheetCombatControls({
  sheet,
  items,
  state,
  editable,
  busy,
  act,
}: {
  sheet: Sheet;
  items: Item[];
  state: CombatStateView;
  editable: boolean;
  busy: boolean;
  act: Act;
}) {
  const [confirming, setConfirming] = useState<"defense" | "parry" | "damage" | null>(null);
  const [shieldId, setShieldId] = useState("");
  const [parryItemId, setParryItemId] = useState("");
  const [parryTarget, setParryTarget] = useState("");
  const [parryDemolishing, setParryDemolishing] = useState(false);
  const [attackerNatural20, setAttackerNatural20] = useState(false);
  const [parryResolution, setParryResolution] = useState<"" | "allow" | "deny">("");
  const [damageAmount, setDamageAmount] = useState("");
  const [damageKind, setDamageKind] = useState<DamageKind>("physical");
  const [damageDemolishing, setDamageDemolishing] = useState(false);
  const [interceptable, setInterceptable] = useState(true);
  const [applyRD, setApplyRD] = useState(false);
  const [newCondition, setNewCondition] = useState("");

  if (!editable) return null;

  const totals = resourceTotals(sheet);
  const currentPE = sheet.resources?.pe ?? totals.pe;
  const equipped = items.filter((item) => item.slot && functional(item));
  const shields = equipped.filter((item) => item.profile.category === "Escudos");
  const parryItems = equipped.filter((item) => item.profile.properties.includes("Aparar"));
  const shield = shields.find((item) => item.id === shieldId) ?? shields[0];
  const parryItem = parryItems.find((item) => item.id === parryItemId) ?? parryItems[0];
  const defenseShield = items.find((item) => item.id === state.totalDefense);
  const pending = Boolean(state.pending);

  const send = async (input: CombatActionInput) => {
    if (await act(input)) setConfirming(null);
  };

  const defenseReasons = [
    ...(pending ? ["Confirme o ataque pendente antes de outra ação."] : []),
    ...(!state.inCombat ? ["Fora de combate: inicie o combate para usar Defesa Total."] : []),
    ...(shields.length === 0 ? ["Nenhum escudo equipado e funcional."] : []),
    ...(currentPE < 4 ? [`PE insuficiente: Defesa Total custa 4 PE e você tem ${currentPE}.`] : []),
    ...(state.totalDefense ? ["Defesa Total já está ativa."] : []),
  ];

  const parryTargetValue = parryTarget === "" ? null : Number(parryTarget);
  const parryReasons = [
    ...(pending ? ["Confirme o ataque pendente antes de outra ação."] : []),
    ...(state.totalDefense ? ["Defesa Total encerrou suas ações até o próximo turno."] : []),
    ...(parryItems.length === 0 ? ["Nenhum equipamento equipado com a propriedade Aparar."] : []),
    ...(!state.reaction ? ["Reação já utilizada neste turno."] : []),
    ...(currentPE < 3 ? [`PE insuficiente: Aparar custa 3 PE e você tem ${currentPE}.`] : []),
    ...(parryTargetValue === null || Number.isNaN(parryTargetValue)
      ? ["Informe o resultado do ataque adversário."]
      : []),
    ...(attackerNatural20 && !parryResolution
      ? ["Ataque com 20 natural: selecione a resolução do mestre antes de Aparar."]
      : []),
  ];

  const damageValue = damageAmount === "" ? null : Number(damageAmount);
  const interceptableKind = damageKind === "physical" || damageKind === "energy";
  const effectiveInterceptable = interceptable && interceptableKind;
  const rdForKind =
    damageKind === "physical"
      ? totals.rdPhysical
      : damageKind === "energy"
        ? totals.rdEnergy
        : null;
  const rdOrigins = (stat: string) =>
    (sheet.equipmentEffects ?? []).filter((effect) => effect.stat === stat);
  const damageReasons = [
    ...(pending ? ["Confirme o ataque pendente antes de outra ação."] : []),
    ...(damageValue === null || Number.isNaN(damageValue) || damageValue <= 0
      ? ["Informe um valor de dano maior que zero."]
      : []),
  ];

  const addCondition = () => {
    const condition = newCondition.trim();
    if (!condition || state.conditions.includes(condition)) return;
    setNewCondition("");
    void act({ kind: "conditions", conditions: [...state.conditions, condition] });
  };

  return (
    <section aria-label="Ações de combate" className="mt-8 border-t border-border pt-6">
      <h2 className="mb-4 text-lg text-primary">AÇÕES DE COMBATE</h2>

      <dl className="mb-5 grid grid-cols-2 gap-x-8 gap-y-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
        <div>
          <dt className="mb-1 text-xs text-muted-foreground">Estado</dt>
          <dd className="font-mono text-primary">
            {state.inCombat ? `Em combate · turno ${state.turn}` : "Fora de combate"}
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-xs text-muted-foreground">Reação</dt>
          <dd className="font-mono text-primary">{state.reaction ? "Disponível" : "Usada"}</dd>
        </div>
        <div>
          <dt className="mb-1 text-xs text-muted-foreground">Defesa Total</dt>
          <dd className="font-mono text-primary">
            {state.totalDefense
              ? `Ativa${defenseShield ? ` · ${defenseShield.profile.name}` : ""}`
              : "Inativa"}
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-xs text-muted-foreground">PE atual</dt>
          <dd className="font-mono text-primary">
            {currentPE}/{totals.pe}
          </dd>
        </div>
        {state.counterattack && (
          <div>
            <dt className="mb-1 text-xs text-muted-foreground">Contra-ataque</dt>
            <dd className="font-mono text-term-ok">Gratuito disponível</dd>
          </div>
        )}
      </dl>

      <div className="mb-6 flex flex-wrap gap-2">
        <Button
          variant={state.inCombat ? "outline" : "default"}
          disabled={busy || pending}
          onClick={() => void act({ kind: "combat", inCombat: !state.inCombat })}
        >
          {state.inCombat ? "Encerrar combate" : "Iniciar combate"}
        </Button>
        <Button
          variant="outline"
          disabled={busy || pending || !state.inCombat}
          onClick={() => void act({ kind: "turn" })}
        >
          Início do turno
        </Button>
      </div>
      <p className="-mt-3 mb-6 text-xs text-muted-foreground">
        Início do turno restaura a Reação e encerra a Defesa Total.
        {!state.inCombat && " Disponível durante o combate."}
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cardClass}>
          <h3 className={headingClass}>DEFESA TOTAL</h3>
          <label className="block text-sm">
            Escudo
            <select
              className="system-select mt-2 w-full"
              aria-label="Escudo para Defesa Total"
              value={shield?.id ?? ""}
              onChange={(event) => setShieldId(event.target.value)}
            >
              {shields.length === 0 && <option value="">Nenhum escudo equipado</option>}
              {shields.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.profile.name} · {item.slot}
                </option>
              ))}
            </select>
          </label>
          <p className={noteClass}>
            Custa 4 PE, não gasta a Reação e encerra suas ações até o próximo turno. Ataques
            interceptáveis são direcionados ao escudo.
          </p>
          <Reasons reasons={defenseReasons} />
          {confirming === "defense" && shield ? (
            <Confirmation
              confirmLabel="Confirmar Defesa Total"
              busy={busy}
              onCancel={() => setConfirming(null)}
              onConfirm={() => void send({ kind: "defense", itemId: shield.id })}
            >
              Ativar Defesa Total com <strong>{shield.profile.name}</strong> por 4 PE? Suas ações
              ficam encerradas até o próximo turno, sem gastar a Reação, e ataques interceptáveis
              vão para o escudo.
            </Confirmation>
          ) : (
            <Button
              className="mt-4"
              disabled={busy || defenseReasons.length > 0}
              onClick={() => setConfirming("defense")}
            >
              Ativar Defesa Total · 4 PE
            </Button>
          )}
        </div>

        <div className={cardClass}>
          <h3 className={headingClass}>APARAR</h3>
          <label className="block text-sm">
            Equipamento com Aparar
            <select
              className="system-select mt-2 w-full"
              aria-label="Equipamento para Aparar"
              value={parryItem?.id ?? ""}
              onChange={(event) => setParryItemId(event.target.value)}
            >
              {parryItems.length === 0 && <option value="">Nenhum equipamento com Aparar</option>}
              {parryItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.profile.name} · {item.slot}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-3 block text-sm">
            Resultado do ataque adversário
            <Input
              className="mt-2"
              type="number"
              min={0}
              aria-label="Resultado do ataque adversário"
              value={parryTarget}
              onChange={(event) => setParryTarget(event.target.value)}
            />
          </label>
          <div className="mt-3 space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox
                aria-label="Ataque adversário demolidor"
                checked={parryDemolishing}
                onCheckedChange={(value) => setParryDemolishing(value === true)}
              />
              Ataque demolidor (Demolidora)
            </label>
            <label className="flex items-center gap-2">
              <Checkbox
                aria-label="Ataque adversário foi 20 natural"
                checked={attackerNatural20}
                onCheckedChange={(value) => {
                  setAttackerNatural20(value === true);
                  if (value !== true) setParryResolution("");
                }}
              />
              Ataque foi 20 natural
            </label>
          </div>
          {attackerNatural20 && (
            <div className="mt-3 border border-term-warn/50 p-3">
              <p className="text-xs leading-relaxed text-term-warn">
                Regra em revisão: a interação de Aparar com 20 natural ainda não está fechada.
                Selecione a resolução do mestre — não há padrão automático.
              </p>
              <label className="mt-2 block text-sm">
                Resolução do mestre
                <select
                  className="system-select mt-2 w-full"
                  aria-label="Resolução do mestre para Aparar contra 20 natural"
                  value={parryResolution}
                  onChange={(event) =>
                    setParryResolution(event.target.value as "" | "allow" | "deny")
                  }
                >
                  <option value="">Selecionar resolução do mestre</option>
                  <option value="allow">Mestre permite Aparar</option>
                  <option value="deny">Mestre não permite</option>
                </select>
              </label>
            </div>
          )}
          <p className={noteClass}>
            Custa 1 Reação + 3 PE. O teste é 1d20 + AGI ({permanent(sheet, "AGI")}) e precisa ser
            estritamente maior que o resultado do ataque; empate falha. Sucesso concede um
            contra-ataque gratuito (próximo ataque sem custo de PE).
          </p>
          <Reasons reasons={parryReasons} />
          {confirming === "parry" && parryItem && parryTargetValue !== null ? (
            <Confirmation
              confirmLabel="Confirmar Aparar"
              busy={busy}
              onCancel={() => setConfirming(null)}
              onConfirm={() =>
                void send({
                  kind: "parry",
                  itemId: parryItem.id,
                  target: parryTargetValue,
                  demolishing: parryDemolishing,
                  attackerNatural20,
                  parryResolution: attackerNatural20
                    ? (parryResolution as "allow" | "deny")
                    : "manual",
                })
              }
            >
              Aparar com <strong>{parryItem.profile.name}</strong> gastando 1 Reação + 3 PE? Seu
              1d20 + AGI precisa ser estritamente maior que {parryTargetValue}; empate falha.
              {parryDemolishing && " O ataque é demolidor."}
              {attackerNatural20 &&
                (parryResolution === "allow"
                  ? " Resolução do mestre: permite Aparar."
                  : " Resolução do mestre: não permite — o Aparar falha, mas 1 Reação + 3 PE são cobrados.")}
            </Confirmation>
          ) : (
            <Button
              className="mt-4"
              disabled={busy || parryReasons.length > 0}
              onClick={() => setConfirming("parry")}
            >
              Aparar · 1 Reação + 3 PE
            </Button>
          )}
        </div>

        <div className={cardClass}>
          <h3 className={headingClass}>RECEBER DANO</h3>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              Valor
              <Input
                className="mt-2"
                type="number"
                min={1}
                aria-label="Valor do dano recebido"
                value={damageAmount}
                onChange={(event) => setDamageAmount(event.target.value)}
              />
            </label>
            <label className="block text-sm">
              Tipo
              <select
                className="system-select mt-2 w-full"
                aria-label="Tipo do dano recebido"
                value={damageKind}
                onChange={(event) => setDamageKind(event.target.value as DamageKind)}
              >
                {(Object.keys(damageKindLabels) as DamageKind[]).map((kind) => (
                  <option key={kind} value={kind}>
                    {damageKindLabels[kind]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox
                aria-label="Dano demolidor"
                checked={damageDemolishing}
                onCheckedChange={(value) => setDamageDemolishing(value === true)}
              />
              Demolidora
            </label>
            <label className="flex items-center gap-2">
              <Checkbox
                aria-label="Dano interceptável"
                checked={effectiveInterceptable}
                disabled={!interceptableKind}
                onCheckedChange={(value) => setInterceptable(value === true)}
              />
              Interceptável (só dano físico ou energético)
            </label>
            <label className="flex items-center gap-2">
              <Checkbox
                aria-label="Aplicar RD automaticamente"
                checked={applyRD}
                onCheckedChange={(value) => setApplyRD(value === true)}
              />
              Aplicar RD automaticamente
            </label>
          </div>
          <p className={noteClass}>
            RD físico atual: <span className="font-mono text-primary">{totals.rdPhysical}</span>
            {rdOrigins("rdPhysical").length
              ? ` (origem: ${rdOrigins("rdPhysical")
                  .map((e) => `${e.source} +${e.value}`)
                  .join(" · ")})`
              : " (sem origem registrada)"}
            {" · "}RD energético atual:{" "}
            <span className="font-mono text-primary">{totals.rdEnergy}</span>
            {rdOrigins("rdEnergy").length
              ? ` (origem: ${rdOrigins("rdEnergy")
                  .map((e) => `${e.source} +${e.value}`)
                  .join(" · ")})`
              : " (sem origem registrada)"}
          </p>
          <p className={noteClass}>
            A aplicação automática do RD é uma decisão pendente sua: desmarcado, o valor informado
            já é o dano final (comportamento atual); marcado, o sistema subtrai o RD do tipo antes
            de aplicar aos PV.
          </p>
          {(damageKind === "mental" || damageKind === "poison" || damageKind === "bleeding") && (
            <p className={noteClass}>
              Dano {damageKindLabels[damageKind].toLowerCase()} não desgasta a armadura nem é
              interceptado pela Defesa Total.
            </p>
          )}
          {damageKind === "ignore-armor" && (
            <p className={noteClass}>
              Dano que ignora armadura não é interceptado nem desgasta a armadura.
            </p>
          )}
          <Reasons reasons={damageReasons} />
          {confirming === "damage" && damageValue !== null ? (
            <Confirmation
              confirmLabel="Confirmar dano recebido"
              busy={busy}
              onCancel={() => setConfirming(null)}
              onConfirm={() =>
                void send({
                  kind: "receive-damage",
                  amount: damageValue,
                  damageKind,
                  applyRD,
                  demolishing: damageDemolishing,
                  interceptable: effectiveInterceptable,
                })
              }
            >
              Receber <strong>{damageValue}</strong> de dano{" "}
              {damageKindLabels[damageKind].toLowerCase()}
              {damageDemolishing ? " demolidor" : ""}
              {effectiveInterceptable ? ", interceptável" : ", não interceptável"}?{" "}
              {applyRD
                ? rdForKind !== null
                  ? `O sistema subtrai o RD (${rdForKind}) antes de aplicar aos PV.`
                  : "RD automático marcado, mas este tipo não tem RD aplicável."
                : "O valor já é o dano final: nenhum RD será subtraído."}
            </Confirmation>
          ) : (
            <Button
              className="mt-4"
              disabled={busy || damageReasons.length > 0}
              onClick={() => setConfirming("damage")}
            >
              Receber dano
            </Button>
          )}
        </div>

        <div className={cardClass}>
          <h3 className={headingClass}>CONDIÇÕES</h3>
          {state.conditions.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Condições ativas">
              {state.conditions.map((condition) => (
                <li
                  key={condition}
                  className="flex items-center gap-2 rounded-sm border border-primary/40 bg-primary/10 px-2 py-1 text-sm text-primary"
                >
                  {condition}
                  <button
                    type="button"
                    aria-label={`Remover condição ${condition}`}
                    disabled={busy || pending}
                    className="text-muted-foreground hover:text-foreground disabled:opacity-50"
                    onClick={() =>
                      void act({
                        kind: "conditions",
                        conditions: state.conditions.filter((entry) => entry !== condition),
                      })
                    }
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma condição ativa.</p>
          )}
          <div className="mt-4 flex gap-2">
            <Input
              aria-label="Nova condição"
              placeholder="Ex.: Lento, Enjoado…"
              value={newCondition}
              onChange={(event) => setNewCondition(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") addCondition();
              }}
            />
            <Button
              variant="outline"
              disabled={busy || pending || !newCondition.trim()}
              onClick={addCondition}
            >
              Adicionar condição
            </Button>
          </div>
          <p className={noteClass}>
            As condições são registradas na ficha e valem para os efeitos que as consultam (ex.:
            Enjoado impede consumo voluntário).
          </p>
        </div>
      </div>
    </section>
  );
}

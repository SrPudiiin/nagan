import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  attributeNames,
  attributes,
  isEgo,
  money,
  permanent,
  racialBonus,
  resourceTotals,
  type Sheet,
} from "@/lib/nagan/rules";
import { basicKit, equipment } from "@/lib/nagan/equipment";
import { formatCoins, formatTotalNr, totalNr } from "@/lib/nagan/money";
import { findModel } from "@/lib/nagan/item-catalog";
import { formatBreakdownLine, resourceBreakdown } from "@/lib/nagan/resource-breakdown";
import type { CombatState, Item } from "@/lib/nagan/combat-model";
import { AttributeSummary } from "./SheetParts";
import { SheetCombatControls } from "./SheetCombat";
import { SheetActionHistory, SheetDice } from "./SheetDice";
import { useSheetWorkspace } from "./SheetWorkspace";

import { sheetTabDefinitions, type SheetTabValue } from "./sheet-tabs";

export function SheetTabs({ sections }: { sections: Record<SheetTabValue, ReactNode> }) {
  return (
    <Tabs defaultValue="visao-geral" className="w-full">
      <TabsList
        aria-label="Áreas da ficha"
        className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-sm border border-primary/30 bg-secondary/40 p-1 backdrop-blur"
      >
        {sheetTabDefinitions.map(({ value, label, icon: Icon }) => (
          <TabsTrigger
            key={value}
            value={value}
            className="min-h-10 flex-1 basis-[calc(50%-0.25rem)] rounded-sm px-2 text-xs tracking-wide text-muted-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary data-[state=active]:shadow-[inset_0_0_0_1px_var(--primary)] sm:basis-auto sm:text-sm"
          >
            <Icon size={15} aria-hidden />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {sheetTabDefinitions.map(({ value }) => (
        <TabsContent key={value} value={value} className="mt-6">
          {sections[value]}
        </TabsContent>
      ))}
    </Tabs>
  );
}

const statLabels: Record<string, string> = {
  pv: "PV máximo",
  pe: "PE máximo",
  pk: "PK máximo",
  ca: "CA",
  movement: "Deslocamento",
  rdPhysical: "RD físico",
  rdEnergy: "RD energético",
  damage: "Dano",
  attack: "Acerto",
};

// Origem de cada bônus aplicado à ficha (equipamentos, fortalecimento etc.),
// para o jogador saber de onde vem cada modificador sem abrir o inventário.
export function BonusOrigins({ sheet }: { sheet: Sheet }) {
  const effects = sheet.equipmentEffects ?? [];
  return (
    <section className="mt-2 border-t border-border pt-5">
      <h2 className="mb-3 text-sm text-primary">MODIFICADORES APLICADOS</h2>
      {effects.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhum modificador de equipamento ou efeito temporário aplicado.
        </p>
      ) : (
        <ul className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {effects.map((effect, index) => (
            <li
              key={`${effect.source}-${effect.stat}-${index}`}
              className="flex items-baseline justify-between gap-3 border-b border-border/60 pb-2"
            >
              <span className="min-w-0 break-words">
                {effect.source}
                <span className="text-muted-foreground">
                  {" "}
                  · {statLabels[effect.stat] ?? effect.stat}
                </span>
              </span>
              <span className="shrink-0 font-mono text-primary">
                {effect.value >= 0 ? "+" : ""}
                {effect.value}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Bônus equivalentes do mesmo grupo não se acumulam: vale o maior aplicável.
      </p>
    </section>
  );
}

export function SheetAttributes({ sheet }: { sheet: Sheet }) {
  if (isEgo(sheet)) {
    const totals = resourceTotals(sheet);
    return (
      <section>
        <h2 className="mb-5 text-xl text-primary">ATRIBUTOS</h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Armas de Ego não usam atributos convencionais: utilizam os recursos e atributos do
          portador. A integridade abaixo vem do perfil da forma de arma e do estágio atual.
        </p>
        <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
          {[
            ["Forma de arma", sheet.ego.profile || "Sem perfil"],
            ["Estágio", sheet.progression?.egoStage || "I — Enfraquecido"],
            ["PV estruturais", totals.pv],
            ["DUR", totals.dur ?? "—"],
            ["RDE", totals.rde ?? "—"],
            ["Portador", sheet.ego.bearer || "Sem vínculo registrado"],
            ["Poder Intrínseco", sheet.ego.intrinsicPower || "Não registrado"],
          ].map(([name, value]) => (
            <div key={name}>
              <dt className="mb-2 text-xs text-muted-foreground">{name}</dt>
              <dd className="break-words font-mono text-sm text-primary">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }
  return (
    <section>
      <h2 className="mb-5 text-xl text-primary">ATRIBUTOS</h2>
      <AttributeSummary sheet={sheet} />
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 pr-4 font-normal">Atributo</th>
              <th className="py-2 pr-4 font-normal">Pontos</th>
              <th className="py-2 pr-4 font-normal">Bônus racial</th>
              <th className="py-2 pr-4 font-normal">Progressão (PA)</th>
              <th className="py-2 font-normal">Valor final</th>
            </tr>
          </thead>
          <tbody>
            {attributes.map((attribute) => (
              <tr key={attribute} className="border-b border-border/60">
                <td className="py-3 pr-4">
                  <span className="text-primary">{attribute}</span>{" "}
                  <span className="text-muted-foreground">{attributeNames[attribute]}</span>
                </td>
                <td className="py-3 pr-4 font-mono">{sheet.points[attribute]}</td>
                <td className="py-3 pr-4 font-mono">+{racialBonus(sheet, attribute)}</td>
                <td className="py-3 pr-4 font-mono">
                  +{sheet.progression?.attributes[attribute] ?? 0}
                </td>
                <td className="py-3 font-mono text-lg text-primary">
                  {permanent(sheet, attribute)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Limite de 20 nos atributos convencionais. Bônus de equipamentos não alteram o atributo:
        afetam os valores derivados (CA, recursos, deslocamento), listados na Visão geral. A
        evolução com PA fica na aba Progressão.
      </p>
    </section>
  );
}

type PendingAttack = NonNullable<CombatState["pending"]>;

// Um ataque rolado fica pendente até a confirmação: só então PE, munição,
// DUR e propriedades são cobrados (backend já implementado). Sem esta
// confirmação o personagem ficaria bloqueado para outras ações.
export function PendingAttackPanel({
  pending,
  weaponName,
  editable,
  busy,
  onConfirm,
}: {
  pending: PendingAttack;
  weaponName: string;
  editable: boolean;
  busy: boolean;
  onConfirm: (hit: boolean) => void;
}) {
  const total = pending.roll + pending.bonus;
  return (
    <section role="alert" className="mb-6 border border-term-warn/50 bg-secondary/40 p-5">
      <h3 className="text-sm text-term-warn">ATAQUE PENDENTE DE CONFIRMAÇÃO</h3>
      <p className="mt-2 text-sm">
        {weaponName}:{" "}
        <span className="font-mono text-primary">
          1d20: {pending.roll} + {pending.attribute}: {pending.bonus} = {total}
        </span>
        {pending.critical && <span className="text-term-warn"> · margem de crítico</span>}
        {pending.activation && (
          <span className="text-muted-foreground"> · {pending.activation}</span>
        )}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        {pending.hit === null
          ? "Sem CA do alvo informada: confirme com o mestre se o ataque acertou. Os custos (PE, munição e desgaste) só são aplicados após a confirmação."
          : `Pela CA do alvo, o ataque ${pending.hit ? "acertou" : "errou"}. Confirme para aplicar custos e dano.`}
      </p>
      {editable && (
        <div className="mt-4 flex flex-wrap gap-2">
          {pending.hit === null ? (
            <>
              <Button disabled={busy} onClick={() => onConfirm(true)}>
                Confirmar acerto
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => onConfirm(false)}>
                Confirmar erro
              </Button>
            </>
          ) : (
            <Button disabled={busy} onClick={() => onConfirm(pending.hit!)}>
              Confirmar resultado
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function CombatSummary({
  sheet,
  items,
  state,
}: {
  sheet: Sheet;
  items: Item[];
  state: CombatState;
}) {
  const totals = resourceTotals(sheet);
  const breakdowns = resourceBreakdown(sheet, [
    ...state.bonuses,
    ...(state.strengthening?.bonuses ?? []),
  ]);
  const armor = items.find((item) => item.slot === "Armadura");
  const shields = items.filter(
    (item) =>
      (item.slot === "Mão direita" || item.slot === "Mão esquerda") &&
      item.profile.category === "Escudos",
  );
  const rows: Array<[string, ReactNode]> = [
    ["Classe de Armadura (CA)", totals.ca],
    ["CA — decomposição", formatBreakdownLine(breakdowns.ca)],
    ["RD físico", totals.rdPhysical],
    ["RD energético", totals.rdEnergy],
    ["Deslocamento", totals.movement === null ? "—" : `${totals.movement} m`],
    ["Deslocamento — decomposição", formatBreakdownLine(breakdowns.movement)],
    ["Iniciativa", totals.initiative === null ? "—" : `1d20 + ${totals.initiative}`],
    ["Armadura equipada", armor?.profile.name ?? "Nenhuma"],
    [
      "Escudo equipado",
      shields.length ? shields.map((shield) => shield.profile.name).join(" · ") : "Nenhum",
    ],
    ["Reação", state.reaction ? "Disponível" : "Usada"],
    ["Estado", state.inCombat ? `Em combate · turno ${state.turn}` : "Fora de combate"],
  ];
  if (state.totalDefense) {
    const defenseShield = items.find((item) => item.id === state.totalDefense);
    rows.push(["Defesa Total", defenseShield ? `Ativa · ${defenseShield.profile.name}` : "Ativa"]);
  }
  // counterattack entra no estado pelo backend das Fases 2–3.
  if ((state as CombatState & { counterattack?: boolean }).counterattack) {
    rows.push(["Contra-ataque", "Gratuito disponível"]);
  }
  if (state.fortified) rows.push(["Fortificação", "+2 CA contra disparos interceptáveis"]);
  if (state.followUp) rows.push(["Ataque extra", `${state.followUp.kind} · 1 PE pelo inventário`]);
  const thrownItems = items.filter((item) => item.thrown);
  if (thrownItems.length)
    rows.push(["Armas arremessadas", thrownItems.map((item) => item.profile.name).join(" · ")]);
  if (state.conditions.length) rows.push(["Condições", state.conditions.join(" · ")]);
  if (state.strengthening) rows.push(["Fortalecimento", state.strengthening.name]);
  return (
    <section>
      <h2 className="mb-5 text-xl text-primary">DEFESA E ESTADO</h2>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-3">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt className="mb-2 text-xs text-muted-foreground">{name}</dt>
            <dd className="break-words font-mono text-sm text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
        Ataques são rolados pelo botão ROLA ATAQUE da arma equipada (abas Equipamentos e Inventário)
        e confirmados aqui, nesta aba. Abaixo ficam os controles de combate: iniciar ou encerrar o
        combate, início do turno, Defesa Total, Aparar, dano recebido e condições.
      </p>
    </section>
  );
}

export function SheetCombatPanel() {
  const { sheet, combat, editable, busy, act } = useSheetWorkspace();
  const pending = combat.state.pending;
  const weapon = pending ? combat.items.find((item) => item.id === pending.itemId) : undefined;
  return (
    <div>
      {pending && (
        <PendingAttackPanel
          pending={pending}
          weaponName={weapon?.profile.name ?? "Arma equipada"}
          editable={editable}
          busy={busy}
          onConfirm={(hit) => void act({ kind: "confirm-attack", hit })}
        />
      )}
      <CombatSummary sheet={sheet} items={combat.items} state={combat.state} />
      {editable && (
        <SheetCombatControls
          sheet={sheet}
          items={combat.items}
          state={combat.state}
          editable={editable}
          busy={busy}
          act={act}
        />
      )}
      <SheetDice />
      <SheetActionHistory />
    </div>
  );
}

// Pertences registrados na criação: depois da integração eles viram
// instâncias reais do inventário, então a lista legada só aparece antes disso.
export function LegacyBelongings({ sheet }: { sheet: Sheet }) {
  const { combat } = useSheetWorkspace();
  return (
    <section className="mt-8 border-t border-border pt-6">
      <h2 className="mb-4 text-sm text-primary">REGISTRO DA CRIAÇÃO</h2>
      {combat.state.initialized ? (
        <p className="text-sm text-muted-foreground">
          Os itens escolhidos na criação já foram integrados como instâncias do inventário acima.
        </p>
      ) : (
        <ul className="space-y-2 text-sm">
          {basicKit.map((item) => (
            <li key={item} className="text-muted-foreground">
              {item}
            </li>
          ))}
          {sheet.inventory.map((row) => (
            <li key={row.id}>
              {row.quantity} × {findModel(row.id)?.name ?? equipment.find((entry) => entry.id === row.id)?.name ?? row.id}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 font-mono text-term-warn">
        {combat.wallet
          ? `Carteira: ${formatCoins(combat.wallet.coins)} = ${formatTotalNr(totalNr(combat.wallet.coins))}`
          : `Dinheiro inicial da criação: ${formatTotalNr(money(sheet).cashNr)} (carteira após a migração 0011)`}
      </p>
    </section>
  );
}

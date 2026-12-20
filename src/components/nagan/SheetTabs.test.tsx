import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { emptySheet, type Sheet } from "@/lib/nagan/rules";
import { combatStateSchema, type Item } from "@/lib/nagan/combat-model";
import { DerivedSummary } from "./SheetParts";
import { BonusOrigins, CombatSummary, PendingAttackPanel, SheetTabs } from "./SheetTabs";
import { sheetTabDefinitions, type SheetTabValue } from "./sheet-tabs";

function sections(): Record<SheetTabValue, string> {
  return Object.fromEntries(
    sheetTabDefinitions.map(({ value, label }) => [value, `Conteúdo de ${label}`]),
  ) as Record<SheetTabValue, string>;
}

function sheetWithArmorBonus(): Sheet {
  const sheet = emptySheet("Jogador");
  sheet.points.AGI = 2;
  sheet.equipmentEffects = [
    { source: "Armadura de Couro", stat: "ca", value: 2, group: "armor" },
    { source: "Escudo Redondo", stat: "ca", value: 1, group: "shield" },
  ];
  return sheet;
}

describe("SheetTabs", () => {
  it("mostra as oito áreas da ficha e começa na visão geral", () => {
    render(<SheetTabs sections={sections()} />);
    for (const { label } of sheetTabDefinitions) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }
    expect(screen.getAllByRole("tab")).toHaveLength(8);
    expect(screen.getByText("Conteúdo de Visão geral")).toBeInTheDocument();
  });

  it("troca de aba ao selecionar outra área", () => {
    render(<SheetTabs sections={sections()} />);
    const tab = screen.getByRole("tab", { name: "Inventário" });
    fireEvent.mouseDown(tab);
    fireEvent.click(tab);
    expect(screen.getByText("Conteúdo de Inventário")).toBeInTheDocument();
    expect(screen.queryByText("Conteúdo de Visão geral")).not.toBeInTheDocument();
  });
});

describe("bônus compartilhados entre abas", () => {
  it("reflete o bônus de CA da armadura na visão geral e no combate", () => {
    const sheet = sheetWithArmorBonus();
    const state = combatStateSchema.parse({});
    const { rerender } = render(
      <>
        <DerivedSummary sheet={sheet} />
        <CombatSummary sheet={sheet} items={[]} state={state} />
        <BonusOrigins sheet={sheet} />
      </>,
    );
    // CA = 10 + AGI 2 + armadura 2 + escudo 1, igual nas duas abas.
    expect(screen.getAllByText("15")).toHaveLength(2);
    // Origem aparece em MODIFICADORES APLICADOS e na decomposição da CA.
    expect(screen.getAllByText(/Armadura de Couro/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Equipamento \+3 \(Armadura de Couro \+2, Escudo Redondo \+1\)/)).toBeInTheDocument();

    // Desequipar (sem efeitos) remove o bônus de todas as abas ao mesmo tempo.
    const unequipped = { ...sheet, equipmentEffects: [] };
    rerender(
      <>
        <DerivedSummary sheet={unequipped} />
        <CombatSummary sheet={unequipped} items={[]} state={state} />
        <BonusOrigins sheet={unequipped} />
      </>,
    );
    expect(screen.getAllByText("12")).toHaveLength(2);
    expect(screen.queryByText(/Armadura de Couro/)).not.toBeInTheDocument();
  });

  it("identifica armadura e escudo equipados na aba de combate", () => {
    const sheet = sheetWithArmorBonus();
    const items = [
      {
        slot: "Armadura",
        profile: { name: "Armadura de Couro", category: "Armaduras" },
      },
      {
        slot: "Mão esquerda",
        profile: { name: "Escudo Redondo", category: "Escudos" },
      },
    ] as Item[];
    render(
      <CombatSummary
        sheet={sheet}
        items={items}
        state={combatStateSchema.parse({ reaction: false })}
      />,
    );
    expect(screen.getByText("Armadura de Couro")).toBeInTheDocument();
    expect(screen.getByText("Escudo Redondo")).toBeInTheDocument();
    expect(screen.getByText("Usada")).toBeInTheDocument();
  });
});

describe("PendingAttackPanel", () => {
  const pending = {
    itemId: "00000000-0000-4000-8000-000000000001",
    roll: 14,
    dice: [14],
    bonus: 4,
    attribute: "FOR",
    hit: null,
    critical: false,
    activation: "",
    ammunitionId: "",
    ammunitionName: "",
    targetVigor: null,
    adjacentTarget: false,
    cost: 2,
    thrown: false,
    versatile: false,
    damageFormula: "",
    followUp: "",
    targetStrength: null,
    targetAgility: null,
    defenderAttribute: "FOR" as const,
    extraPeCost: 0,
  };

  it("pede confirmação manual de acerto ou erro sem CA do alvo", () => {
    const onConfirm = vi.fn();
    render(
      <PendingAttackPanel
        pending={pending}
        weaponName="Espada Longa"
        editable
        busy={false}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByText(/Espada Longa/)).toBeInTheDocument();
    expect(screen.getByText(/= 18/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar acerto" }));
    expect(onConfirm).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar erro" }));
    expect(onConfirm).toHaveBeenCalledWith(false);
  });

  it("com CA do alvo, confirma o resultado já calculado", () => {
    const onConfirm = vi.fn();
    render(
      <PendingAttackPanel
        pending={{ ...pending, hit: false }}
        weaponName="Espada Longa"
        editable
        busy={false}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.queryByRole("button", { name: "Confirmar acerto" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar resultado" }));
    expect(onConfirm).toHaveBeenCalledWith(false);
  });

  it("não oferece confirmação para quem não pode editar a ficha", () => {
    render(
      <PendingAttackPanel
        pending={pending}
        weaponName="Espada Longa"
        editable={false}
        busy={false}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

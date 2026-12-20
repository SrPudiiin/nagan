// Frente D (Fase 6) — interface: decomposição de PV/PE/PK/CA/deslocamento
// visível na visão geral e no resumo de combate.
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { emptySheet, type Sheet } from "@/lib/nagan/rules";
import { combatStateSchema } from "@/lib/nagan/combat-model";
import { SheetResources } from "./SheetResources";
import { CombatSummary } from "./SheetTabs";

const workspace = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("./SheetWorkspace", () => ({
  useSheetWorkspace: () => workspace.value,
}));

function sheetWithBonuses(): Sheet {
  const sheet = emptySheet("Jogador");
  sheet.race = "1"; // Elfos: AGI +1
  sheet.points = { FOR: 4, AGI: 4, VIG: 2, INT: 3, ESP: 3, COR: 0 };
  sheet.resources = { pv: 30, pe: 10, pk: 15 };
  sheet.equipmentEffects = [
    { source: "Amuleto da Vitalidade", stat: "pv", value: 10, group: "accessory:pv" },
    { source: "Bênção do mestre", stat: "pv", value: 5, group: "manual" },
    { source: "Cota de Malha (M)", stat: "ca", value: 2, group: "armor" },
    { source: "Botas de Escalada", stat: "movement", value: 1, group: "accessory:movement" },
  ];
  return sheet;
}

describe("Frente D — decomposição de recursos na interface", () => {
  it("visão geral mostra base + equipamento + temporário/manual = máximo, atual separado", () => {
    const sheet = sheetWithBonuses();
    const state = combatStateSchema.parse({
      bonuses: [{ source: "Bênção do mestre", stat: "pv", value: 5, group: "manual" }],
    });
    workspace.value = {
      sheet,
      combat: { items: [], state },
      editable: false,
      busy: false,
      act: vi.fn(async () => true),
    };
    render(<SheetResources />);
    // PV: base 40 + amuleto 10 + bênção manual 5 = 55, atual 30 (sem curar).
    expect(screen.getByTestId("resource-pv")).toHaveTextContent("30 / 55");
    expect(
      screen.getByText(/Base 40 .*Equipamento \+10 \(Amuleto da Vitalidade \+10\)/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Temporário\/manual \+5 \(Bênção do mestre \+5\) = Máximo 55 · Atual 30/),
    ).toBeInTheDocument();
    // CA e deslocamento decompostos na mesma área.
    expect(screen.getByText("Classe de Armadura (CA)")).toBeInTheDocument();
    expect(screen.getByText(/Base 15 .*Cota de Malha \(M\) \+2.*= Final 17/)).toBeInTheDocument();
    expect(
      screen.getByText(/Base 7,5 m .*Botas de Escalada \+1.*= Final 8,5 m/),
    ).toBeInTheDocument();
  });

  it("resumo de combate repete a decomposição de CA e deslocamento", () => {
    const sheet = sheetWithBonuses();
    render(<CombatSummary sheet={sheet} items={[]} state={combatStateSchema.parse({})} />);
    expect(screen.getByText("CA — decomposição")).toBeInTheDocument();
    expect(screen.getByText(/Cota de Malha \(M\) \+2/)).toBeInTheDocument();
    expect(screen.getByText("Deslocamento — decomposição")).toBeInTheDocument();
    expect(screen.getByText(/Botas de Escalada \+1/)).toBeInTheDocument();
  });
});

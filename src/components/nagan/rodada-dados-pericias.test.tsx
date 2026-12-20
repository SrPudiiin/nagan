import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptySheet } from "@/lib/nagan/rules";
import { SheetSkills } from "./SheetSkills";
import { SheetDice } from "./SheetDice";

const workspace = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("./SheetWorkspace", () => ({
  useSheetWorkspace: () => workspace.value,
}));

const act = vi.fn(async () => true);

function setWorkspace(editable = true) {
  const sheet = emptySheet("Jogador");
  sheet.points.FOR = 4;
  sheet.skills = ["Atletismo"];
  workspace.value = {
    id: "ficha",
    sheet,
    combat: { version: 1, items: [], history: [], state: {} },
    busy: false,
    editable,
    act,
  };
}

beforeEach(() => {
  act.mockClear();
});

describe("teste de perícia clicando nela", () => {
  it("nome da perícia com símbolo de dado rola o teste", () => {
    setWorkspace();
    render(<SheetSkills />);
    fireEvent.click(screen.getByRole("button", { name: "Rolar teste de Atletismo" }));
    expect(act).toHaveBeenCalledWith({ kind: "roll", label: "Atletismo" });
  });

  it("botão de dado da perícia também rola, e visitante não rola", () => {
    setWorkspace();
    render(<SheetSkills />);
    fireEvent.click(screen.getByRole("button", { name: "Rolar Atletismo" }));
    expect(act).toHaveBeenCalledWith({ kind: "roll", label: "Atletismo" });
    act.mockClear();
    cleanup();
    setWorkspace(false);
    render(<SheetSkills />);
    for (const button of screen.getAllByRole("button", { name: /Atletismo/ })) {
      expect(button).toBeDisabled();
    }
  });
});

describe("ferramenta de teste de dados", () => {
  it("botão rápido de dado rola na hora", () => {
    setWorkspace();
    render(<SheetDice />);
    fireEvent.click(screen.getByRole("button", { name: "Rolar 1d20" }));
    expect(act).toHaveBeenCalledWith({
      kind: "roll",
      formula: "1d20",
      label: "Teste d20",
      target: null,
    });
  });

  it("fórmula personalizada com CD rola pelo botão Rolar", () => {
    setWorkspace();
    render(<SheetDice />);
    fireEvent.change(screen.getByLabelText("Fórmula de dados"), {
      target: { value: "2d6 + 5" },
    });
    fireEvent.change(screen.getByLabelText("CD do teste"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /Rolar$/ }));
    expect(act).toHaveBeenCalledWith({
      kind: "roll",
      formula: "2d6 + 5",
      label: "Teste",
      target: 12,
    });
  });
});

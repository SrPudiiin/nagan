import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { emptySheet, type Sheet } from "@/lib/nagan/rules";
import { emptyProgression } from "@/lib/nagan/progression-model";
import { referenceParams, type AbilityParams } from "@/lib/nagan/power-model";
import { GuidedPowerFields, SheetAbilities, type SheetAbility } from "./SheetAbilities";

function GuidedHarness({ level = 3 }: { level?: number }) {
  const [params, setParams] = useState<AbilityParams>(() =>
    referenceParams(level, "Ofensiva"),
  );
  return <GuidedPowerFields level={level} params={params} onChange={setParams} />;
}

function sheetWith(abilities: SheetAbility[]): Sheet {
  const sheet = emptySheet("Jogador");
  sheet.power = { ...sheet.power, name: "Chama Interior", concept: "Fogo que responde à vontade" };
  sheet.intendedClass = "Guardião";
  sheet.progression = { ...emptyProgression(), abilities };
  return sheet;
}

const unique: SheetAbility = {
  id: "Lâmina de Karma",
  kind: "unique",
  name: "Lâmina de Karma",
  level: 3,
  description: "Materializa uma lâmina de energia.",
  cost: 9,
  params: referenceParams(3, "Ofensiva"),
};
const legacy: SheetAbility = {
  id: "Eco Antigo",
  kind: "unique",
  name: "Eco Antigo",
  level: 2,
  description: "Texto livre aprovado antes da parametrização.",
  cost: 5,
};
const karma: SheetAbility = {
  id: "karma-1",
  kind: "karma",
  name: "Manto de Karma",
  level: 3,
  description: "Barreira sustentada oficial.",
  cost: 6,
  params: referenceParams(3, "Defensiva"),
};

describe("criador guiado", () => {
  it("pré-preenche a referência do nível/categoria e recarrega ao trocar categoria", () => {
    render(<GuidedHarness level={3} />);
    // Ofensiva III: 4 PE base +2 do grau II; 4d8 base +2 dados.
    expect(screen.getByLabelText("Ativação PE")).toHaveValue(6);
    expect(screen.getByLabelText("Dados")).toHaveValue(6);
    expect(screen.getByText(/Sem desvios da referência/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "Curativa" } });
    // Curativa III: 6 PK base +2 do grau II.
    expect(screen.getByLabelText("Ativação PK")).toHaveValue(8);
    expect(screen.getByLabelText("Efeito")).toHaveValue("cura");
  });

  it("mostra desvios ao vivo ao editar um parâmetro", () => {
    render(<GuidedHarness level={3} />);
    fireEvent.change(screen.getByLabelText("Ativação PE"), { target: { value: "1" } });
    expect(screen.getByText(/Desvios da referência do livro/)).toBeInTheDocument();
    expect(screen.getByText(/PE de ativação: 1 \(referência 6\)/)).toBeInTheDocument();
  });

  it("Condicional exige Lei Particular visualmente e sinaliza a ausência", () => {
    render(<GuidedHarness level={2} />);
    fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "Condicional" } });
    expect(screen.getByText(/obrigatória \(Condicional\)/)).toBeInTheDocument();
    expect(screen.getByLabelText("Lei Particular")).toHaveAttribute("aria-required", "true");
    expect(screen.getByText(/Condicional sem Lei Particular/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Lei Particular"), {
      target: { value: "Só funciona sob a lua cheia." },
    });
    expect(screen.queryByText(/Condicional sem Lei Particular/)).not.toBeInTheDocument();
  });

  it("expõe exemplos 7.5-J e ambiguidades consultáveis", () => {
    render(<GuidedHarness level={5} />);
    expect(screen.getByText(/Exemplos do livro \(7\.5-J\)/)).toBeInTheDocument();
    expect(screen.getByText(/Pico — Imugi/)).toBeInTheDocument();
    expect(screen.getByText(/Ambiguidades do livro sinalizadas/)).toBeInTheDocument();
  });
});

describe("aba Habilidades", () => {
  it("lista adquiridas com parâmetros, selo manual, Poder Base e classe", () => {
    render(<SheetAbilities sheet={sheetWith([unique, legacy, karma])} />);
    expect(screen.getByText("HABILIDADES ÚNICAS")).toBeInTheDocument();
    expect(screen.getByText("Lâmina de Karma")).toBeInTheDocument();
    expect(screen.getByText(/Ofensiva • ativa/)).toBeInTheDocument();
    expect(screen.getByText("Eco Antigo")).toBeInTheDocument();
    expect(screen.getByText("não parametrizada — uso manual")).toBeInTheDocument();
    expect(screen.getByText("Manto de Karma")).toBeInTheDocument();
    expect(screen.getByText("PODER BASE")).toBeInTheDocument();
    expect(screen.getByText(/Chama Interior/)).toBeInTheDocument();
    expect(screen.getByText(/Guardião/)).toBeInTheDocument();
    // Sem editable/onUse, nenhum botão Usar.
    expect(screen.queryByRole("button", { name: /Usar/ })).not.toBeInTheDocument();
  });

  it("botão Usar confirma mostrando custos e dispara com o nível de uso", () => {
    const onUse = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <SheetAbilities sheet={sheetWith([unique, legacy, karma])} editable onUse={onUse} />,
    );
    const buttons = screen.getAllByRole("button", { name: /Usar/ });
    // Só parametrizadas não-manuais: Única + Karma (legada fica sem botão).
    expect(buttons).toHaveLength(2);

    fireEvent.click(buttons[0]!);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Lâmina de Karma"));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("6 PE"));
    expect(onUse).toHaveBeenCalledWith(unique, 3);

    fireEvent.change(screen.getByLabelText("Nível de uso de Manto de Karma"), {
      target: { value: "2" },
    });
    fireEvent.click(buttons[1]!);
    expect(onUse).toHaveBeenCalledWith(karma, 2);
    confirm.mockRestore();
  });

  it("não dispara se a confirmação for cancelada", () => {
    const onUse = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<SheetAbilities sheet={sheetWith([unique])} editable onUse={onUse} />);
    fireEvent.click(screen.getByRole("button", { name: /Usar/ }));
    expect(onUse).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("sustentada ativa mostra estado e Encerrar dispara end-ability via callback", () => {
    const onEnd = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <SheetAbilities
        sheet={sheetWith([karma])}
        editable
        onUse={vi.fn()}
        onEnd={onEnd}
        activeAbilities={[
          {
            abilityId: karma.id,
            name: karma.name,
            remainingTurns: 2,
            barrier: 35,
            maintenancePe: 0,
            maintenancePk: 3,
            bonuses: [],
          },
        ]}
      />,
    );
    expect(screen.getByText(/Ativa · 2 turno\(s\) restantes · barreira 35/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Encerrar/ }));
    expect(onEnd).toHaveBeenCalledWith(karma);
    confirm.mockRestore();
  });
});

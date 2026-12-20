import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptySheet, type Sheet } from "@/lib/nagan/rules";
import { combatStateSchema, type CombatState, type Item } from "@/lib/nagan/combat-model";
import { SheetCombatControls } from "./SheetCombat";
import { SheetInventory, requirementWarnings } from "./SheetInventory";

const workspace = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("./SheetWorkspace", () => ({
  useSheetWorkspace: () => workspace.value,
}));

const act = vi.fn(async () => true);

function makeItem(profile: Partial<Item["profile"]>, rest: Partial<Item> = {}): Item {
  return {
    id: crypto.randomUUID(),
    model_id: "modelo",
    quality: "Ferro",
    material: "",
    quantity: 1,
    pv: 20,
    dur: 20,
    slot: "",
    bound: false,
    thrown: false,
    occupied: false,
    loaded: 0,
    notes: "",
    ...rest,
    profile: {
      name: "Item",
      category: "Armas corpo a corpo",
      section: "9.5",
      description: "",
      damage: "d6",
      damageType: "P",
      critical: 20,
      multiplier: 2,
      range: 1,
      pv: 20,
      dur: 20,
      rde: 1,
      ca: 0,
      rdPhysical: 0,
      rdEnergy: 0,
      movement: 0,
      strength: 0,
      proficiency: "Armas Leves",
      properties: [],
      natural: [],
      bonuses: [],
      recover: {},
      slot: "",
      ammunition: "",
      capacity: 0,
      loadedAmmunition: "",
      thrownRange: 0,
      versatileDamage: "",
      price: null,
      provisional: false,
      ...profile,
    },
  } as Item;
}

function makeSheet(): Sheet {
  const sheet = emptySheet("Jogador");
  sheet.points = { FOR: 2, AGI: 3, VIG: 2, INT: 2, ESP: 2, COR: 2 };
  sheet.proficiencies = ["Armas Leves", "Escudos", "Arremesso"];
  sheet.resources = { pv: 30, pe: 10, pk: 10 };
  return sheet;
}

function setWorkspace(items: Item[], state: Partial<CombatState> = {}) {
  const sheet = makeSheet();
  workspace.value = {
    id: "ficha",
    sheet,
    combat: {
      version: 1,
      items,
      history: [],
      state: { ...combatStateSchema.parse({ initialized: true, inCombat: true }), ...state },
    },
    busy: false,
    editable: true,
    act,
  };
  return sheet;
}

beforeEach(() => {
  act.mockClear();
});

describe("Frente A — interface", () => {
  it("arma arremessada mostra selo e botão de recuperação declarada", () => {
    const dagger = makeItem(
      { name: "Adaga", properties: ["Leve", "Arremessável 8 m"], thrownRange: 8 },
      { thrown: true },
    );
    setWorkspace([dagger]);
    render(<SheetInventory />);
    expect(screen.getByText(/Arremessada — fora da mão/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recuperar (acessível)" }));
    expect(act).toHaveBeenCalledWith({
      kind: "recover-thrown",
      itemId: dagger.id,
      adjacentTarget: true,
    });
  });

  it("escudo sem FOR mostra a penalidade do livro no cartão", () => {
    const shield = makeItem(
      {
        name: "Bastião (P)",
        category: "Escudos",
        ca: 3,
        strength: 5,
        proficiency: "Escudos",
        properties: ["Aparar", "Guarda Total"],
      },
      { slot: "Mão esquerda" },
    );
    expect(requirementWarnings(shield, 2, ["Escudos"]).join(" ")).toContain(
      "sem benefícios defensivos",
    );
    setWorkspace([shield]);
    render(<SheetInventory />);
    expect(screen.getByText(/sem benefícios defensivos nem ofensivos/)).toBeInTheDocument();
  });

  it("diálogo de ataque oferece arremesso e campos de Impactante", () => {
    const mace = makeItem(
      { name: "Maça leve", properties: ["Leve", "Impactante", "Arremessável 6 m"], thrownRange: 6 },
      { slot: "Mão direita" },
    );
    setWorkspace([mace]);
    render(<SheetInventory />);
    fireEvent.click(screen.getByRole("button", { name: /ROLA ATAQUE/ }));
    expect(screen.getByLabelText("Arremessar a arma")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Propriedade ativada"), {
      target: { value: "Impactante" },
    });
    fireEvent.change(screen.getByLabelText("FOR do alvo"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /Rolar ataque/ }));
    expect(act).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "attack",
        itemId: mace.id,
        activation: "Impactante",
        targetStrength: 3,
        thrown: false,
      }),
    );
  });

  it("painel de combate envia movimento, descanso e Absorvente", () => {
    const shield = makeItem(
      {
        name: "Escudo",
        category: "Escudos",
        ca: 1,
        properties: ["Aparar", "Guarda Total", "Interposição"],
      },
      { slot: "Mão esquerda" },
    );
    const sheet = setWorkspace([shield]);
    const state = combatStateSchema.parse({ initialized: true, inCombat: true });
    render(
      <SheetCombatControls
        sheet={sheet}
        items={[shield]}
        state={state}
        editable
        busy={false}
        act={act}
      />,
    );
    fireEvent.change(screen.getByLabelText("Distância do movimento"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mover" }));
    expect(act).toHaveBeenCalledWith({ kind: "move", distance: 3 });
    expect(screen.getByRole("button", { name: /Descanso Breve/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Valor do dano recebido"), {
      target: { value: "10" },
    });
    fireEvent.change(screen.getByLabelText("Tipo do dano recebido"), {
      target: { value: "energy" },
    });
    fireEvent.click(screen.getByLabelText("Usar Absorvente"));
    fireEvent.click(screen.getByRole("button", { name: "Receber dano" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar dano recebido" }));
    expect(act).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "receive-damage", amount: 10, absorbent: true }),
    );
    expect(screen.getByLabelText("Propriedade situacional")).toBeInTheDocument();
  });
});

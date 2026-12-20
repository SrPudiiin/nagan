import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptySheet, type Sheet } from "@/lib/nagan/rules";
import { combatStateSchema, type CombatState, type Item } from "@/lib/nagan/combat-model";
import { SheetCombatPanel } from "./SheetTabs";
import { SheetInventory, isSpecialAmmunition, propertyStatusOf } from "./SheetInventory";

// Contrato das Fases 2–3 (backend em paralelo): exports ainda podem não
// existir em combat.ts, então os testes fixam o formato esperado.
vi.mock("@/lib/nagan/combat", () => ({
  specialAmmunition: [
    "Perfurante",
    "Serrilhada",
    "Impacto",
    "Incendiária",
    "Silvante",
    "Condutora",
    "Corda",
    "Marcação",
  ],
  propertyStatus: (name: string) =>
    ["Aparar", "Glacial", "Trovejante"].includes(name) ? "automatizada" : "manual",
}));

const workspace = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("./SheetWorkspace", () => ({
  useSheetWorkspace: () => workspace.value,
}));
vi.mock("./SheetDice", () => ({
  SheetDice: () => null,
  SheetActionHistory: () => null,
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
    loaded: 0,
    notes: "",
    ...rest,
    profile: {
      name: "Item",
      category: "Armas corpo a corpo",
      section: "9.4",
      description: "",
      damage: "",
      damageType: "",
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
      proficiency: "",
      properties: [],
      natural: [],
      bonuses: [],
      recover: {},
      slot: "",
      ammunition: "",
      capacity: 0,
      price: null,
      provisional: false,
      ...profile,
    },
  } as Item;
}

const shield = makeItem(
  { name: "Escudo Redondo", category: "Escudos", ca: 1, properties: ["Aparar", "Guarda Total"] },
  { slot: "Mão esquerda" },
);

function makeSheet(pe = 10): Sheet {
  const sheet = emptySheet("Jogador");
  sheet.points.AGI = 3;
  sheet.resources = { pv: 30, pe, pk: 5 };
  sheet.equipmentEffects = [
    { source: "Armadura de Couro", stat: "rdPhysical", value: 2, group: "armor" },
    { source: "Armadura de Couro", stat: "rdEnergy", value: 1, group: "armor" },
  ];
  return sheet;
}

function setWorkspace({
  editable = true,
  items = [shield],
  state = {},
  pe = 10,
}: {
  editable?: boolean;
  items?: Item[];
  state?: Partial<CombatState> & { counterattack?: boolean };
  pe?: number;
} = {}) {
  workspace.value = {
    id: "ficha",
    sheet: makeSheet(pe),
    combat: {
      version: 1,
      items,
      history: [],
      state: {
        ...combatStateSchema.parse({ initialized: true, inCombat: true, turn: 2 }),
        ...state,
      },
    },
    busy: false,
    editable,
    act,
  };
}

beforeEach(() => {
  act.mockClear();
});

describe("controles de combate (aba Combate)", () => {
  it("mostra estado, contra-ataque e dispara combate/turno para quem edita", () => {
    setWorkspace({ state: { counterattack: true } });
    render(<SheetCombatPanel />);
    expect(screen.getByText("AÇÕES DE COMBATE")).toBeInTheDocument();
    expect(screen.getAllByText("Gratuito disponível").length).toBeGreaterThan(0);
    expect(screen.getByText(/RD físico atual:/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Início do turno" }));
    expect(act).toHaveBeenCalledWith({ kind: "turn" });
    fireEvent.click(screen.getByRole("button", { name: "Encerrar combate" }));
    expect(act).toHaveBeenCalledWith({ kind: "combat", inCombat: false });
  });

  it("Defesa Total pede confirmação com custo e envia defense com o escudo", () => {
    setWorkspace();
    render(<SheetCombatPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Ativar Defesa Total/ }));
    expect(screen.getByText(/por 4 PE/)).toBeInTheDocument();
    expect(act).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Defesa Total" }));
    expect(act).toHaveBeenCalledWith({ kind: "defense", itemId: shield.id });
  });

  it("Defesa Total desabilitada com motivo fora de combate e sem PE", () => {
    setWorkspace({ state: { inCombat: false }, pe: 2 });
    render(<SheetCombatPanel />);
    expect(screen.getByRole("button", { name: /Ativar Defesa Total/ })).toBeDisabled();
    expect(screen.getByText(/inicie o combate para usar Defesa Total/)).toBeInTheDocument();
    expect(screen.getByText(/PE insuficiente: Defesa Total custa 4 PE/)).toBeInTheDocument();
  });

  it("Aparar comum envia parry com resolução manual", () => {
    setWorkspace();
    render(<SheetCombatPanel />);
    fireEvent.change(screen.getByLabelText("Resultado do ataque adversário"), {
      target: { value: "17" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Aparar · 1 Reação/ }));
    expect(screen.getByText(/estritamente maior que 17/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Aparar" }));
    expect(act).toHaveBeenCalledWith({
      kind: "parry",
      itemId: shield.id,
      target: 17,
      demolishing: false,
      attackerNatural20: false,
      parryResolution: "manual",
    });
  });

  it("Aparar contra 20 natural exige a resolução do mestre, sem padrão", () => {
    setWorkspace();
    render(<SheetCombatPanel />);
    fireEvent.change(screen.getByLabelText("Resultado do ataque adversário"), {
      target: { value: "24" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Ataque adversário foi 20 natural" }));
    expect(screen.getByText(/Regra em revisão/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Aparar · 1 Reação/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Resolução do mestre para Aparar contra 20 natural"), {
      target: { value: "allow" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Aparar · 1 Reação/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Aparar" }));
    expect(act).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "parry",
        attackerNatural20: true,
        parryResolution: "allow",
      }),
    );
  });

  it("receber dano envia damageKind e applyRD=false por padrão", () => {
    setWorkspace();
    render(<SheetCombatPanel />);
    fireEvent.change(screen.getByLabelText("Valor do dano recebido"), {
      target: { value: "9" },
    });
    fireEvent.change(screen.getByLabelText("Tipo do dano recebido"), {
      target: { value: "mental" },
    });
    expect(screen.getByRole("checkbox", { name: "Dano interceptável" })).toBeDisabled();
    expect(screen.getByText(/não desgasta a armadura nem é interceptado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Receber dano" }));
    expect(screen.getAllByText(/já é o dano final/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar dano recebido" }));
    expect(act).toHaveBeenCalledWith({
      kind: "receive-damage",
      amount: 9,
      damageKind: "mental",
      applyRD: false,
      demolishing: false,
      interceptable: false,
      absorbent: false,
    });
  });

  it("condições: adicionar e remover enviam a lista completa", () => {
    setWorkspace({ state: { conditions: ["Lento"] } });
    render(<SheetCombatPanel />);
    fireEvent.change(screen.getByLabelText("Nova condição"), { target: { value: "Enjoado" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar condição" }));
    expect(act).toHaveBeenCalledWith({ kind: "conditions", conditions: ["Lento", "Enjoado"] });
    fireEvent.click(screen.getByRole("button", { name: "Remover condição Lento" }));
    expect(act).toHaveBeenCalledWith({ kind: "conditions", conditions: [] });
  });

  it("visitante não vê controles nem botões de combate", () => {
    setWorkspace({ editable: false });
    render(<SheetCombatPanel />);
    expect(screen.queryByText("AÇÕES DE COMBATE")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("DEFESA E ESTADO")).toBeInTheDocument();
  });
});

describe("inventário: munição especial, Glacial/Trovejante e selos", () => {
  const bow = makeItem(
    {
      name: "Arco longo",
      category: "Armas à distância",
      damage: "1d8",
      range: 30,
      ammunition: "Flechas",
      properties: ["Glacial", "Trovejante", "Propriedade Misteriosa"],
    },
    { slot: "Mão direita" },
  );
  const crossbow = makeItem(
    {
      name: "Besta repetidora",
      category: "Armas à distância",
      damage: "1d8",
      range: 20,
      ammunition: "Virotes de repetição",
      capacity: 5,
      loadedAmmunition: "Perfurante",
    } as Partial<Item["profile"]>,
    { slot: "Mão esquerda", loaded: 3 },
  );
  const arrows = makeItem({ name: "Flechas", category: "Munições", pv: 0 }, { quantity: 10 });
  const fireArrows = makeItem(
    { name: "Incendiária", category: "Munições", pv: 0 },
    { quantity: 3 },
  );

  function openBowAttack() {
    setWorkspace({ items: [bow, crossbow, arrows, fireArrows] });
    render(<SheetInventory />);
    const card = screen.getByText("Arco longo").closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: /ROLA ATAQUE/ }));
  }

  it("munição especial aparece rotulada e o botão de recarga mostra a carregada", () => {
    setWorkspace({ items: [bow, crossbow, arrows, fireArrows] });
    render(<SheetInventory />);
    expect(screen.getByRole("button", { name: /Recarga 3\/5 · Perfurante/ })).toBeInTheDocument();
    const card = screen.getByText("Arco longo").closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: /ROLA ATAQUE/ }));
    expect(screen.getByRole("option", { name: "Flechas ×10" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Incendiária ×3 · especial" })).toBeInTheDocument();
  });

  it("propriedade manual ganha selo e automatizada é marcada", () => {
    setWorkspace({ items: [bow] });
    render(<SheetInventory />);
    expect(screen.getByText(/efeito manual\/pendente — resolver com o mestre/)).toBeInTheDocument();
    expect(screen.getAllByText(/automatizada ·/).length).toBeGreaterThan(0);
  });

  it("Glacial exige VIG do alvo e envia targetVigor", () => {
    openBowAttack();
    fireEvent.change(screen.getByLabelText("Propriedade ativada"), {
      target: { value: "Glacial" },
    });
    expect(screen.getByText(/teste oposto do seu INT contra o VIG do alvo/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Rolar ataque/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("VIG do alvo"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /Rolar ataque/ }));
    expect(act).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "attack",
        itemId: bow.id,
        activation: "Glacial",
        targetVigor: 4,
        adjacentTarget: false,
      }),
    );
  });

  it("Trovejante envia adjacentTarget marcado", () => {
    openBowAttack();
    fireEvent.change(screen.getByLabelText("Propriedade ativada"), {
      target: { value: "Trovejante" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Há criatura adjacente ao alvo" }));
    fireEvent.click(screen.getByRole("button", { name: /Rolar ataque/ }));
    expect(act).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "attack",
        activation: "Trovejante",
        adjacentTarget: true,
        targetVigor: null,
      }),
    );
  });

  it("helpers defensivos aceitam função ou mapa do backend", () => {
    expect(propertyStatusOf("Aparar", { Aparar: "automatizada" })).toBe("automatizada");
    expect(propertyStatusOf("Outra", { Aparar: "automatizada" })).toBe("manual");
    expect(propertyStatusOf("Aparar", () => "automatizada")).toBe("automatizada");
    expect(propertyStatusOf("Aparar", null)).toBe("manual");
    expect(isSpecialAmmunition("Incendiária", { Incendiária: {} })).toBe(true);
    expect(isSpecialAmmunition("Flechas", null)).toBe(false);
  });
});

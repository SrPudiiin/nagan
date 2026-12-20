import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { emptySheet } from "@/lib/nagan/rules";
import { combatStateSchema } from "@/lib/nagan/combat-model";
import { createEntityInputSchema } from "@/lib/nagan/entity-model";
import { buildSpecialEntity, entityItemInstance } from "@/lib/nagan/entities";
import { itemModels } from "@/lib/nagan/item-catalog";
import { SheetEntities } from "./SheetEntities";
import { SheetInventory } from "./SheetInventory";

const workspace = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("./SheetWorkspace", () => ({
  useSheetWorkspace: () => workspace.value,
}));

const sheetId = crypto.randomUUID();
function egoEntity() {
  const katana = itemModels.find((m) => m.name === "Katana");
  if (!katana) throw new Error("Katana");
  const entity = buildSpecialEntity(
    createEntityInputSchema.parse({
      kind: "ego",
      name: "Kage",
      weaponForm: "Katana",
      humanForm: "Jovem de cabelos negros",
      heritage: "Sombras",
      intrinsicPower: "Corte do Vazio",
      stage: "II",
      baseModelId: katana.id,
    }),
    true,
  );
  return { ...entity, bearerSheetId: sheetId, pv: 0, dur: 12, version: 3 };
}

function setWorkspace(admin: boolean) {
  const entity = egoEntity();
  const instance = { ...entityItemInstance(entity), slot: "Mão direita" };
  const custom = {
    ...instance,
    id: crypto.randomUUID(),
    quality: "Mágica" as const,
    slot: "",
    profile: {
      ...instance.profile,
      name: "Lâmina do Eclipse",
      custom: true,
      entityId: "",
      entityKind: "" as const,
    },
  };
  workspace.value = {
    id: sheetId,
    sheet: emptySheet("Jogador"),
    combat: {
      state: combatStateSchema.parse({}),
      items: [instance, custom],
      history: [],
      admin,
      canEdit: true,
      version: 5,
      entities: [entity],
      entitiesUnavailable: false,
      transferTargets: [{ id: crypto.randomUUID(), name: "Aliado", mine: false }],
      customModels: [],
    },
    busy: false,
    editable: true,
    act: vi.fn(async () => true),
    refresh: vi.fn(async () => undefined),
  };
}

describe("Frente C — UI de entidades, transferência e item do Mestre", () => {
  it("mostra entidade com estágio, integridade, vínculo e Colapso", () => {
    setWorkspace(false);
    render(<SheetEntities />);
    expect(screen.getByText(/ENTIDADES ESPECIAIS/)).toBeTruthy();
    expect(screen.getByText("Kage")).toBeTruthy();
    expect(screen.getByText(/Estágio II — Pré-Liberação/)).toBeTruthy();
    expect(screen.getByText(/PV estrutural 0\/55/)).toBeTruthy();
    expect(screen.getByText(/Colapso/)).toBeTruthy();
    expect(screen.getByText(/Vinculada a este personagem/)).toBeTruthy();
    expect(screen.getByText(/Sem turno autônomo/)).toBeTruthy();
    // Jogador comum não vê cadastro nem controles do mestre.
    expect(screen.queryByText(/Cadastrar Aura\/Ego/)).toBeNull();
    expect(screen.queryByText(/Descanso longo do Ego/)).toBeNull();
  });

  it("mestre vê cadastro, vínculo, estágio, forma e descanso do Ego", () => {
    setWorkspace(true);
    render(<SheetEntities />);
    expect(screen.getByText(/Cadastrar Aura\/Ego/)).toBeTruthy();
    expect(screen.getByText(/Vincular \/ trocar portador/)).toBeTruthy();
    expect(screen.getByText(/Descanso breve do Ego/)).toBeTruthy();
    expect(screen.getByText(/Descanso longo do Ego/)).toBeTruthy();
  });

  it("inventário marca item do Mestre e oferece transferir só item comum", () => {
    setWorkspace(true);
    render(<SheetInventory />);
    expect(screen.getAllByText(/Item do Mestre/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Transferir/).length).toBe(1);
    expect(screen.getByText(/Entidade especial/)).toBeTruthy();
  });
});

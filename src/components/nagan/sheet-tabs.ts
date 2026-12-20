import {
  Backpack,
  BookOpen,
  Dumbbell,
  LayoutDashboard,
  Shield,
  Swords,
  Target,
  TrendingUp,
} from "lucide-react";

// As oito áreas da ficha (especificação, seção 2). Todas leem da mesma fonte:
// a query da ficha + a query de combate do SheetWorkspace, invalidadas a cada
// ação — equipar um item reflete CA/recursos nas outras abas sem recarregar.
export const sheetTabDefinitions = [
  { value: "visao-geral", label: "Visão geral", icon: LayoutDashboard },
  { value: "atributos", label: "Atributos", icon: Dumbbell },
  { value: "pericias", label: "Perícias", icon: Target },
  { value: "combate", label: "Combate", icon: Swords },
  { value: "equipamentos", label: "Equipamentos", icon: Shield },
  { value: "inventario", label: "Inventário", icon: Backpack },
  { value: "habilidades", label: "Habilidades", icon: BookOpen },
  { value: "progressao", label: "Progressão", icon: TrendingUp },
] as const;

export type SheetTabValue = (typeof sheetTabDefinitions)[number]["value"];

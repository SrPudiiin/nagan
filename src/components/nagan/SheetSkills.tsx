import { Dices } from "lucide-react";
import { Button } from "@/components/ui/button";
import { skills } from "@/lib/nagan/rules";
import { skillBonus, skillGrades } from "@/lib/nagan/combat";
import { useSheetWorkspace } from "./SheetWorkspace";

// Contextos situacionais com bônus de equipamento (ex.: escalada das Botas de
// Escalada, movimento de Silenciosa) ganham rolagem própria com o bônus.
const contextLabels: Record<string, string> = {
  escalada: "escalada",
  movimento: "em movimento",
};

export function SheetSkills() {
  const { sheet, editable, busy, act } = useSheetWorkspace();
  const contextsFor = (name: string) => [
    ...new Set(
      (sheet.equipmentEffects ?? [])
        .filter((b) => b.stat.startsWith(`skill:${name}:`))
        .map((b) => b.stat.slice(`skill:${name}:`.length)),
    ),
  ];
  return (
    <section>
      <h2 className="mb-2 text-xl text-primary">PERÍCIAS</h2>
      <p className="mb-5 text-xs text-muted-foreground">Clique no nome da perícia ou no símbolo de dado para rolar o teste (1d20 + atributo + treinamento + modificadores), com as parcelas registradas no histórico.</p>
      <div className="grid gap-x-8 sm:grid-cols-2">
        {skills.map(([name]) => {
          const b = skillBonus(sheet, name);
          return (
            <div
              key={name}
              className="flex min-w-0 items-center justify-between gap-3 border-b border-border py-4"
            >
              <div className="min-w-0">
                <h3 className="text-base">
                  <button
                    type="button"
                    disabled={!editable || busy}
                    title={`Rolar teste de ${name}`}
                    aria-label={`Rolar teste de ${name}`}
                    className="inline-flex cursor-pointer items-center gap-2 text-left transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={() => void act({ kind: "roll", label: name })}
                  >
                    <Dices size={16} className="shrink-0 text-primary" aria-hidden />
                    {name}
                  </button>
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {skillGrades[b.grade]} · {b.attributeName} {b.attribute} + treino {b.training} +
                  outros {b.extra}
                </p>
                {contextsFor(name).map((context) => {
                  const contextual = skillBonus(sheet, name, context);
                  return (
                    <p key={context} className="mt-1 text-xs text-primary">
                      {contextLabels[context] ?? context}: outros {contextual.extra >= 0 ? "+" : ""}
                      {contextual.extra}
                    </p>
                  );
                })}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-mono text-xl text-primary">+{b.total}</span>
                {contextsFor(name).map((context) => (
                  <Button
                    key={context}
                    size="sm"
                    variant="outline"
                    disabled={!editable || busy}
                    aria-label={`Rolar ${name} (${contextLabels[context] ?? context})`}
                    onClick={() => void act({ kind: "roll", label: name, context })}
                  >
                    <Dices size={14} />
                    {contextLabels[context] ?? context}
                  </Button>
                ))}
                <Button
                  size="icon"
                  variant="outline"
                  disabled={!editable || busy}
                  title={`Rolar ${name}`}
                  aria-label={`Rolar ${name}`}
                  onClick={() => void act({ kind: "roll", label: name })}
                >
                  <Dices size={17} />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

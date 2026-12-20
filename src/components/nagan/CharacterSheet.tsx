import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Pencil, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayerShell, SectionHeading } from "@/components/PlayerShell";
import { naganSheetOptions } from "@/lib/nagan/queries";
import { getHeritage, getRace } from "@/lib/nagan/rules";
import { CharacterPortrait, DerivedSummary, RacialText } from "./SheetParts";
import { sheetStatus } from "./CharacterList";
import { ProgressionPanel } from "./ProgressionPanel";
import { CharacterRanking } from "./CharacterRanking";
import { SheetWorkspace } from "./SheetWorkspace";
import { SheetResources } from "./SheetResources";
import { SheetSkills } from "./SheetSkills";
import { SheetDice } from "./SheetDice";
import { SheetInventory } from "./SheetInventory";
import { SheetEntities } from "./SheetEntities";
import {
  BonusOrigins,
  LegacyBelongings,
  SheetAttributes,
  SheetCombatPanel,
  SheetTabs,
} from "./SheetTabs";

const classGrades = ["Não manifestada", "Manifestação", "Consolidação", "Maestria", "Plenitude"];

export function CharacterSheet({ id }: { id: string }) {
  const { data } = useSuspenseQuery(naganSheetOptions(id));
  const s = data.row.sheet;
  const draft = data.row.status === "draft";

  const identityFields: Array<[string, string]> = [
    ["Jogador", s.identity.player],
    ["Idade", s.identity.age],
    ["Altura", s.identity.height],
    ["Peso", s.identity.weight],
    ["Gênero", s.identity.gender],
    ["Origem", s.identity.continent],
    ["Local de nascimento", s.identity.birthplace],
    ["Idiomas", s.identity.languages],
    ["Campanha", s.identity.campaign],
    ["Títulos", s.identity.titles],
  ];
  const identityTexts: Array<[string, string]> = [
    ["Aparência", s.identity.appearance],
    ["Personalidade", s.identity.personality],
    ["História", s.identity.story],
    ["Ideais", s.identity.ideals],
    ["Objetivos", s.identity.goals],
    ["Medos", s.identity.fears],
    ["Vínculos", s.identity.bonds],
  ];

  return (
    <PlayerShell username={data.username} active="/personagens">
      <SectionHeading
        title="FICHA DE PERSONAGEM"
        subtitle="Planeta de Nagan · Arquivo pessoal"
        icon={UserRound}
      >
        <Button asChild variant="outline">
          <Link to="/personagens">
            <ArrowLeft size={16} />
            Meus personagens
          </Link>
        </Button>
        {data.canEdit && (
          <Button asChild>
            <Link to="/personagens/$id/editar" params={{ id }}>
              <Pencil size={16} />
              Editar ficha
            </Link>
          </Button>
        )}
      </SectionHeading>

      <header className="mb-8 flex gap-5 border-b border-border pb-7">
        <CharacterPortrait sheet={s} large />
        <div className="min-w-0">
          <span className="font-mono text-[10px] text-term-warn">
            {sheetStatus[data.row.status]}
          </span>
          <h1 className="mt-2 break-words text-4xl">{s.identity.name}</h1>
          <p className="mt-2 text-sm text-primary">
            {getRace(s)?.name} · {getHeritage(s)?.name}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {s.intendedClass || "Sem classe pretendida"} ·{" "}
            {classGrades[s.progression?.classGrade ?? 0]}
          </p>
        </div>
      </header>

      {draft && (
        <p className="mb-6 border border-term-warn/50 bg-secondary/40 p-4 text-sm text-term-warn">
          Ficha em criação: as áreas abaixo são somente leitura até a finalização do personagem.
        </p>
      )}

      <SheetWorkspace id={id} sheet={s} canEdit={data.canEdit} draft={draft}>
        <SheetTabs
          sections={{
            "visao-geral": (
              <div>
                <SheetResources />
                <DerivedSummary sheet={s} />
                <BonusOrigins sheet={s} />
                <CharacterRanking recordId={data.row.record_id} />
                <section className="mt-8">
                  <h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">
                    IDENTIDADE
                  </h2>
                  <dl className="grid grid-cols-2 gap-4 text-sm lg:grid-cols-3">
                    {identityFields
                      .filter(([, value]) => value)
                      .map(([name, value]) => (
                        <div key={name}>
                          <dt className="text-muted-foreground">{name}</dt>
                          <dd className="mt-1 whitespace-pre-wrap break-words">{value}</dd>
                        </div>
                      ))}
                  </dl>
                  <div className="mt-5 grid gap-5 text-sm lg:grid-cols-2">
                    {identityTexts
                      .filter(([, value]) => value)
                      .map(([name, value]) => (
                        <div key={name}>
                          <h3 className="mb-2 text-muted-foreground">{name}</h3>
                          <p className="whitespace-pre-wrap break-words">{value}</p>
                        </div>
                      ))}
                  </div>
                </section>
              </div>
            ),
            atributos: <SheetAttributes sheet={s} />,
            pericias: (
              <div>
                <SheetSkills />
                <SheetDice />
                <section className="mt-8 border-t border-border pt-6">
                  <h2 className="mb-3 text-sm text-primary">PROFICIÊNCIAS</h2>
                  <p className="text-sm">
                    {s.proficiencies.length
                      ? s.proficiencies.join(" · ")
                      : "Nenhuma proficiência registrada."}
                  </p>
                  <p className="mt-3 text-xs text-muted-foreground">
                    Evoluir perícias e adquirir proficiências com PT fica na aba Progressão.
                  </p>
                </section>
              </div>
            ),
            combate: <SheetCombatPanel />,
            equipamentos: (
              <div>
                <SheetInventory equippedOnly />
                <SheetEntities />
              </div>
            ),
            inventario: (
              <div>
                <SheetInventory />
                <LegacyBelongings sheet={s} />
              </div>
            ),
            habilidades: (
              <div className="grid gap-8 lg:grid-cols-2">
                <section>
                  <h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">
                    HABILIDADES RACIAIS E HERANÇA
                  </h2>
                  <RacialText sheet={s} />
                </section>
                <section>
                  <h2 className="mb-5 border-b border-border pb-3 text-lg text-primary">
                    PODER BASE
                  </h2>
                  {Object.entries(s.power)
                    .filter(([, value]) => value)
                    .map(([key, value]) => (
                      <p key={key} className="mb-3 whitespace-pre-wrap break-words text-sm">
                        {value}
                      </p>
                    ))}
                  <p className="mt-4 text-xs text-term-warn">
                    Conceito narrativo · sem benefício mecânico
                  </p>
                  <h2 className="mb-5 mt-8 border-b border-border pb-3 text-lg text-primary">
                    CLASSE
                  </h2>
                  <dl className="space-y-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Classe pretendida</dt>
                      <dd className="mt-1">
                        {s.intendedClass || "Não definida"} ·{" "}
                        {classGrades[s.progression?.classGrade ?? 0]}
                      </dd>
                    </div>
                    {s.specialization && (
                      <div>
                        <dt className="text-muted-foreground">Especialização</dt>
                        <dd className="mt-1">{s.specialization}</dd>
                      </div>
                    )}
                    {s.classIdentity && (
                      <div>
                        <dt className="text-muted-foreground">Identidade de classe</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words">{s.classIdentity}</dd>
                      </div>
                    )}
                  </dl>
                  <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
                    Técnicas, habilidades únicas e habilidades de classe adquiridas são investidas e
                    aprovadas na aba Progressão, onde ficam registradas com seus custos.
                  </p>
                </section>
              </div>
            ),
            progressao: (
              <div>
                <ProgressionPanel id={id} sheet={s} canEdit={data.canEdit} draft={draft} />
                {data.canEdit && (
                  <details className="mt-8 border-y border-border py-5">
                    <summary className="cursor-pointer text-primary">
                      Histórico de alterações
                    </summary>
                    <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
                      {data.history.map((row) => (
                        <li key={row.version}>
                          Versão {row.version} · {sheetStatus[row.status]} ·{" "}
                          {new Date(row.created_at).toLocaleString("pt-BR")}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </div>
            ),
          }}
        />
      </SheetWorkspace>
    </PlayerShell>
  );
}

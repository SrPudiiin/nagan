import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Pencil, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayerShell, SectionHeading } from "@/components/PlayerShell";
import { naganSheetOptions } from "@/lib/nagan/queries";
import { getHeritage, getRace } from "@/lib/nagan/rules";
import { CharacterPortrait, DerivedSummary } from "./SheetParts";
import { sheetStatus } from "./CharacterList";
import { ProgressionPanel } from "./ProgressionPanel";
import { CharacterRanking } from "./CharacterRanking";
import { SheetWorkspace } from "./SheetWorkspace";
import { SheetResources } from "./SheetResources";
import { SheetSkills } from "./SheetSkills";
import { SheetDice } from "./SheetDice";
import { SheetInventory } from "./SheetInventory";
import { SheetEntities } from "./SheetEntities";
import { SheetAbilitiesPanel } from "./SheetAbilities";
import {
  BonusOrigins,
  LegacyBelongings,
  SheetAttributes,
  SheetCombatPanel,
  SheetTabs,
} from "./SheetTabs";

const classGrades = ["Não manifestada", "Manifestação", "Consolidação", "Maestria", "Plenitude"];

export function CharacterSheet({
  id,
  embedded = false,
  adminView = false,
  onBack,
  onEdit,
  onManage,
  onDelete,
}: {
  id: string;
  // Dentro do painel ADM a ficha abre sem sair da rota /adm (sair revogaria
  // a sessão administrativa) e sem a moldura de navegação do jogador.
  embedded?: boolean;
  adminView?: boolean;
  onBack?: () => void;
  onEdit?: () => void;
  onManage?: () => void;
  onDelete?: () => void;
}) {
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

  const ownerLabel = data.ownerUsername || s.identity.player || "jogador não identificado";
  const content = (
    <>
      {adminView && (
        <p className="mb-6 flex flex-wrap items-center gap-2 border border-primary/50 bg-primary/5 p-4 text-sm text-primary">
          <ShieldCheck size={18} />
          <span>
            <strong>VISUALIZAÇÃO ADM</strong> — ficha de {ownerLabel}
            {data.isOwner ? " (sua própria ficha)" : ""}. Você pode ver e editar
            tudo; cada alteração fica registrada no histórico com o seu usuário.
          </span>
        </p>
      )}
      <div className="mb-6 flex flex-wrap gap-2">
        {onBack ? (
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft size={16} />
            Voltar às fichas
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link to="/personagens">
              <ArrowLeft size={16} />
              Meus personagens
            </Link>
          </Button>
        )}
        {data.canEdit &&
          (onEdit ? (
            <Button onClick={onEdit}>
              <Pencil size={16} />
              Editar ficha completa
            </Button>
          ) : (
            <Button asChild>
              <Link to="/personagens/$id/editar" params={{ id }}>
                <Pencil size={16} />
                Editar ficha
              </Link>
            </Button>
          ))}
        {onManage && (
          <Button variant="outline" onClick={onManage}>
            PT/PA e atributos
          </Button>
        )}
        {onDelete && (
          <Button variant="destructive" onClick={onDelete}>
            <Trash2 size={16} />
            Excluir ficha
          </Button>
        )}
      </div>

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
            habilidades: <SheetAbilitiesPanel sheet={s} />,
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
                          {row.actor_id && row.actor_id !== data.row.owner_id
                            ? " · alterado pelo ADM"
                            : ""}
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
    </>
  );
  if (embedded) return content;
  return (
    <PlayerShell username={data.username} active="/personagens">
      <SectionHeading
        title="FICHA DE PERSONAGEM"
        subtitle="Planeta de Nagan · Arquivo pessoal"
        icon={UserRound}
      />
      {content}
    </PlayerShell>
  );
}

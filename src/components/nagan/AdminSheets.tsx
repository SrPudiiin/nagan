import { Component, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { attributes } from '@/lib/nagan/rules';
import { listAdminSheets, adminAdjustPoints, adminSetAttributes, adminDeleteSheet, getAdminDiagnostics } from '@/lib/nagan/admin.functions';
import { ADMIN_PANEL_VERSION, confirmNameMatches } from '@/lib/nagan/admin-fallback';
import { naganSheetOptions } from '@/lib/nagan/queries';
import { CharacterSheet } from './CharacterSheet';
import { CharacterWizard } from './CharacterWizard';
import type { NaganEntry } from '@/lib/nagan/queries';

type AdminSheet = {
  id: string;
  ownerId: string;
  ownerUsername: string;
  mine: boolean;
  status: string;
  version: number;
  name: string;
  player: string;
  ego: boolean;
  attributes: Record<string, number> | null;
  pa: number;
  pt: number;
  allowManual: boolean;
};

const VIEWING_KEY = 'player-adm-viewing-sheet';
const LAST_ERROR_KEY = 'player-adm-last-error';

class SheetBoundary extends Component<
  { children: ReactNode; onError: (error: Error) => void },
  { error: Error | null }
> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  override render() {
    if (this.state.error) {
      return (
        <div className="border border-destructive/50 p-4 text-sm text-destructive">
          <p>Não foi possível abrir esta ficha: {this.state.error.message}</p>
          <p className="mt-2 text-muted-foreground">
            Se a sessão administrativa expirou, digite a senha novamente — você volta para esta
            mesma ficha. Se persistir, confira as migrações pendentes no aviso acima.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

// Gestão de fichas na aba ADM: ver a ficha de cabo a rabo (8 abas, sem sair
// do painel — sair revogaria a sessão), editar, PT/PA, atributos e exclusão.
// Só aparece dentro do painel desbloqueado; o backend reverifica o admin
// temporário em cada ação.
export function AdminSheets({ onSessionExpired }: { onSessionExpired?: () => void }) {
  const queryClient = useQueryClient();
  const list = useServerFn(listAdminSheets);
  const adjustPoints = useServerFn(adminAdjustPoints);
  const setAttributes = useServerFn(adminSetAttributes);
  const deleteSheet = useServerFn(adminDeleteSheet);
  const query = useQuery({ queryKey: ['admin-sheets'], queryFn: () => list() });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminSheet | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminSheet | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(VIEWING_KEY);
    } catch {
      return null;
    }
  });
  const [editing, setEditing] = useState(false);
  const [paDelta, setPaDelta] = useState(0);
  const [ptDelta, setPtDelta] = useState(0);
  const [pointsReason, setPointsReason] = useState('');
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [attributesReason, setAttributesReason] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [lastError, setLastError] = useState<string | null>(() => {
    try { return sessionStorage.getItem(LAST_ERROR_KEY); } catch { return null; }
  });
  const diagnosticsFn = useServerFn(getAdminDiagnostics);
  const diagnostics = useQuery({
    queryKey: ['admin-diagnostics'],
    queryFn: () => diagnosticsFn(),
    enabled: showDiagnostics,
  });
  const [deleteReason, setDeleteReason] = useState('');

  useEffect(() => {
    try {
      if (viewingId) sessionStorage.setItem(VIEWING_KEY, viewingId);
      else sessionStorage.removeItem(VIEWING_KEY);
    } catch {
      // sessionStorage indisponível: só não restaura o lugar.
    }
  }, [viewingId]);

  // Ficha restaurada que não existe mais (excluída): volta para a lista.
  useEffect(() => {
    if (viewingId && query.isSuccess && !query.data.sheets.some((sheet) => sheet.id === viewingId)) {
      setViewingId(null);
      setEditing(false);
    }
  }, [viewingId, query.isSuccess, query.data]);

  const sheetQuery = useQuery({
    ...naganSheetOptions(viewingId ?? ''),
    enabled: Boolean(viewingId && editing),
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-sheets'] }),
      queryClient.invalidateQueries({ queryKey: ['player-world'] }),
      queryClient.invalidateQueries({ queryKey: ['nagan-sheet'] }),
      queryClient.invalidateQueries({ queryKey: ['nagan-sheets'] }),
      queryClient.invalidateQueries({ queryKey: ['sheet-combat'] }),
      queryClient.invalidateQueries({ queryKey: ['progression'] }),
      queryClient.invalidateQueries({ queryKey: ['ranking'] }),
    ]);
  };
  const reportError = (error: unknown) => {
    const message = error instanceof Error ? error.message : 'Ação não executada.';
    const stamped = `${new Date().toLocaleString('pt-BR')} — ${message}`;
    setLastError(stamped);
    try { sessionStorage.setItem(LAST_ERROR_KEY, stamped); } catch { /* só não persiste */ }
    toast.error(message, { duration: 15000 });
    if (/sessão administrativa expirada/i.test(message)) onSessionExpired?.();
  };
  const mutation = useMutation({
    mutationFn: async (run: () => Promise<unknown>) => run(),
    onSuccess: async () => { await refresh(); },
    onError: reportError,
  });
  const busy = mutation.isPending;

  function open(sheet: AdminSheet) {
    setSelected(sheet);
    setPaDelta(0);
    setPtDelta(0);
    setPointsReason('');
    setTargets(sheet.attributes ?? {});
    setAttributesReason('');
  }
  function openDelete(sheet: AdminSheet) {
    setDeleteTarget(sheet);
    setConfirmName('');
    setDeleteReason('');
  }
  function view(sheet: AdminSheet) {
    setEditing(false);
    setViewingId(sheet.id);
  }

  if (query.isPending) return <p className="text-primary">Consultando fichas...</p>;
  if (query.isError) {
    return (
      <div className="border border-destructive/50 p-4 text-sm">
        <p className="text-destructive">
          Não foi possível listar as fichas: {query.error instanceof Error ? query.error.message : 'erro desconhecido'}
        </p>
        <Button className="mt-3" variant="outline" size="sm" onClick={() => void query.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  }
  const allSheets = query.data.sheets as AdminSheet[];
  const sheets = allSheets.filter((sheet) =>
    (sheet.name + ' ' + sheet.player + ' ' + sheet.ownerUsername).toLowerCase().includes(search.trim().toLowerCase()),
  );
  const viewing = viewingId ? allSheets.find((sheet) => sheet.id === viewingId) ?? null : null;
  const missing = (query.data.missingMigrations ?? []) as string[];

  const deleteDialog = (
    <Dialog open={Boolean(deleteTarget)} onOpenChange={(openState) => { if (!openState) setDeleteTarget(null); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {deleteTarget && (
          <>
            <DialogHeader>
              <DialogTitle className="text-destructive">Excluir ficha: {deleteTarget.name}</DialogTitle>
              <DialogDescription>
                {deleteTarget.ownerUsername || deleteTarget.player || 'Jogador não informado'} · {deleteTarget.status}
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-destructive">
              Ação irreversível: apaga a ficha, itens, progressão, carteira, histórico,
              referências de party e ranking. A exclusão fica registrada na auditoria do ADM.
              Entidades Aura/Ego vinculadas sobrevivem sem portador.
            </p>
            <label className="text-sm">
              Digite o nome do personagem para confirmar
              <Input
                className="mt-2"
                aria-label="Digite o nome do personagem"
                placeholder={deleteTarget.name}
                autoComplete="off"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Maiúsculas, acentos e espaços extras não importam — mas o nome precisa estar completo.
            </p>
            <Input aria-label="Motivo da exclusão" placeholder="Motivo (opcional)" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} />
            <Button
              variant="destructive"
              disabled={busy || !confirmNameMatches(confirmName, deleteTarget.name)}
              onClick={() => mutation.mutate(async () => {
                const deletedId = deleteTarget.id;
                const result = await deleteSheet({ data: { sheetId: deletedId, confirmName, reason: deleteReason } });
                // Some da lista na hora; o refresh confirma com o servidor.
                queryClient.setQueryData(['admin-sheets'], (current: typeof query.data | undefined) =>
                  current
                    ? { ...current, sheets: current.sheets.filter((sheet) => sheet.id !== deletedId) }
                    : current,
                );
                toast.success(`Ficha ${result.name} excluída.${result.viaFallback ? ' (caminho alternativo no servidor)' : ''}`);
                for (const warning of result.warnings ?? []) toast.warning(warning, { duration: 12000 });
                setDeleteTarget(null);
                setSelected(null);
                if (viewingId === deletedId) {
                  setViewingId(null);
                  setEditing(false);
                }
              })}
            >
              <Trash2 size={16} /> Excluir ficha permanentemente
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );

  const manageDialog = (
      <Dialog open={Boolean(selected)} onOpenChange={(openState) => { if (!openState) setSelected(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.name}</DialogTitle>
                <DialogDescription>
                  {selected.player || 'Jogador não informado'} · {selected.status} · PA {selected.pa} · PT {selected.pt}
                </DialogDescription>
              </DialogHeader>

              <div className="border-y border-border py-4">
                <h3 className="mb-3 text-sm text-primary">PT E PA</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">PA (adicionar + / remover −)
                    <Input type="number" aria-label="Ajuste de PA" disabled={selected.ego} value={paDelta} onChange={(e) => setPaDelta(Math.floor(Number(e.target.value) || 0))} />
                  </label>
                  <label className="text-sm">PT (adicionar + / remover −)
                    <Input type="number" aria-label="Ajuste de PT" value={ptDelta} onChange={(e) => setPtDelta(Math.floor(Number(e.target.value) || 0))} />
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[1, 5].map((amount) => (
                    <Button key={`pa-${amount}`} type="button" variant="outline" size="sm" disabled={selected.ego} onClick={() => setPaDelta(paDelta + amount)}>
                      +{amount} PA
                    </Button>
                  ))}
                  {[1, 5].map((amount) => (
                    <Button key={`pt-${amount}`} type="button" variant="outline" size="sm" onClick={() => setPtDelta(ptDelta + amount)}>
                      +{amount} PT
                    </Button>
                  ))}
                </div>
                {selected.ego && <p className="mt-2 text-xs text-term-warn">Arma de Ego não usa PA.</p>}
                <p className="mt-3 font-mono text-sm text-primary">
                  Saldo após: PA {selected.pa + paDelta} · PT {selected.pt + ptDelta}
                  {(selected.pa + paDelta < 0 || selected.pt + ptDelta < 0) && <span className="text-destructive"> · saldo negativo não é permitido</span>}
                </p>
                <Input className="mt-3" aria-label="Motivo do ajuste de pontos" placeholder="Motivo (opcional)" value={pointsReason} onChange={(e) => setPointsReason(e.target.value)} />
                <Button
                  className="mt-3"
                  disabled={busy || (!paDelta && !ptDelta) || selected.pa + paDelta < 0 || selected.pt + ptDelta < 0}
                  onClick={() => mutation.mutate(async () => {
                    const result = await adjustPoints({ data: { sheetId: selected.id, requestId: crypto.randomUUID(), paDelta, ptDelta, reason: pointsReason } });
                    toast.success(`Pontos ajustados: PA ${result.pa} · PT ${result.pt}.`);
                    for (const warning of result.warnings ?? []) toast.warning(warning, { duration: 12000 });
                    setSelected(null);
                  })}
                >
                  Confirmar ajuste de PT/PA
                </Button>
              </div>

              <div className="border-b border-border py-4">
                <h3 className="mb-3 text-sm text-primary">ATRIBUTOS PERMANENTES (sem gastar PA/PT)</h3>
                {selected.ego || !selected.attributes ? (
                  <p className="text-sm text-term-warn">Arma de Ego não possui atributos convencionais; a entidade é editada pelo cadastro do mestre.</p>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {attributes.map((attribute) => (
                        <label key={attribute} className="text-sm">
                          {attribute} (atual {selected.attributes?.[attribute]})
                          <Input
                            type="number"
                            min={0}
                            max={20}
                            aria-label={`Novo ${attribute} permanente`}
                            value={targets[attribute] ?? selected.attributes?.[attribute] ?? 0}
                            onChange={(e) => setTargets({ ...targets, [attribute]: Math.max(0, Math.min(20, Math.floor(Number(e.target.value) || 0))) })}
                          />
                        </label>
                      ))}
                    </div>
                    <p className="mt-3 text-xs text-muted-foreground">
                      Teto do sistema: 20. Recursos derivados recalculam sem curar: o máximo muda e o atual é limitado ao novo máximo.
                    </p>
                    <Input className="mt-3" aria-label="Motivo da edição de atributos" placeholder="Motivo (opcional)" value={attributesReason} onChange={(e) => setAttributesReason(e.target.value)} />
                    <Button
                      className="mt-3"
                      disabled={busy}
                      onClick={() => mutation.mutate(async () => {
                        const result = await setAttributes({
                          data: {
                            sheetId: selected.id,
                            targets: Object.fromEntries(attributes.map((a) => [a, targets[a] ?? selected.attributes?.[a] ?? 0])) as { FOR: number; AGI: number; VIG: number; INT: number; ESP: number; COR: number },
                            reason: attributesReason,
                          },
                        });
                        toast.success('Atributos permanentes atualizados.');
                        for (const warning of result.warnings ?? []) toast.warning(warning, { duration: 12000 });
                        setSelected(null);
                      })}
                    >
                      Salvar atributos
                    </Button>
                  </>
                )}
              </div>

            </>
          )}
        </DialogContent>
      </Dialog>
  );

  if (viewingId && viewing) {
    return (
      <section>
        {editing ? (
          sheetQuery.isPending ? (
            <p className="text-primary">Abrindo editor da ficha...</p>
          ) : sheetQuery.isError || !sheetQuery.data ? (
            <p className="text-destructive">
              Não foi possível abrir o editor: {sheetQuery.error instanceof Error ? sheetQuery.error.message : 'erro desconhecido'}
            </p>
          ) : (
            <CharacterWizard
              key={viewingId}
              username={sheetQuery.data.username}
              entry={sheetQuery.data.row as unknown as NaganEntry}
              embedded
              adminEdit
              onBack={() => { setEditing(false); void refresh(); }}
              onDone={() => { setEditing(false); void refresh(); }}
            />
          )
        ) : (
          <SheetBoundary
            key={viewingId}
            onError={(error) => {
              if (/sessão administrativa expirada|acesso negado/i.test(error.message)) onSessionExpired?.();
            }}
          >
            <Suspense fallback={<p className="text-primary">Abrindo ficha completa...</p>}>
              <CharacterSheet
                id={viewingId}
                embedded
                adminView
                onBack={() => setViewingId(null)}
                onEdit={() => setEditing(true)}
                onManage={() => open(viewing)}
                onDelete={() => openDelete(viewing)}
              />
            </Suspense>
          </SheetBoundary>
        )}
        {manageDialog}
        {deleteDialog}
      </section>
    );
  }

  return (
    <section>
      <h2 className="mb-2 text-xl text-primary">FICHAS DOS JOGADORES</h2>
      <p className="mb-3 font-mono text-[11px] text-muted-foreground">
        Versão do painel: {ADMIN_PANEL_VERSION}
        {query.data.version && query.data.version !== ADMIN_PANEL_VERSION
          ? ` · servidor: ${query.data.version} (divergente: deploy parcial ou cache — recarregue a página)`
          : ' · servidor na mesma versão'}
      </p>
      <p className="mb-5 text-sm text-muted-foreground">
        Veja a ficha completa de qualquer personagem, edite, adicione ou remova PT/PA,
        altere atributos permanentes sem gastar pontos e exclua fichas — tudo sem sair do
        painel. Motivo é opcional; toda ação fica registrada com ator, antes/depois e data.
      </p>
      {missing.length > 0 && (
        <div className="mb-5 border border-term-warn/50 p-3 text-sm text-term-warn">
          <p>
            Migrações ainda não aplicadas neste banco: <strong>{missing.join(', ')}</strong>.
            {missing.includes('0011')
              ? ' PT/PA, atributos e exclusão funcionam pelo caminho alternativo no servidor, com auditoria registrada; a carteira de moedas continua exigindo a 0011.'
              : ''}
          </p>
          <p className="mt-2 text-muted-foreground">
            Para aplicar: no Lovable, abra o banco de dados do projeto (Lovable Cloud) e
            aplique as migrações pendentes do repositório em ordem
            (drizzle/migrations/0008 a 0011). São aditivas e não apagam dados.
          </p>
        </div>
      )}
      <div className="mb-5 border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm text-primary">DIAGNÓSTICO DO ADM</h3>
          <Button variant="outline" size="sm" onClick={() => { setShowDiagnostics(true); void diagnostics.refetch(); }}>
            {showDiagnostics ? 'Atualizar diagnóstico' : 'Mostrar diagnóstico'}
          </Button>
        </div>
        {showDiagnostics && (
          diagnostics.isPending ? (
            <p className="mt-3 text-sm text-muted-foreground">Consultando servidor e banco...</p>
          ) : diagnostics.isError ? (
            <p className="mt-3 text-sm text-destructive">
              Diagnóstico indisponível: {diagnostics.error instanceof Error ? diagnostics.error.message : 'erro desconhecido'}
              {' '}(se a versão acima não for a mais recente, o código novo ainda não foi publicado pelo Lovable)
            </p>
          ) : (
            <ul className="mt-3 space-y-1 text-xs">
              {diagnostics.data.checks.map((check) => (
                <li key={check.label} className={check.ok ? 'text-muted-foreground' : 'text-destructive'}>
                  {check.ok ? '✓' : '✗'} {check.label}: {check.detail}
                </li>
              ))}
            </ul>
          )
        )}
        {lastError && (
          <p className="mt-3 border-t border-border pt-3 text-xs text-destructive">
            Último erro de ação do ADM: {lastError}
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Se algo falhar, tire um print deste diagnóstico junto com a mensagem de erro e envie para análise.
        </p>
      </div>
      <Input aria-label="Buscar ficha" placeholder="Buscar por personagem ou jogador" value={search} onChange={(e) => setSearch(e.target.value)} />
      <p className="my-3 text-xs text-muted-foreground">{sheets.length} fichas</p>
      <div className="space-y-1">
        {sheets.map((sheet) => (
          <div key={sheet.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
            <div className="min-w-0">
              <p className="text-sm">{sheet.name}{sheet.ego ? ' · Arma de Ego' : ''}{sheet.mine ? ' · sua ficha' : ''}</p>
              <p className="text-xs text-muted-foreground">
                {sheet.ownerUsername || sheet.player || 'Jogador não informado'} · {sheet.status} · PA {sheet.pa} · PT {sheet.pt}
                {sheet.attributes ? ` · ${attributes.map((a) => `${a} ${sheet.attributes?.[a]}`).join(' ')}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => view(sheet)}>
                <Eye size={14} /> Ver ficha completa
              </Button>
              <Button variant="outline" size="sm" onClick={() => open(sheet)}>
                <Pencil size={14} /> PT/PA e atributos
              </Button>
              <Button variant="destructive" size="sm" onClick={() => openDelete(sheet)}>
                <Trash2 size={14} /> Excluir
              </Button>
            </div>
          </div>
        ))}
      </div>

      {query.data.audit.length > 0 && (
        <div className="mt-8 border-t border-border pt-5">
          <h3 className="mb-3 text-sm text-primary">AUDITORIA RECENTE DO ADM</h3>
          <ul className="space-y-2 text-xs text-muted-foreground">
            {query.data.audit.slice(0, 20).map((entry: Record<string, unknown>) => (
              <li key={String(entry['id'])}>
                {String(entry['created_at'] ?? '')} · {String(entry['action'])} · {String(entry['sheet_name'])}{entry['reason'] ? ` · ${String(entry['reason'])}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {manageDialog}
      {deleteDialog}
    </section>
  );
}

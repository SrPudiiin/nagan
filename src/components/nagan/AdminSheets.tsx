import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { attributes } from '@/lib/nagan/rules';
import { listAdminSheets, adminAdjustPoints, adminSetAttributes, adminDeleteSheet } from '@/lib/nagan/admin.functions';

type AdminSheet = {
  id: string;
  ownerId: string;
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

// Gestão de fichas na aba ADM: PT/PA, atributos permanentes sem custo e
// exclusão com confirmação forte. Só aparece dentro do painel desbloqueado;
// o backend reverifica o admin temporário em cada ação.
export function AdminSheets() {
  const queryClient = useQueryClient();
  const list = useServerFn(listAdminSheets);
  const adjustPoints = useServerFn(adminAdjustPoints);
  const setAttributes = useServerFn(adminSetAttributes);
  const deleteSheet = useServerFn(adminDeleteSheet);
  const query = useQuery({ queryKey: ['admin-sheets'], queryFn: () => list() });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminSheet | null>(null);
  const [paDelta, setPaDelta] = useState(0);
  const [ptDelta, setPtDelta] = useState(0);
  const [pointsReason, setPointsReason] = useState('');
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [attributesReason, setAttributesReason] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [deleteReason, setDeleteReason] = useState('');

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
  const mutation = useMutation({
    mutationFn: async (run: () => Promise<unknown>) => run(),
    onSuccess: async () => { await refresh(); },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Ação não executada.'),
  });
  const busy = mutation.isPending;

  function open(sheet: AdminSheet) {
    setSelected(sheet);
    setPaDelta(0);
    setPtDelta(0);
    setPointsReason('');
    setTargets(sheet.attributes ?? {});
    setAttributesReason('');
    setConfirmName('');
    setDeleteReason('');
  }

  if (query.isPending) return <p className="text-primary">Consultando fichas...</p>;
  if (query.isError) return <p className="text-destructive">Não foi possível listar as fichas. Confirme o acesso de administrador.</p>;
  const sheets = (query.data.sheets as AdminSheet[]).filter((sheet) =>
    (sheet.name + ' ' + sheet.player).toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <section>
      <h2 className="mb-2 text-xl text-primary">FICHAS DOS JOGADORES</h2>
      <p className="mb-5 text-sm text-muted-foreground">
        Adicione ou remova PT/PA, edite atributos permanentes sem gastar pontos e exclua fichas.
        Toda ação exige motivo e fica registrada na auditoria do ADM.
      </p>
      {query.data.auditUnavailable && (
        <p className="mb-5 border border-term-warn/50 p-3 text-sm text-term-warn">
          Migração 0011 ainda não aplicada neste banco: PT/PA, atributos e exclusão pelo ADM
          vão falhar com erro explícito até ela ser aplicada no Lovable Cloud (banco de dados →
          migrações/SQL do projeto). Nada é gravado antes disso.
        </p>
      )}
      <Input aria-label="Buscar ficha" placeholder="Buscar por personagem ou jogador" value={search} onChange={(e) => setSearch(e.target.value)} />
      <p className="my-3 text-xs text-muted-foreground">{sheets.length} fichas</p>
      <div className="space-y-1">
        {sheets.map((sheet) => (
          <div key={sheet.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
            <div className="min-w-0">
              <p className="text-sm">{sheet.name}{sheet.ego ? ' · Arma de Ego' : ''}</p>
              <p className="text-xs text-muted-foreground">
                {sheet.player || 'Jogador não informado'} · {sheet.status} · PA {sheet.pa} · PT {sheet.pt}
                {sheet.attributes ? ` · ${attributes.map((a) => `${a} ${sheet.attributes?.[a]}`).join(' ')}` : ''}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => open(sheet)}>Gerenciar</Button>
          </div>
        ))}
      </div>

      {query.data.audit.length > 0 && (
        <div className="mt-8 border-t border-border pt-5">
          <h3 className="mb-3 text-sm text-primary">AUDITORIA RECENTE DO ADM</h3>
          <ul className="space-y-2 text-xs text-muted-foreground">
            {query.data.audit.slice(0, 20).map((entry: Record<string, unknown>) => (
              <li key={String(entry['id'])}>
                {String(entry['created_at'] ?? '')} · {String(entry['action'])} · {String(entry['sheet_name'])} · {String(entry['reason'] ?? '')}
              </li>
            ))}
          </ul>
        </div>
      )}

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
                <Input className="mt-3" aria-label="Motivo do ajuste de pontos" placeholder="Motivo (obrigatório)" value={pointsReason} onChange={(e) => setPointsReason(e.target.value)} />
                <Button
                  className="mt-3"
                  disabled={busy || (!paDelta && !ptDelta) || !pointsReason.trim() || selected.pa + paDelta < 0 || selected.pt + ptDelta < 0}
                  onClick={() => mutation.mutate(async () => {
                    const result = await adjustPoints({ data: { sheetId: selected.id, requestId: crypto.randomUUID(), paDelta, ptDelta, reason: pointsReason } });
                    toast.success(`Pontos ajustados: PA ${result.pa} · PT ${result.pt}.`);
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
                    <Input className="mt-3" aria-label="Motivo da edição de atributos" placeholder="Motivo (obrigatório)" value={attributesReason} onChange={(e) => setAttributesReason(e.target.value)} />
                    <Button
                      className="mt-3"
                      disabled={busy || !attributesReason.trim()}
                      onClick={() => mutation.mutate(async () => {
                        await setAttributes({
                          data: {
                            sheetId: selected.id,
                            targets: Object.fromEntries(attributes.map((a) => [a, targets[a] ?? selected.attributes?.[a] ?? 0])) as { FOR: number; AGI: number; VIG: number; INT: number; ESP: number; COR: number },
                            reason: attributesReason,
                          },
                        });
                        toast.success('Atributos permanentes atualizados.');
                        setSelected(null);
                      })}
                    >
                      Salvar atributos
                    </Button>
                  </>
                )}
              </div>

              <div className="py-4">
                <h3 className="mb-3 text-sm text-destructive">EXCLUIR FICHA</h3>
                <p className="mb-3 text-sm text-destructive">
                  Ação irreversível: apaga a ficha, itens, progressão, carteira, histórico, referências de party e ranking.
                  A auditoria da exclusão permanece registrada. Entidades Aura/Ego vinculadas sobrevivem sem portador.
                </p>
                <Input aria-label="Digite o nome do personagem" placeholder={`Digite exatamente: ${selected.name}`} value={confirmName} onChange={(e) => setConfirmName(e.target.value)} />
                <Input className="mt-3" aria-label="Motivo da exclusão" placeholder="Motivo (obrigatório)" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} />
                <Button
                  variant="destructive"
                  className="mt-3"
                  disabled={busy || confirmName !== selected.name || !deleteReason.trim()}
                  onClick={() => mutation.mutate(async () => {
                    const deletedId = selected.id;
                    await deleteSheet({ data: { sheetId: deletedId, confirmName, reason: deleteReason } });
                    // Some da lista na hora; o refresh confirma com o servidor.
                    queryClient.setQueryData(['admin-sheets'], (current: typeof query.data | undefined) =>
                      current
                        ? { ...current, sheets: current.sheets.filter((sheet) => sheet.id !== deletedId) }
                        : current,
                    );
                    toast.success(`Ficha ${selected.name} excluída.`);
                    setSelected(null);
                  })}
                >
                  Excluir ficha permanentemente
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

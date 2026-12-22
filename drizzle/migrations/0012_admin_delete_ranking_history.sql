-- Rodada ADM sem motivo + diagnóstico (21/12/2026).
-- Corrige a exclusão de ficha ranqueada: player_ranking_history.participant_id
-- e player_ranking_notifications.history_id não têm ON DELETE CASCADE (0005),
-- então apagar o participante do ranking falhava com 23503 tanto na RPC da
-- 0011 quanto no fallback. A RPC passa a limpar notificações -> histórico ->
-- participante, nessa ordem. Motivo continua aceito vazio (opcional).
-- Aditiva/idempotente: cria a tabela de auditoria se a 0011 não foi aplicada
-- (mesma definição) e substitui só a função de exclusão. Nenhum dado é
-- apagado por esta migração.

CREATE TABLE IF NOT EXISTS public.player_admin_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_id uuid NOT NULL,
  sheet_name text NOT NULL DEFAULT '',
  actor_id uuid NOT NULL,
  action text NOT NULL,
  reason text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS player_admin_audit_sheet_idx ON public.player_admin_audit(sheet_id, created_at DESC);
GRANT SELECT ON public.player_admin_audit TO authenticated;
GRANT ALL ON public.player_admin_audit TO service_role;
ALTER TABLE public.player_admin_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin audit read" ON public.player_admin_audit;
CREATE POLICY "admin audit read" ON public.player_admin_audit FOR SELECT TO authenticated
  USING (public.has_player_admin());

CREATE OR REPLACE FUNCTION public.admin_delete_sheet(
  _actor uuid,_sheet_id uuid,_confirm_name text,_reason text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.player_character_sheets; adm boolean; sheet_name text;
BEGIN
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF NOT adm THEN RAISE EXCEPTION 'Acesso negado: ação exclusiva do administrador.'; END IF;
SELECT * INTO s FROM public.player_character_sheets WHERE id=_sheet_id FOR UPDATE;
IF s.id IS NULL THEN RAISE EXCEPTION 'Ficha não encontrada.'; END IF;
sheet_name := COALESCE(s.sheet->'identity'->>'name','');
IF _confirm_name <> sheet_name THEN
  RAISE EXCEPTION 'Digite o nome exato do personagem para confirmar a exclusão.';
END IF;
INSERT INTO public.player_admin_audit(sheet_id,sheet_name,actor_id,action,reason,details)
VALUES(_sheet_id,sheet_name,_actor,'delete-sheet',COALESCE(_reason,''),
  jsonb_build_object('ownerId',s.owner_id,'status',s.status,'recordId',s.record_id));
IF s.record_id IS NOT NULL THEN
  -- FKs sem cascata da 0005: notificações -> histórico -> participante.
  DELETE FROM public.player_ranking_notifications n
  USING public.player_ranking_history h, public.player_ranking r
  WHERE n.history_id = h.id AND h.participant_id = r.id AND r.record_id = s.record_id;
  DELETE FROM public.player_ranking_history h
  USING public.player_ranking r
  WHERE h.participant_id = r.id AND r.record_id = s.record_id;
  DELETE FROM public.player_ranking WHERE record_id = s.record_id;
  DELETE FROM public.player_records WHERE id = s.record_id;
ELSE
  DELETE FROM public.player_character_sheets WHERE id = _sheet_id;
END IF;
END; $$;
REVOKE ALL ON FUNCTION public.admin_delete_sheet(uuid,uuid,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_sheet(uuid,uuid,text,text) TO service_role;

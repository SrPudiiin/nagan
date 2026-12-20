-- Fase 6 (Frente D): PT iniciais consistentes + histórico de evolução explícito.
--
-- Problema (auditoria, seção 6): fichas existentes na migração 0004 receberam
-- 5 PT; fichas novas nasciam com 0 PT (trigger initialize_player_progression).
-- Livro v0.19, 10.2: cada personagem inicia com 5 PT livres. Trava de criação
-- da especificação: durante a criação só Destreinado/Treinado; os 5 PT são
-- liberados somente após a finalização da ficha (draft -> active/archived).
--
-- Padrão configurável: INITIAL_PT = 5 em src/lib/nagan/progression-model.ts
-- (progressionConfig). O valor abaixo espelha essa constante; ajustar exige
-- mudar os dois (nova migração), sem debitar fichas já concedidas.
--
-- Segurança/idempotência: aditiva; nenhum saldo de ficha existente é alterado
-- e nenhum histórico é apagado. Fichas já finalizadas antes desta migração
-- são marcadas 'legacy_unverified' (diagnóstico legível, sem correção
-- silenciosa). A concessão usa estado 'pending' -> 'granted' + request_id
-- determinístico no histórico: finalizar de novo nunca duplica PT.
-- Diagnóstico do mestre:
--   SELECT * FROM public.player_progression_initial_pt_diagnostic;
ALTER TABLE public.player_progression
  ADD COLUMN IF NOT EXISTS initial_pt_state text NOT NULL DEFAULT 'pending';
ALTER TABLE public.player_progression
  ADD COLUMN IF NOT EXISTS initial_pt_amount integer;
ALTER TABLE public.player_progression
  ADD COLUMN IF NOT EXISTS initial_pt_granted_at timestamptz;
DO $$
BEGIN
  ALTER TABLE public.player_progression
    ADD CONSTRAINT player_progression_initial_pt_state_check
    CHECK (initial_pt_state IN ('pending','granted','legacy_unverified'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Fichas sem linha de progressão (não deveria existir): cria a linha sem
-- inventar saldo; finalizada entra como legada não verificada, rascunho como
-- pendente (recebe na finalização, como qualquer ficha nova).
INSERT INTO public.player_progression(sheet_id, initial_pt_state)
SELECT id, CASE WHEN status = 'draft' THEN 'pending' ELSE 'legacy_unverified' END
FROM public.player_character_sheets
ON CONFLICT (sheet_id) DO NOTHING;

-- Marcação das fichas já finalizadas antes desta migração: saldos intocados.
UPDATE public.player_progression p
SET initial_pt_state = 'legacy_unverified'
FROM public.player_character_sheets s
WHERE s.id = p.sheet_id
  AND s.status <> 'draft'
  AND p.initial_pt_state = 'pending'
  AND p.initial_pt_granted_at IS NULL;

-- Diagnóstico legível das inconsistências legadas (RLS das tabelas vale via
-- security_invoker; o mestre consulta pelo SQL do Supabase).
CREATE OR REPLACE VIEW public.player_progression_initial_pt_diagnostic
WITH (security_invoker = true) AS
SELECT p.sheet_id, s.owner_id, s.status, p.initial_pt_state,
       p.initial_pt_amount, p.initial_pt_granted_at,
       p.pa, p.pt, p.pt_received, p.pt_spent, s.updated_at
FROM public.player_progression p
JOIN public.player_character_sheets s ON s.id = p.sheet_id
WHERE p.initial_pt_state = 'legacy_unverified';
REVOKE ALL ON VIEW public.player_progression_initial_pt_diagnostic FROM public, anon;
GRANT SELECT ON VIEW public.player_progression_initial_pt_diagnostic TO authenticated, service_role;

-- Criação: progressão nasce 'pending' com 0 PT (rascunho não ganha PT).
CREATE OR REPLACE FUNCTION public.initialize_player_progression()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.player_progression(sheet_id, initial_pt_state)
  VALUES (NEW.id, 'pending')
  ON CONFLICT (sheet_id) DO NOTHING;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.initialize_player_progression() FROM public, anon, authenticated;

-- Finalização: concede os PT iniciais uma única vez, na mesma transação da
-- mudança de status, e registra no histórico com anterior/novo e saldos.
CREATE OR REPLACE FUNCTION public.grant_initial_pt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- Espelho de INITIAL_PT (progressionConfig.initialPt) em progression-model.ts.
  amount constant integer := 5;
  prog public.player_progression;
BEGIN
  IF NEW.status = 'draft' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status <> 'draft' THEN RETURN NEW; END IF;
  SELECT * INTO prog FROM public.player_progression
  WHERE sheet_id = NEW.id FOR UPDATE;
  IF prog.sheet_id IS NULL OR prog.initial_pt_state <> 'pending' THEN
    RETURN NEW;
  END IF;
  UPDATE public.player_progression
  SET pt = pt + amount,
      pt_received = pt_received + amount,
      initial_pt_state = 'granted',
      initial_pt_amount = amount,
      initial_pt_granted_at = now(),
      version = version + 1
  WHERE sheet_id = NEW.id;
  INSERT INTO public.player_progression_history(
    sheet_id, request_id, actor_id, kind, reason,
    pa_delta, pt_delta, pa_after, pt_after, details)
  VALUES (
    NEW.id,
    md5(NEW.id::text || ':initial-pt')::uuid,
    NEW.owner_id,
    'initial-pt',
    'PT iniciais liberados após a finalização da criação (livro 10.2)',
    0, amount, prog.pa, prog.pt + amount,
    jsonb_build_object('evolution', jsonb_build_object(
      'version', 1,
      'kind', 'initial-pt',
      'name', 'PT iniciais',
      'label', 'PT iniciais: não liberados (criação) → ' || amount || ' PT',
      'before', 'não liberados (criação)',
      'after', amount || ' PT',
      'beforeValue', 0,
      'afterValue', amount,
      'costPa', 0,
      'costPt', 0,
      'balanceBefore', jsonb_build_object('pa', prog.pa, 'pt', prog.pt),
      'balanceAfter', jsonb_build_object('pa', prog.pa, 'pt', prog.pt + amount)
    )))
  ON CONFLICT (request_id) DO NOTHING;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.grant_initial_pt() FROM public, anon, authenticated;
-- Nome com prefixo zz_: em INSERT, triggers AFTER disparam em ordem
-- alfabética; initialize_player_progression precisa criar a linha antes.
DROP TRIGGER IF EXISTS zz_grant_initial_pt_on_finalize ON public.player_character_sheets;
CREATE TRIGGER zz_grant_initial_pt_on_finalize
AFTER INSERT OR UPDATE OF status ON public.player_character_sheets
FOR EACH ROW EXECUTE FUNCTION public.grant_initial_pt();

-- Histórico de evolução explícito: a RPC passa a aceitar _details (objeto
-- {evolution: {...}} montado em progression-history.ts) e grava-o em
-- player_progression_history.details. Sem _details, mantém o comportamento
-- antigo (details = estado). Registros antigos continuam legíveis.
DROP FUNCTION IF EXISTS public.commit_player_progression(uuid,uuid,integer,integer,uuid,text,text,integer,integer,jsonb,jsonb,jsonb,uuid,boolean);
CREATE OR REPLACE FUNCTION public.commit_player_progression(_actor uuid,_sheet_id uuid,_version integer,_sheet_version integer,_request_id uuid,_kind text,_reason text,_pa_delta integer,_pt_delta integer,_state jsonb,_sheet jsonb,_resources jsonb,_approval_id uuid DEFAULT NULL,_manual boolean DEFAULT NULL,_details jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.player_progression; s public.player_character_sheets; adm boolean;
BEGIN
  SELECT * INTO s FROM public.player_character_sheets WHERE id = _sheet_id FOR UPDATE;
  SELECT * INTO p FROM public.player_progression WHERE sheet_id = _sheet_id FOR UPDATE;
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin' AND expires_at > now()) INTO adm;
  IF s.id IS NULL OR (s.owner_id <> _actor AND NOT adm) THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
  IF EXISTS(SELECT 1 FROM public.player_progression_history WHERE request_id = _request_id) THEN RETURN; END IF;
  IF p.version <> _version OR s.version <> _sheet_version THEN RAISE EXCEPTION 'Ficha alterada. Atualize antes de confirmar.'; END IF;
  IF s.status = 'draft' AND _kind <> 'permission' THEN RAISE EXCEPTION 'Finalize a criação antes de investir.'; END IF;
  IF _kind IN ('credit','remove') AND NOT adm AND NOT p.allow_manual THEN RAISE EXCEPTION 'Crédito manual não autorizado.'; END IF;
  IF _manual IS NOT NULL AND NOT adm THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
  IF s.sheet->>'race' = '13' AND _pa_delta <> 0 THEN RAISE EXCEPTION 'Armas de Ego não usam PA.'; END IF;
  IF p.pa + _pa_delta < 0 OR p.pt + _pt_delta < 0 THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;
  IF _approval_id IS NOT NULL THEN
    IF NOT adm OR NOT EXISTS(SELECT 1 FROM public.player_progression_requests WHERE id = _approval_id AND sheet_id = _sheet_id AND status = 'pending' FOR UPDATE) THEN RAISE EXCEPTION 'Solicitação indisponível.'; END IF;
    UPDATE public.player_progression_requests SET status = 'approved', reviewer_id = _actor WHERE id = _approval_id;
  END IF;
  UPDATE public.player_progression
  SET pa = pa + _pa_delta, pt = pt + _pt_delta,
      pa_received = pa_received + CASE WHEN _kind = 'credit' THEN GREATEST(0,_pa_delta) ELSE 0 END,
      pt_received = pt_received + CASE WHEN _kind = 'credit' THEN GREATEST(0,_pt_delta) ELSE 0 END,
      pa_spent = pa_spent + CASE WHEN _kind NOT IN ('credit','remove','permission') THEN GREATEST(0,-_pa_delta) ELSE 0 END,
      pt_spent = pt_spent + CASE WHEN _kind NOT IN ('credit','remove','permission') THEN GREATEST(0,-_pt_delta) ELSE 0 END,
      state = _state, allow_manual = COALESCE(_manual, allow_manual), version = version + 1
  WHERE sheet_id = _sheet_id;
  PERFORM public.commit_nagan_sheet(_actor,_sheet_id,_sheet_version,_sheet,s.status,_resources);
  INSERT INTO public.player_progression_history(sheet_id,request_id,actor_id,kind,reason,pa_delta,pt_delta,pa_after,pt_after,details)
  VALUES(_sheet_id,_request_id,_actor,_kind,_reason,_pa_delta,_pt_delta,p.pa+_pa_delta,p.pt+_pt_delta,COALESCE(_details,_state));
END; $$;
REVOKE ALL ON FUNCTION public.commit_player_progression(uuid,uuid,integer,integer,uuid,text,text,integer,integer,jsonb,jsonb,jsonb,uuid,boolean,jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_player_progression(uuid,uuid,integer,integer,uuid,text,text,integer,integer,jsonb,jsonb,jsonb,uuid,boolean,jsonb) TO service_role;

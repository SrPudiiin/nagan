-- Rodada moedas + ADM: carteira por ficha (9.17), compra descontando moedas,
-- auditoria do ADM e ações administrativas sobre fichas.
-- Aditiva/idempotente: nenhum dado existente é apagado. O dinheiro derivado
-- da criação das fichas já finalizadas é semeado como 'legacy_unverified'
-- (a confirmar pelo mestre); rascunhos recebem o dinheiro inicial uma única
-- vez na finalização, a partir de sheet.initialCashNr recalculado no servidor.

CREATE TABLE IF NOT EXISTS public.player_wallet (
  sheet_id uuid PRIMARY KEY REFERENCES public.player_character_sheets(id) ON DELETE CASCADE,
  nr integer NOT NULL DEFAULT 0 CHECK (nr >= 0),
  li integer NOT NULL DEFAULT 0 CHECK (li >= 0),
  sl integer NOT NULL DEFAULT 0 CHECK (sl >= 0),
  lu integer NOT NULL DEFAULT 0 CHECK (lu >= 0),
  received_nr bigint NOT NULL DEFAULT 0,
  spent_nr bigint NOT NULL DEFAULT 0,
  initial_state text NOT NULL DEFAULT 'pending' CHECK (initial_state IN ('pending','granted','legacy_unverified')),
  initial_nr integer,
  initial_granted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.player_wallet TO authenticated;
GRANT ALL ON public.player_wallet TO service_role;
ALTER TABLE public.player_wallet ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own or admin wallet" ON public.player_wallet;
CREATE POLICY "own or admin wallet" ON public.player_wallet FOR SELECT TO authenticated
  USING (public.has_player_admin() OR EXISTS (
    SELECT 1 FROM public.player_character_sheets s
    WHERE s.id = sheet_id AND s.owner_id = auth.uid()));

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

-- Materiais (9.4) como modelos compráveis do catálogo, para a instância de
-- material ter FK válida sem inventar modelo fictício.
INSERT INTO public.player_item_catalog(id, legacy_id, name, category, source_section, model, custom)
SELECT m.id, m.legacy_id, m.name, 'Materiais', m.source_section, m.definition, false
FROM public.player_item_materials m
ON CONFLICT (id) DO NOTHING;

-- Linhas de carteira para fichas existentes. Finalizadas: semeia o dinheiro
-- de criação derivado (5 SL + conversão de até 10 SL do orçamento não gasto,
-- calculado da lista legada de 36 itens quando presente) como não verificado.
-- Fichas com compras pelo catálogo novo já trazem initialCashNr no JSON.
INSERT INTO public.player_wallet(sheet_id, nr, li, sl, lu, initial_state, initial_nr, initial_granted_at)
SELECT s.id,
  0, 0,
  CASE WHEN s.status = 'draft' THEN 0
       ELSE COALESCE((s.sheet->>'initialCashNr')::integer / 100, 5) END,
  0,
  CASE WHEN s.status = 'draft' THEN 'pending' ELSE 'legacy_unverified' END,
  CASE WHEN s.status = 'draft' THEN NULL
       ELSE COALESCE((s.sheet->>'initialCashNr')::integer, 500) END,
  CASE WHEN s.status = 'draft' THEN NULL ELSE now() END
FROM public.player_character_sheets s
ON CONFLICT (sheet_id) DO NOTHING;

CREATE OR REPLACE VIEW public.player_wallet_diagnostic
WITH (security_invoker = true) AS
SELECT w.sheet_id, s.owner_id, s.status, w.initial_state, w.initial_nr,
       w.nr, w.li, w.sl, w.lu,
       (w.nr + w.li * 10 + w.sl * 100 + w.lu * 10000) AS total_nr,
       w.received_nr, w.spent_nr, w.updated_at
FROM public.player_wallet w
JOIN public.player_character_sheets s ON s.id = w.sheet_id
WHERE w.initial_state = 'legacy_unverified';
REVOKE ALL ON VIEW public.player_wallet_diagnostic FROM public, anon;
GRANT SELECT ON VIEW public.player_wallet_diagnostic TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.initialize_player_wallet()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.player_wallet(sheet_id, initial_state)
  VALUES (NEW.id, 'pending')
  ON CONFLICT (sheet_id) DO NOTHING;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.initialize_player_wallet() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS initialize_player_wallet ON public.player_character_sheets;
CREATE TRIGGER initialize_player_wallet
AFTER INSERT ON public.player_character_sheets
FOR EACH ROW EXECUTE FUNCTION public.initialize_player_wallet();

-- Dinheiro inicial uma única vez na finalização (9.18): decompõe o NR em
-- moedas canônicas (SL/LI/NR). Sem initialCashNr, concede só os 5 SL base.
CREATE OR REPLACE FUNCTION public.grant_initial_cash()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  w public.player_wallet;
  amount integer;
BEGIN
  IF NEW.status = 'draft' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status <> 'draft' THEN RETURN NEW; END IF;
  INSERT INTO public.player_wallet(sheet_id, initial_state) VALUES (NEW.id, 'pending')
  ON CONFLICT (sheet_id) DO NOTHING;
  SELECT * INTO w FROM public.player_wallet WHERE sheet_id = NEW.id FOR UPDATE;
  IF w.sheet_id IS NULL OR w.initial_state <> 'pending' THEN RETURN NEW; END IF;
  amount := COALESCE((NEW.sheet->>'initialCashNr')::integer, 500);
  IF amount < 0 THEN amount := 0; END IF;
  UPDATE public.player_wallet
  SET lu = lu + amount / 10000,
      sl = sl + (amount % 10000) / 100,
      li = li + (amount % 100) / 10,
      nr = nr + (amount % 10),
      received_nr = received_nr + amount,
      initial_state = 'granted',
      initial_nr = amount,
      initial_granted_at = now(),
      version = version + 1,
      updated_at = now()
  WHERE sheet_id = NEW.id;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.grant_initial_cash() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS zz_grant_initial_cash_on_finalize ON public.player_character_sheets;
CREATE TRIGGER zz_grant_initial_cash_on_finalize
AFTER INSERT OR UPDATE OF status ON public.player_character_sheets
FOR EACH ROW EXECUTE FUNCTION public.grant_initial_cash();

-- Ação de ficha com carteira: mesma transação trava a carteira, rejeita
-- resultado negativo e grava contagens novas + acumuladores. A assinatura
-- antiga permanece para ações sem dinheiro antes desta migração.
CREATE OR REPLACE FUNCTION public.commit_player_sheet_action(
  _actor uuid,_sheet_id uuid,_version integer,_request_id uuid,_kind text,
  _label text,_details jsonb,_sheet jsonb,_combat jsonb,_items jsonb,
  _resources jsonb,_wallet jsonb DEFAULT NULL,_money_delta_nr integer DEFAULT 0)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE s public.player_character_sheets; adm boolean; i jsonb; mid text; w public.player_wallet;
BEGIN
SELECT * INTO s FROM public.player_character_sheets WHERE id=_sheet_id FOR UPDATE;
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF s.id IS NULL OR (s.owner_id<>_actor AND NOT adm) THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
IF EXISTS(SELECT 1 FROM public.player_sheet_actions WHERE id=_request_id AND sheet_id=_sheet_id AND actor_id=_actor) THEN RETURN; END IF;
IF s.version<>_version THEN RAISE EXCEPTION 'Ficha alterada. Atualize antes de confirmar.'; END IF;
IF s.status='draft' THEN RAISE EXCEPTION 'Finalize a criação antes de usar a ficha.'; END IF;
IF _kind='permission' AND NOT adm THEN RAISE EXCEPTION 'Permissão exclusiva do mestre.'; END IF;
IF NOT adm AND COALESCE((s.combat_state->>'allowModifiers')::boolean,false) IS FALSE AND _kind='modifier' THEN RAISE EXCEPTION 'Ajuste não autorizado pelo mestre.'; END IF;
IF _wallet IS NOT NULL OR COALESCE(_money_delta_nr,0) <> 0 THEN
  SELECT * INTO w FROM public.player_wallet WHERE sheet_id=_sheet_id FOR UPDATE;
  IF w.sheet_id IS NULL THEN RAISE EXCEPTION 'Carteira indisponível para esta ficha.'; END IF;
  IF _wallet IS NULL THEN RAISE EXCEPTION 'Contagens da carteira ausentes.'; END IF;
  IF COALESCE((_wallet->>'nr')::integer,-1) < 0 OR COALESCE((_wallet->>'li')::integer,-1) < 0
     OR COALESCE((_wallet->>'sl')::integer,-1) < 0 OR COALESCE((_wallet->>'lu')::integer,-1) < 0 THEN
    RAISE EXCEPTION 'Quantidade de moedas não pode ser negativa.';
  END IF;
  IF (w.nr + w.li*10 + w.sl*100 + w.lu*10000) + COALESCE(_money_delta_nr,0) < 0 THEN
    RAISE EXCEPTION 'Saldo insuficiente na carteira.';
  END IF;
  IF ((_wallet->>'nr')::integer + (_wallet->>'li')::integer*10
      + (_wallet->>'sl')::integer*100 + (_wallet->>'lu')::integer*10000)
     <> (w.nr + w.li*10 + w.sl*100 + w.lu*10000) + COALESCE(_money_delta_nr,0) THEN
    RAISE EXCEPTION 'Carteira divergente do valor da operação.';
  END IF;
END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(_items) j JOIN public.player_item_instances t ON t.id=(j->>'id')::uuid WHERE t.sheet_id<>_sheet_id) THEN RAISE EXCEPTION 'Objeto pertence a outra ficha.'; END IF;
IF EXISTS(SELECT 1 FROM public.player_special_entities e WHERE e.bearer_sheet_id=_sheet_id AND e.item_instance_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.player_item_instances t WHERE t.id=e.item_instance_id) AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_items) j WHERE (j->>'id')::uuid=e.item_instance_id)) THEN RAISE EXCEPTION 'Entidade Aura/Ego vinculada não sai do inventário como item comum; desvínculo é cadastro do mestre.'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(_items) j WHERE COALESCE(j->'profile'->>'entityId','')<>'' AND NOT EXISTS(SELECT 1 FROM public.player_special_entities e WHERE e.id=(j->'profile'->>'entityId')::uuid AND e.item_instance_id=(j->>'id')::uuid AND e.bearer_sheet_id=_sheet_id)) THEN RAISE EXCEPTION 'Instância de entidade sem vínculo válido.'; END IF;
DELETE FROM public.player_item_instances WHERE sheet_id=_sheet_id AND id NOT IN (SELECT (value->>'id')::uuid FROM jsonb_array_elements(_items));
FOR i IN SELECT value FROM jsonb_array_elements(_items) LOOP
mid:=COALESCE((SELECT stable_id FROM public.player_item_id_map WHERE legacy_id=i->>'model_id' AND kind='model'),i->>'model_id');
INSERT INTO public.player_item_catalog(id,legacy_id,name,category,source_section,model,custom) VALUES(mid,'',COALESCE(i->'profile'->>'name','Item legado'),'Legado','legado',i->'profile',COALESCE((i->'profile'->>'custom')::boolean,false)) ON CONFLICT(id) DO NOTHING;
INSERT INTO public.player_item_instances(id,sheet_id,model_id,quality,material,quantity,profile,pv,dur,slot,bound,loaded,notes) VALUES((i->>'id')::uuid,_sheet_id,mid,i->>'quality',i->>'material',(i->>'quantity')::integer,i->'profile',(i->>'pv')::integer,(i->>'dur')::integer,i->>'slot',(i->>'bound')::boolean,(i->>'loaded')::integer,i->>'notes') ON CONFLICT(id) DO UPDATE SET model_id=EXCLUDED.model_id,quality=EXCLUDED.quality,material=EXCLUDED.material,quantity=EXCLUDED.quantity,profile=EXCLUDED.profile,pv=EXCLUDED.pv,dur=EXCLUDED.dur,slot=EXCLUDED.slot,bound=EXCLUDED.bound,loaded=EXCLUDED.loaded,notes=EXCLUDED.notes;
END LOOP;
UPDATE public.player_special_entities e SET pv=t.pv,dur=t.dur,updated_at=now(),version=e.version+1 FROM public.player_item_instances t WHERE e.item_instance_id=t.id AND e.bearer_sheet_id=_sheet_id AND (e.pv<>t.pv OR e.dur<>t.dur);
PERFORM public.commit_nagan_sheet(_actor,_sheet_id,_version,_sheet,s.status,_resources);
UPDATE public.player_character_sheets SET combat_state=_combat WHERE id=_sheet_id;
IF _wallet IS NOT NULL THEN
  UPDATE public.player_wallet
  SET nr=(_wallet->>'nr')::integer, li=(_wallet->>'li')::integer,
      sl=(_wallet->>'sl')::integer, lu=(_wallet->>'lu')::integer,
      received_nr=received_nr + GREATEST(0,COALESCE(_money_delta_nr,0)),
      spent_nr=spent_nr + GREATEST(0,-COALESCE(_money_delta_nr,0)),
      version=version+1, updated_at=now()
  WHERE sheet_id=_sheet_id;
END IF;
INSERT INTO public.player_sheet_actions(id,sheet_id,actor_id,kind,label,details) VALUES(_request_id,_sheet_id,_actor,_kind,_label,_details);
END; $fn$;
REVOKE ALL ON FUNCTION public.commit_player_sheet_action(uuid,uuid,integer,uuid,text,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_player_sheet_action(uuid,uuid,integer,uuid,text,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,integer) TO service_role;

-- ADM: ajuste de PT/PA em qualquer ficha, com auditoria que sobrevive.
CREATE OR REPLACE FUNCTION public.admin_adjust_points(
  _actor uuid,_sheet_id uuid,_version integer,_sheet_version integer,
  _request_id uuid,_reason text,_pa_delta integer,_pt_delta integer,
  _state jsonb,_sheet jsonb,_resources jsonb,_details jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.player_character_sheets; p public.player_progression; adm boolean;
BEGIN
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF NOT adm THEN RAISE EXCEPTION 'Acesso negado: ação exclusiva do administrador.'; END IF;
SELECT * INTO s FROM public.player_character_sheets WHERE id=_sheet_id FOR UPDATE;
SELECT * INTO p FROM public.player_progression WHERE sheet_id=_sheet_id FOR UPDATE;
IF s.id IS NULL OR p.sheet_id IS NULL THEN RAISE EXCEPTION 'Ficha não encontrada.'; END IF;
IF EXISTS(SELECT 1 FROM public.player_progression_history WHERE request_id=_request_id) THEN RETURN; END IF;
IF p.version<>_version OR s.version<>_sheet_version THEN RAISE EXCEPTION 'Ficha alterada. Atualize antes de confirmar.'; END IF;
IF s.sheet->>'race'='13' AND _pa_delta<>0 THEN RAISE EXCEPTION 'Armas de Ego não usam PA.'; END IF;
IF p.pa+_pa_delta<0 OR p.pt+_pt_delta<0 THEN RAISE EXCEPTION 'Saldo de pontos não pode ficar negativo.'; END IF;
UPDATE public.player_progression
SET pa=pa+_pa_delta, pt=pt+_pt_delta,
    pa_received=pa_received+GREATEST(0,_pa_delta),
    pt_received=pt_received+GREATEST(0,_pt_delta),
    state=_state, version=version+1
WHERE sheet_id=_sheet_id;
PERFORM public.commit_nagan_sheet(_actor,_sheet_id,_sheet_version,_sheet,s.status,_resources);
INSERT INTO public.player_progression_history(sheet_id,request_id,actor_id,kind,reason,pa_delta,pt_delta,pa_after,pt_after,details)
VALUES(_sheet_id,_request_id,_actor,'admin-adjust',_reason,_pa_delta,_pt_delta,p.pa+_pa_delta,p.pt+_pt_delta,COALESCE(_details,_state));
INSERT INTO public.player_admin_audit(sheet_id,sheet_name,actor_id,action,reason,details)
VALUES(_sheet_id,COALESCE(s.sheet->'identity'->>'name',''),_actor,'adjust-points',_reason,
  jsonb_build_object('paDelta',_pa_delta,'ptDelta',_pt_delta,
    'paBefore',p.pa,'ptBefore',p.pt,'paAfter',p.pa+_pa_delta,'ptAfter',p.pt+_pt_delta));
END; $$;
REVOKE ALL ON FUNCTION public.admin_adjust_points(uuid,uuid,integer,integer,uuid,text,integer,integer,jsonb,jsonb,jsonb,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_points(uuid,uuid,integer,integer,uuid,text,integer,integer,jsonb,jsonb,jsonb,jsonb) TO service_role;

-- ADM: atributos permanentes sem gastar PA/PT, com anterior→novo auditado.
CREATE OR REPLACE FUNCTION public.admin_set_attributes(
  _actor uuid,_sheet_id uuid,_sheet_version integer,_reason text,
  _before jsonb,_after jsonb,_sheet jsonb,_resources jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.player_character_sheets; adm boolean; k text;
BEGIN
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF NOT adm THEN RAISE EXCEPTION 'Acesso negado: ação exclusiva do administrador.'; END IF;
SELECT * INTO s FROM public.player_character_sheets WHERE id=_sheet_id FOR UPDATE;
IF s.id IS NULL THEN RAISE EXCEPTION 'Ficha não encontrada.'; END IF;
IF s.version<>_sheet_version THEN RAISE EXCEPTION 'Ficha alterada. Atualize antes de confirmar.'; END IF;
IF s.sheet->>'race'='13' THEN RAISE EXCEPTION 'Arma de Ego não possui atributos convencionais.'; END IF;
FOREACH k IN ARRAY ARRAY['FOR','AGI','VIG','INT','ESP','COR'] LOOP
  IF COALESCE((_after->>k)::integer,-1) < 0 OR COALESCE((_after->>k)::integer,99) > 20 THEN
    RAISE EXCEPTION 'Teto do sistema: atributos entre 0 e 20.';
  END IF;
END LOOP;
PERFORM public.commit_nagan_sheet(_actor,_sheet_id,_sheet_version,_sheet,s.status,_resources);
INSERT INTO public.player_admin_audit(sheet_id,sheet_name,actor_id,action,reason,details)
VALUES(_sheet_id,COALESCE(s.sheet->'identity'->>'name',''),_actor,'set-attributes',_reason,
  jsonb_build_object('before',_before,'after',_after));
END; $$;
REVOKE ALL ON FUNCTION public.admin_set_attributes(uuid,uuid,integer,text,jsonb,jsonb,jsonb,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_attributes(uuid,uuid,integer,text,jsonb,jsonb,jsonb,jsonb) TO service_role;

-- ADM: exclusão forte e atômica. Auditoria gravada na mesma transação e sem
-- FK para a ficha, portanto sobrevive. Ranking do registro é removido (não
-- fica órfão); party/instâncias/progressão/carteira/históricos caem em
-- cascata; entidades Aura/Ego sobrevivem sem portador (ON DELETE SET NULL).
CREATE OR REPLACE FUNCTION public.admin_delete_sheet(
  _actor uuid,_sheet_id uuid,_confirm_name text,_reason text)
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
VALUES(_sheet_id,sheet_name,_actor,'delete-sheet',_reason,
  jsonb_build_object('ownerId',s.owner_id,'status',s.status,'recordId',s.record_id));
IF s.record_id IS NOT NULL THEN
  DELETE FROM public.player_ranking WHERE record_id = s.record_id;
  DELETE FROM public.player_records WHERE id = s.record_id;
ELSE
  DELETE FROM public.player_character_sheets WHERE id = _sheet_id;
END IF;
END; $$;
REVOKE ALL ON FUNCTION public.admin_delete_sheet(uuid,uuid,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_sheet(uuid,uuid,text,text) TO service_role;

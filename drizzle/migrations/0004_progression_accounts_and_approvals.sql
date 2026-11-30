CREATE TABLE public.player_progression (sheet_id uuid PRIMARY KEY REFERENCES public.player_character_sheets(id) ON DELETE CASCADE, pa integer NOT NULL DEFAULT 0 CHECK(pa>=0),pt integer NOT NULL DEFAULT 0 CHECK(pt>=0),pa_received integer NOT NULL DEFAULT 0,pt_received integer NOT NULL DEFAULT 0,pa_spent integer NOT NULL DEFAULT 0,pt_spent integer NOT NULL DEFAULT 0,allow_manual boolean NOT NULL DEFAULT false,state jsonb NOT NULL DEFAULT '{}',version integer NOT NULL DEFAULT 0);
GRANT SELECT ON public.player_progression TO authenticated; GRANT ALL ON public.player_progression TO service_role; ALTER TABLE public.player_progression ENABLE ROW LEVEL SECURITY;
CREATE POLICY "visible progression" ON public.player_progression FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.player_character_sheets s WHERE s.id=sheet_id));
CREATE TABLE public.player_progression_history (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sheet_id uuid NOT NULL REFERENCES public.player_character_sheets(id) ON DELETE CASCADE,request_id uuid NOT NULL UNIQUE,actor_id uuid NOT NULL,kind text NOT NULL,reason text NOT NULL,pa_delta integer NOT NULL,pt_delta integer NOT NULL,pa_after integer NOT NULL,pt_after integer NOT NULL,details jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.player_progression_history TO authenticated; GRANT ALL ON public.player_progression_history TO service_role; ALTER TABLE public.player_progression_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own progression history" ON public.player_progression_history FOR SELECT TO authenticated USING(public.has_player_admin() OR EXISTS(SELECT 1 FROM public.player_character_sheets s WHERE s.id=sheet_id AND s.owner_id=auth.uid()));
CREATE TABLE public.player_progression_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sheet_id uuid NOT NULL REFERENCES public.player_character_sheets(id) ON DELETE CASCADE,owner_id uuid NOT NULL,payload jsonb NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),reviewer_id uuid,review_note text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.player_progression_requests TO authenticated; GRANT ALL ON public.player_progression_requests TO service_role; ALTER TABLE public.player_progression_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own requests or master" ON public.player_progression_requests FOR SELECT TO authenticated USING(owner_id=auth.uid() OR public.has_player_admin());
INSERT INTO public.player_progression(sheet_id,pt,pt_received) SELECT id,5,5 FROM public.player_character_sheets;
CREATE FUNCTION public.initialize_player_progression() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN INSERT INTO public.player_progression(sheet_id) VALUES(NEW.id); RETURN NEW; END; $$;
REVOKE ALL ON FUNCTION public.initialize_player_progression() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER initialize_player_progression AFTER INSERT ON public.player_character_sheets FOR EACH ROW EXECUTE FUNCTION public.initialize_player_progression();
CREATE FUNCTION public.commit_player_progression(_actor uuid,_sheet_id uuid,_version integer,_sheet_version integer,_request_id uuid,_kind text,_reason text,_pa_delta integer,_pt_delta integer,_state jsonb,_sheet jsonb,_resources jsonb,_approval_id uuid DEFAULT NULL,_manual boolean DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.player_progression;s public.player_character_sheets; adm boolean; BEGIN
SELECT * INTO s FROM public.player_character_sheets WHERE id=_sheet_id FOR UPDATE;
SELECT * INTO p FROM public.player_progression WHERE sheet_id=_sheet_id FOR UPDATE;
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF s.id IS NULL OR (s.owner_id<>_actor AND NOT adm) THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
IF EXISTS(SELECT 1 FROM public.player_progression_history WHERE request_id=_request_id) THEN RETURN; END IF;
IF p.version<>_version OR s.version<>_sheet_version THEN RAISE EXCEPTION 'Ficha alterada. Atualize antes de confirmar.'; END IF;
IF s.status='draft' AND _kind<>'permission' THEN RAISE EXCEPTION 'Finalize a criação antes de investir.'; END IF;
IF _kind IN ('credit','remove') AND NOT adm AND NOT p.allow_manual THEN RAISE EXCEPTION 'Crédito manual não autorizado.'; END IF;
IF _manual IS NOT NULL AND NOT adm THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
IF s.sheet->>'race'='13' AND _pa_delta<>0 THEN RAISE EXCEPTION 'Armas de Ego não usam PA.'; END IF;
IF p.pa+_pa_delta<0 OR p.pt+_pt_delta<0 THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;
IF _approval_id IS NOT NULL THEN
 IF NOT adm OR NOT EXISTS(SELECT 1 FROM public.player_progression_requests WHERE id=_approval_id AND sheet_id=_sheet_id AND status='pending' FOR UPDATE) THEN RAISE EXCEPTION 'Solicitação indisponível.'; END IF;
 UPDATE public.player_progression_requests SET status='approved',reviewer_id=_actor WHERE id=_approval_id;
END IF;
UPDATE public.player_progression SET pa=pa+_pa_delta,pt=pt+_pt_delta,pa_received=pa_received+CASE WHEN _kind='credit' THEN GREATEST(0,_pa_delta) ELSE 0 END,pt_received=pt_received+CASE WHEN _kind='credit' THEN GREATEST(0,_pt_delta) ELSE 0 END,pa_spent=pa_spent+CASE WHEN _kind NOT IN ('credit','remove','permission') THEN GREATEST(0,-_pa_delta) ELSE 0 END,pt_spent=pt_spent+CASE WHEN _kind NOT IN ('credit','remove','permission') THEN GREATEST(0,-_pt_delta) ELSE 0 END,state=_state,allow_manual=COALESCE(_manual,allow_manual),version=version+1 WHERE sheet_id=_sheet_id;
PERFORM public.commit_nagan_sheet(_actor,_sheet_id,_sheet_version,_sheet,s.status,_resources);
INSERT INTO public.player_progression_history(sheet_id,request_id,actor_id,kind,reason,pa_delta,pt_delta,pa_after,pt_after,details) VALUES(_sheet_id,_request_id,_actor,_kind,_reason,_pa_delta,_pt_delta,p.pa+_pa_delta,p.pt+_pt_delta,_state);
END; $$;
REVOKE ALL ON FUNCTION public.commit_player_progression(uuid,uuid,integer,integer,uuid,text,text,integer,integer,jsonb,jsonb,jsonb,uuid,boolean) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.commit_player_progression(uuid,uuid,integer,integer,uuid,text,text,integer,integer,jsonb,jsonb,jsonb,uuid,boolean) TO service_role;
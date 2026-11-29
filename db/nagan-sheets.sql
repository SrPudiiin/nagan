CREATE TABLE public.player_character_sheets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_id uuid UNIQUE REFERENCES public.player_records(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL, status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','archived')),
 sheet jsonb NOT NULL DEFAULT '{}'::jsonb, version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.player_character_sheets TO authenticated;
GRANT ALL ON public.player_character_sheets TO service_role;
ALTER TABLE public.player_character_sheets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own or visible active sheets" ON public.player_character_sheets FOR SELECT TO authenticated USING(owner_id=auth.uid() OR public.has_player_admin() OR (status='active' AND EXISTS(SELECT 1 FROM public.player_records r WHERE r.id=record_id AND r.visibility='public')));
CREATE TABLE public.player_character_sheet_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sheet_id uuid NOT NULL REFERENCES public.player_character_sheets(id) ON DELETE CASCADE,
 version integer NOT NULL, actor_id uuid NOT NULL, sheet jsonb NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(sheet_id,version)
);
GRANT SELECT ON public.player_character_sheet_history TO authenticated;
GRANT ALL ON public.player_character_sheet_history TO service_role;
ALTER TABLE public.player_character_sheet_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own sheet history or admin" ON public.player_character_sheet_history FOR SELECT TO authenticated USING(public.has_player_admin() OR EXISTS(SELECT 1 FROM public.player_character_sheets s WHERE s.id=sheet_id AND s.owner_id=auth.uid()));
CREATE POLICY "read own character records" ON public.player_records FOR SELECT TO authenticated USING(kind='character' AND owner_id=auth.uid());
CREATE FUNCTION public.commit_nagan_sheet(_actor uuid, _id uuid, _expected_version integer, _sheet jsonb, _status text, _resources jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.player_character_sheets; rid uuid; result uuid; admin_ok boolean;
BEGIN
 SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO admin_ok;
 IF _status NOT IN ('draft','active','archived') THEN RAISE EXCEPTION 'Invalid status'; END IF;
 IF _id IS NOT NULL THEN
  SELECT * INTO s FROM public.player_character_sheets WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR (s.owner_id<>_actor AND NOT admin_ok) THEN RAISE EXCEPTION 'Access denied'; END IF;
  IF s.version<>_expected_version THEN RAISE EXCEPTION 'Version conflict'; END IF;
  IF s.status<>'draft' AND _status='draft' THEN RAISE EXCEPTION 'Cannot return active sheet to draft'; END IF;
  rid:=s.record_id;
 ELSE
  s.owner_id:=_actor; s.version:=0;
 END IF;
 IF _status IN ('active','archived') AND rid IS NULL THEN
  INSERT INTO public.player_records(kind,name,owner_id,visibility) VALUES('character',_sheet->'identity'->>'name',s.owner_id,CASE WHEN _status='active' THEN 'public' ELSE 'hidden' END) RETURNING id INTO rid;
 END IF;
 IF rid IS NOT NULL THEN
  UPDATE public.player_records SET name=_sheet->'identity'->>'name', description=COALESCE(_sheet->'identity'->>'story',''), category=COALESCE(_resources->>'raceName',''),
   hp_max=(_resources->>'pv')::integer, hp_current=(_resources->>'pvCurrent')::integer,
   mana_max=(_resources->>'pk')::integer, mana_current=(_resources->>'pkCurrent')::integer,
   karma=(_resources->>'pk')::integer,
   visibility=CASE WHEN _status='archived' THEN 'hidden' WHEN s.status='archived' OR s.record_id IS NULL THEN 'public' ELSE visibility END
  WHERE id=rid;
 END IF;
 IF _id IS NULL THEN
  INSERT INTO public.player_character_sheets(record_id,owner_id,status,sheet) VALUES(rid,_actor,_status,_sheet) RETURNING id INTO result;
 ELSE
  UPDATE public.player_character_sheets SET record_id=rid,status=_status,sheet=_sheet,version=version+1,updated_at=now() WHERE id=_id RETURNING id INTO result;
 END IF;
 INSERT INTO public.player_character_sheet_history(sheet_id,version,actor_id,sheet,status) SELECT id,version,_actor,sheet,status FROM public.player_character_sheets WHERE id=result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.commit_nagan_sheet(uuid,uuid,integer,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_nagan_sheet(uuid,uuid,integer,jsonb,text,jsonb) TO service_role;
CREATE FUNCTION public.delete_nagan_sheet(_actor uuid,_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE s public.player_character_sheets; BEGIN
 SELECT * INTO s FROM public.player_character_sheets WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR (s.owner_id<>_actor AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now())) THEN RAISE EXCEPTION 'Access denied'; END IF;
 IF s.record_id IS NOT NULL THEN DELETE FROM public.player_records WHERE id=s.record_id; ELSE DELETE FROM public.player_character_sheets WHERE id=_id; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.delete_nagan_sheet(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.delete_nagan_sheet(uuid,uuid) TO service_role;

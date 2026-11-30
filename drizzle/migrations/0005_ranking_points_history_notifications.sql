CREATE TABLE public.player_ranking (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),record_id uuid UNIQUE REFERENCES public.player_records(id) ON DELETE SET NULL,name text NOT NULL,title text NOT NULL DEFAULT '',portrait text NOT NULL DEFAULT '',race text NOT NULL DEFAULT '',class_name text NOT NULL DEFAULT '',continent text NOT NULL DEFAULT '',description text NOT NULL DEFAULT '',pr integer NOT NULL DEFAULT 0 CHECK(pr>=0),recognized boolean NOT NULL DEFAULT false,unranker boolean NOT NULL DEFAULT false,listed boolean NOT NULL DEFAULT true,status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','dead','missing','retired')),position integer,recent_change integer NOT NULL DEFAULT 0,registration bigint GENERATED ALWAYS AS IDENTITY,created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.player_ranking TO authenticated; GRANT ALL ON public.player_ranking TO service_role; ALTER TABLE public.player_ranking ENABLE ROW LEVEL SECURITY;
CREATE POLICY "visible ranking participants" ON public.player_ranking FOR SELECT TO authenticated USING(public.has_player_admin() OR ((record_id IS NULL OR EXISTS(SELECT 1 FROM public.player_records r WHERE r.id=record_id AND r.visibility='public')) AND (listed OR unranker)) OR EXISTS(SELECT 1 FROM public.player_records r WHERE r.id=record_id AND r.owner_id=auth.uid()));
CREATE TABLE public.player_ranking_events (id uuid PRIMARY KEY,actor_id uuid NOT NULL,name text NOT NULL,description text NOT NULL DEFAULT '',result text NOT NULL DEFAULT '',evaluation jsonb NOT NULL DEFAULT '[]',undo_of uuid UNIQUE REFERENCES public.player_ranking_events(id),created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.player_ranking_events TO authenticated; GRANT ALL ON public.player_ranking_events TO service_role; ALTER TABLE public.player_ranking_events ENABLE ROW LEVEL SECURITY; CREATE POLICY "master events" ON public.player_ranking_events FOR SELECT TO authenticated USING(public.has_player_admin());
CREATE TABLE public.player_ranking_history (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),participant_id uuid NOT NULL REFERENCES public.player_ranking(id),event_id uuid NOT NULL REFERENCES public.player_ranking_events(id),actor_id uuid NOT NULL,pr_before integer NOT NULL,pr_after integer NOT NULL,position_before integer,position_after integer,title_before text NOT NULL,title_after text NOT NULL,reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.player_ranking_history TO authenticated; GRANT ALL ON public.player_ranking_history TO service_role; ALTER TABLE public.player_ranking_history ENABLE ROW LEVEL SECURITY; CREATE POLICY "visible participant history" ON public.player_ranking_history FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.player_ranking r WHERE r.id=participant_id));
CREATE TABLE public.player_ranking_notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,history_id uuid NOT NULL REFERENCES public.player_ranking_history(id),read_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,UPDATE(read_at) ON public.player_ranking_notifications TO authenticated; GRANT ALL ON public.player_ranking_notifications TO service_role; ALTER TABLE public.player_ranking_notifications ENABLE ROW LEVEL SECURITY; CREATE POLICY "own ranking notifications" ON public.player_ranking_notifications FOR SELECT TO authenticated USING(user_id=auth.uid()); CREATE POLICY "mark own notifications" ON public.player_ranking_notifications FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE FUNCTION public.ranking_title(_recognized boolean,_unranker boolean,_position integer) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT CASE WHEN _unranker THEN 'Unranker' WHEN NOT _recognized THEN 'Aventureiro' WHEN _position=1 THEN 'Rank 1' WHEN _position<=10 THEN 'High Ranker' WHEN _position<=100 THEN 'Ranker' ELSE 'Player' END $$;
GRANT EXECUTE ON FUNCTION public.ranking_title(boolean,boolean,integer) TO authenticated,service_role;
CREATE FUNCTION public.commit_player_ranking(_actor uuid,_event_id uuid,_name text,_description text,_result text,_changes jsonb,_undo_of uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item jsonb;rid uuid;old jsonb;snap jsonb;rowp public.player_ranking;prevpr integer;prevpos integer;prevtitle text;hid uuid;targetpr integer;BEGIN
IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) THEN RAISE EXCEPTION 'Sessão administrativa bloqueada ou expirada.'; END IF;
PERFORM pg_advisory_xact_lock(742319);
IF EXISTS(SELECT 1 FROM public.player_ranking_events WHERE id=_event_id) THEN RETURN; END IF;
IF _undo_of IS NOT NULL AND EXISTS(SELECT 1 FROM public.player_ranking_events WHERE undo_of=_undo_of) THEN RAISE EXCEPTION 'Movimentação já estornada.'; END IF;
SELECT COALESCE(jsonb_object_agg(id::text,to_jsonb(r)),'{}') INTO snap FROM public.player_ranking r;
INSERT INTO public.player_ranking_events(id,actor_id,name,description,result,evaluation,undo_of) VALUES(_event_id,_actor,_name,_description,_result,_changes,_undo_of);
IF _undo_of IS NOT NULL THEN
 FOR item IN SELECT jsonb_build_object('id',participant_id,'delta',pr_before-pr_after,'reason','Estorno: '||_name) FROM public.player_ranking_history WHERE event_id=_undo_of AND pr_before<>pr_after LOOP
  UPDATE public.player_ranking SET pr=GREATEST(0,pr+(item->>'delta')::integer) WHERE id=(item->>'id')::uuid;
 END LOOP;
ELSE
 FOR item IN SELECT value FROM jsonb_array_elements(_changes) LOOP
  IF item ? 'id' AND item->>'id' IS NOT NULL THEN rid:=(item->>'id')::uuid; IF NOT EXISTS(SELECT 1 FROM public.player_ranking WHERE id=rid) THEN RAISE EXCEPTION 'Participante não encontrado.'; END IF;
  ELSE
   INSERT INTO public.player_ranking(name,record_id) VALUES(item->>'name',NULLIF(item->>'record_id','')::uuid) RETURNING id INTO rid;
  END IF;
  IF item ? 'pr' THEN targetpr:=(item->>'pr')::integer; UPDATE public.player_ranking SET pr=GREATEST(0,targetpr) WHERE id=rid; END IF;
  IF item ? 'delta' THEN UPDATE public.player_ranking SET pr=GREATEST(0,pr+(item->>'delta')::integer) WHERE id=rid; END IF;
  UPDATE public.player_ranking SET name=COALESCE(item->>'name',name),title=COALESCE(item->>'title',title),portrait=COALESCE(item->>'portrait',portrait),race=COALESCE(item->>'race',race),class_name=COALESCE(item->>'class_name',class_name),continent=COALESCE(item->>'continent',continent),description=COALESCE(item->>'description',description),recognized=COALESCE((item->>'recognized')::boolean,recognized),unranker=COALESCE((item->>'unranker')::boolean,unranker),listed=COALESCE((item->>'listed')::boolean,listed),status=COALESCE(item->>'status',status) WHERE id=rid;
 END LOOP;
END IF;
WITH ordering AS (SELECT r.id,row_number() OVER(ORDER BY r.pr DESC,r.position ASC NULLS LAST,r.registration ASC)::integer AS pos FROM public.player_ranking r WHERE r.listed AND r.recognized AND NOT r.unranker AND (r.record_id IS NULL OR EXISTS(SELECT 1 FROM public.player_records p WHERE p.id=r.record_id AND p.visibility='public')))
UPDATE public.player_ranking r SET position=o.pos FROM ordering o WHERE r.id=o.id;
UPDATE public.player_ranking r SET position=NULL WHERE NOT(listed AND recognized AND NOT unranker) OR (record_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.player_records p WHERE p.id=record_id AND p.visibility='public'));
FOR rowp IN SELECT * FROM public.player_ranking LOOP
 old:=snap->rowp.id::text;prevpr:=COALESCE((old->>'pr')::integer,0);prevpos:=(old->>'position')::integer;prevtitle:=CASE WHEN old IS NULL THEN 'Aventureiro' ELSE public.ranking_title((old->>'recognized')::boolean,(old->>'unranker')::boolean,prevpos) END;
 IF old IS NULL OR prevpr<>rowp.pr OR prevpos IS DISTINCT FROM rowp.position OR prevtitle<>public.ranking_title(rowp.recognized,rowp.unranker,rowp.position) THEN
 UPDATE public.player_ranking SET recent_change=CASE WHEN prevpos IS NOT NULL AND rowp.position IS NOT NULL THEN prevpos-rowp.position ELSE 0 END WHERE id=rowp.id;
 INSERT INTO public.player_ranking_history(participant_id,event_id,actor_id,pr_before,pr_after,position_before,position_after,title_before,title_after,reason) VALUES(rowp.id,_event_id,_actor,prevpr,rowp.pr,prevpos,rowp.position,prevtitle,public.ranking_title(rowp.recognized,rowp.unranker,rowp.position),COALESCE((SELECT v->>'reason' FROM jsonb_array_elements(_changes) v WHERE v->>'id'=rowp.id::text LIMIT 1),_name)) RETURNING id INTO hid;
 INSERT INTO public.player_ranking_notifications(user_id,history_id) SELECT owner_id,hid FROM public.player_records WHERE id=rowp.record_id AND owner_id IS NOT NULL;
 END IF;
END LOOP;END; $$;
REVOKE ALL ON FUNCTION public.commit_player_ranking(uuid,uuid,text,text,text,jsonb,uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.commit_player_ranking(uuid,uuid,text,text,text,jsonb,uuid) TO service_role;
COMMENT ON COLUMN public.player_records.manual_rank IS 'DEPRECATED: ranking position is derived exclusively from player_ranking.pr.';
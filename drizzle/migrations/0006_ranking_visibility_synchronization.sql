CREATE FUNCTION public.sync_player_ranking_visibility() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE snap jsonb;r public.player_ranking;old jsonb;event_id uuid;actor uuid;hid uuid;before_title text;BEGIN
IF TG_OP='UPDATE' AND OLD.visibility=NEW.visibility AND OLD.name=NEW.name AND OLD.category=NEW.category THEN RETURN NEW; END IF;
IF NOT EXISTS(SELECT 1 FROM public.player_ranking WHERE record_id=OLD.id) THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
PERFORM pg_advisory_xact_lock(742319);
SELECT COALESCE(jsonb_object_agg(id::text,to_jsonb(p)),'{}') INTO snap FROM public.player_ranking p;
actor:=COALESCE(auth.uid(),OLD.owner_id,'00000000-0000-0000-0000-000000000000'::uuid);
event_id:=gen_random_uuid();
IF TG_OP='DELETE' THEN UPDATE public.player_ranking SET listed=false,unranker=false,position=NULL WHERE record_id=OLD.id;
ELSE UPDATE public.player_ranking SET name=NEW.name,race=NEW.category WHERE record_id=NEW.id; END IF;
WITH ordering AS (SELECT p.id,row_number() OVER(ORDER BY p.pr DESC,p.position ASC NULLS LAST,p.registration)::integer AS pos FROM public.player_ranking p WHERE p.listed AND p.recognized AND NOT p.unranker AND (p.record_id IS NULL OR (p.record_id<>OLD.id AND EXISTS(SELECT 1 FROM public.player_records q WHERE q.id=p.record_id AND q.visibility='public')) OR (TG_OP='UPDATE' AND p.record_id=OLD.id AND NEW.visibility='public')))
UPDATE public.player_ranking p SET position=o.pos FROM ordering o WHERE p.id=o.id;
UPDATE public.player_ranking p SET position=NULL WHERE NOT(p.listed AND p.recognized AND NOT p.unranker) OR (p.record_id=OLD.id AND (TG_OP='DELETE' OR NEW.visibility='hidden')) OR (p.record_id IS NOT NULL AND p.record_id<>OLD.id AND NOT EXISTS(SELECT 1 FROM public.player_records q WHERE q.id=p.record_id AND q.visibility='public'));
INSERT INTO public.player_ranking_events(id,actor_id,name,description) VALUES(event_id,actor,CASE WHEN TG_OP='DELETE' THEN 'Ficha excluída do mundo' WHEN NEW.visibility='hidden' THEN 'Ficha ocultada ou arquivada' ELSE 'Ficha restaurada ou atualizada' END,OLD.name);
FOR r IN SELECT * FROM public.player_ranking LOOP
old:=snap->r.id::text;before_title:=public.ranking_title((old->>'recognized')::boolean,(old->>'unranker')::boolean,(old->>'position')::integer);
IF (old->>'position')::integer IS DISTINCT FROM r.position OR before_title<>public.ranking_title(r.recognized,r.unranker,r.position) THEN
UPDATE public.player_ranking SET recent_change=CASE WHEN old->>'position' IS NOT NULL AND r.position IS NOT NULL THEN (old->>'position')::integer-r.position ELSE 0 END WHERE id=r.id;
INSERT INTO public.player_ranking_history(participant_id,event_id,actor_id,pr_before,pr_after,position_before,position_after,title_before,title_after,reason) VALUES(r.id,event_id,actor,r.pr,r.pr,(old->>'position')::integer,r.position,before_title,public.ranking_title(r.recognized,r.unranker,r.position),'Reorganização por visibilidade de ficha') RETURNING id INTO hid;
INSERT INTO public.player_ranking_notifications(user_id,history_id) SELECT owner_id,hid FROM public.player_records WHERE id=r.record_id AND owner_id IS NOT NULL;
END IF;END LOOP;
IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;END; $$;
REVOKE ALL ON FUNCTION public.sync_player_ranking_visibility() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sync_player_ranking_visibility BEFORE UPDATE OF visibility,name,category OR DELETE ON public.player_records FOR EACH ROW EXECUTE FUNCTION public.sync_player_ranking_visibility();
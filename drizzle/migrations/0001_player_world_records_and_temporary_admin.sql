CREATE TABLE public.user_roles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 role text NOT NULL DEFAULT 'admin' CHECK (role = 'admin'), expires_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own temporary role" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE FUNCTION public.has_player_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role='admin' AND expires_at > now()); $$;
REVOKE ALL ON FUNCTION public.has_player_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_player_admin() TO authenticated, service_role;
CREATE TABLE public.player_admin_attempts (user_id uuid PRIMARY KEY, attempts integer NOT NULL DEFAULT 0, window_started timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.player_admin_attempts TO service_role;
ALTER TABLE public.player_admin_attempts ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.consume_player_admin_attempt(_user_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ DECLARE n integer; BEGIN INSERT INTO public.player_admin_attempts(user_id,attempts,window_started) VALUES (_user_id,1,now()) ON CONFLICT(user_id) DO UPDATE SET attempts = CASE WHEN player_admin_attempts.window_started < now() - interval '15 minutes' THEN 1 ELSE player_admin_attempts.attempts + 1 END, window_started = CASE WHEN player_admin_attempts.window_started < now() - interval '15 minutes' THEN now() ELSE player_admin_attempts.window_started END RETURNING attempts INTO n; RETURN n <= 5; END; $$;
REVOKE ALL ON FUNCTION public.consume_player_admin_attempt(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_player_admin_attempt(uuid) TO service_role;
CREATE TABLE public.player_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('character','creature','mission','floor','party')),
 name text NOT NULL CHECK(length(trim(name)) > 0), description text NOT NULL DEFAULT '', visibility text NOT NULL DEFAULT 'hidden' CHECK(visibility IN ('public','hidden')),
 owner_id uuid, hp_current integer NOT NULL DEFAULT 0 CHECK(hp_current >= 0), hp_max integer NOT NULL DEFAULT 0 CHECK(hp_max >= hp_current),
 mana_current integer NOT NULL DEFAULT 0 CHECK(mana_current >= 0), mana_max integer NOT NULL DEFAULT 0 CHECK(mana_max >= mana_current),
 karma integer NOT NULL DEFAULT 0, category text NOT NULL DEFAULT '', rewards text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'available',
 floor_number integer CHECK(floor_number > 0), additional_info text NOT NULL DEFAULT '', manual_rank integer CHECK(manual_rank > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.player_records TO authenticated;
GRANT ALL ON public.player_records TO service_role;
ALTER TABLE public.player_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read public or admin records" ON public.player_records FOR SELECT TO authenticated USING (visibility='public' OR public.has_player_admin());
CREATE POLICY "admin creates records or player creates party" ON public.player_records FOR INSERT TO authenticated WITH CHECK (public.has_player_admin() OR (kind='party' AND owner_id=auth.uid() AND visibility='public'));
CREATE POLICY "admin updates or owner updates public party" ON public.player_records FOR UPDATE TO authenticated USING (public.has_player_admin() OR (kind='party' AND owner_id=auth.uid() AND visibility='public')) WITH CHECK (public.has_player_admin() OR (kind='party' AND owner_id=auth.uid() AND visibility='public'));
CREATE POLICY "admin deletes or owner deletes public party" ON public.player_records FOR DELETE TO authenticated USING (public.has_player_admin() OR (kind='party' AND owner_id=auth.uid() AND visibility='public'));
CREATE INDEX player_records_kind_visibility ON public.player_records(kind,visibility);
CREATE UNIQUE INDEX player_floor_number_unique ON public.player_records(floor_number) WHERE kind='floor';
CREATE TABLE public.player_party_members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), party_id uuid NOT NULL REFERENCES public.player_records(id) ON DELETE CASCADE,
 character_id uuid NOT NULL REFERENCES public.player_records(id) ON DELETE CASCADE, UNIQUE(party_id,character_id)
);
GRANT SELECT,INSERT,DELETE ON public.player_party_members TO authenticated;
GRANT ALL ON public.player_party_members TO service_role;
ALTER TABLE public.player_party_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read visible party members" ON public.player_party_members FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.player_records WHERE id=party_id) AND EXISTS(SELECT 1 FROM public.player_records WHERE id=character_id));
CREATE POLICY "manage own party members insert" ON public.player_party_members FOR INSERT TO authenticated WITH CHECK (public.has_player_admin() OR (EXISTS(SELECT 1 FROM public.player_records WHERE id=party_id AND kind='party' AND owner_id=auth.uid() AND visibility='public') AND EXISTS(SELECT 1 FROM public.player_records WHERE id=character_id AND kind='character' AND visibility='public')));
CREATE POLICY "manage own party members delete" ON public.player_party_members FOR DELETE TO authenticated USING (public.has_player_admin() OR EXISTS(SELECT 1 FROM public.player_records WHERE id=party_id AND kind='party' AND owner_id=auth.uid() AND visibility='public'));
CREATE FUNCTION public.validate_player_party_member() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.player_records WHERE id=NEW.party_id AND kind='party') OR NOT EXISTS(SELECT 1 FROM public.player_records WHERE id=NEW.character_id AND kind='character') THEN RAISE EXCEPTION 'Invalid party or character reference'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER validate_player_party_member BEFORE INSERT OR UPDATE ON public.player_party_members FOR EACH ROW EXECUTE FUNCTION public.validate_player_party_member();
CREATE FUNCTION public.prevent_player_kind_change() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN IF NEW.kind <> OLD.kind THEN RAISE EXCEPTION 'Record kind cannot change'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER prevent_player_kind_change BEFORE UPDATE ON public.player_records FOR EACH ROW EXECUTE FUNCTION public.prevent_player_kind_change();
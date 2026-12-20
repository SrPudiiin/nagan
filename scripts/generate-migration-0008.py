"""Gera a migração 0008 (Fase 4) a partir do bundle normalizado.

Reproduzível: python3 scripts/normalize-catalog-ids.py <normalizado.json>
               python3 scripts/generate-migration-0008.py
Escreve drizzle/migrations/0008_catalog_stable_ids_and_quality.sql, a entrada
no meta/_journal.json e meta/0008_snapshot.json (mesmo padrão vazio das
anteriores: drizzle/schema.ts é intencionalmente vazio e os snapshots não
têm tabelas; o SQL é a fonte do schema).
"""
import json
import uuid

BUNDLE = "src/lib/nagan/equipment-catalog.json"
MIGRATION = "drizzle/migrations/0008_catalog_stable_ids_and_quality.sql"
JOURNAL = "drizzle/migrations/meta/_journal.json"
SNAPSHOT = "drizzle/migrations/meta/0008_snapshot.json"
TAG = "0008_catalog_stable_ids_and_quality"


def chunks(rows, size=100):
    for start in range(0, len(rows), size):
        yield rows[start:start + size]


def jsonb(rows):
    text = json.dumps(rows, ensure_ascii=False)
    assert "$nagan$" not in text
    return f"$nagan${text}$nagan$::jsonb"


def main():
    bundle = json.load(open(BUNDLE, encoding="utf-8"))
    models, equipment = bundle["models"], bundle["properties"]
    strengthening, materials = bundle["strengtheningProperties"], bundle["materials"]
    assert (len(models), len(equipment), len(strengthening), len(materials)) == (494, 54, 10, 21)

    id_map = (
        [{"legacy_id": m["legacyId"], "stable_id": m["id"], "kind": "model"} for m in models]
        + [{"legacy_id": p["legacyId"], "stable_id": p["id"], "kind": "property"}
           for p in equipment + strengthening]
        + [{"legacy_id": m["legacyId"], "stable_id": m["id"], "kind": "material"}
           for m in materials]
    )
    assert len({r["legacy_id"] for r in id_map}) == len(id_map) == 579

    sql = ["""-- Fase 4 (Frente B): IDs estáveis do catálogo, qualidade e materiais.
-- Aditiva e idempotente: pode rodar de novo sem erro e sem apagar dados.
-- Instâncias antigas são remapeadas (model_id antigo -> estável) preservando
-- id, snapshot de perfil, PV/DUR, slot e vínculo. Snapshots antigos com ID
-- antigo continuam legíveis no app via idMap do bundle.
-- Riscos: CHECKs numéricos saneiam por clamp conservador (quantity>=1,
-- pv/dur/loaded>=0); qualidade/slot entram NOT VALID e a validação é tentada
-- sem abortar se houver dado legado sujo (novas escritas já são barradas).
-- model_id desconhecido (item legado/customizado) ganha linha 'Legado' no
-- catálogo a partir do snapshot da instância, para a FK não apagar nada.
CREATE TABLE IF NOT EXISTS public.player_item_id_map (legacy_id text PRIMARY KEY, stable_id text NOT NULL, kind text NOT NULL CHECK (kind IN ('model','property','material')), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.player_item_id_map TO authenticated;
GRANT ALL ON public.player_item_id_map TO service_role;
ALTER TABLE public.player_item_id_map ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "signed in id map" ON public.player_item_id_map;
CREATE POLICY "signed in id map" ON public.player_item_id_map FOR SELECT TO authenticated USING (true);
CREATE INDEX IF NOT EXISTS player_item_id_map_stable_idx ON public.player_item_id_map(stable_id);
CREATE TABLE IF NOT EXISTS public.player_item_materials (id text PRIMARY KEY, legacy_id text NOT NULL DEFAULT '', name text NOT NULL, tier text NOT NULL CHECK (tier IN ('convencional','mágico','lendário')), source_section text NOT NULL DEFAULT '9.4', definition jsonb NOT NULL);
GRANT SELECT ON public.player_item_materials TO authenticated;
GRANT ALL ON public.player_item_materials TO service_role;
ALTER TABLE public.player_item_materials ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "signed in materials" ON public.player_item_materials;
CREATE POLICY "signed in materials" ON public.player_item_materials FOR SELECT TO authenticated USING (true);
ALTER TABLE public.player_item_catalog ADD COLUMN IF NOT EXISTS legacy_id text NOT NULL DEFAULT '';
ALTER TABLE public.player_item_properties ADD COLUMN IF NOT EXISTS legacy_id text NOT NULL DEFAULT '';
ALTER TABLE public.player_item_properties ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'equipamento';
"""]

    for rows in chunks(id_map):
        sql.append(
            "INSERT INTO public.player_item_id_map(legacy_id,stable_id,kind) "
            "SELECT j->>'legacy_id',j->>'stable_id',j->>'kind' "
            f"FROM jsonb_array_elements({jsonb(rows)}) j "
            "ON CONFLICT(legacy_id) DO UPDATE SET stable_id=EXCLUDED.stable_id,kind=EXCLUDED.kind;")

    # Catálogo/propriedades: renomeia a linha antiga para o ID estável quando
    # ela ainda é a única (sem duplicar nem apagar); o seed abaixo atualiza.
    sql.append("""UPDATE public.player_item_catalog c SET legacy_id=c.id WHERE c.legacy_id='';
UPDATE public.player_item_catalog c SET id=m.stable_id FROM public.player_item_id_map m WHERE m.kind='model' AND c.id=m.legacy_id AND NOT EXISTS (SELECT 1 FROM public.player_item_catalog x WHERE x.id=m.stable_id);
UPDATE public.player_item_properties p SET legacy_id=p.id WHERE p.legacy_id='';
UPDATE public.player_item_properties p SET id=m.stable_id FROM public.player_item_id_map m WHERE m.kind='property' AND p.id=m.legacy_id AND NOT EXISTS (SELECT 1 FROM public.player_item_properties x WHERE x.id=m.stable_id);""")

    for rows in chunks(models):
        sql.append(
            "INSERT INTO public.player_item_catalog(id,legacy_id,name,category,source_section,model) "
            "SELECT j->>'id',j->>'legacyId',j->>'name',j->>'category',j->>'section',j "
            f"FROM jsonb_array_elements({jsonb(rows)}) j "
            "ON CONFLICT(id) DO UPDATE SET legacy_id=EXCLUDED.legacy_id,name=EXCLUDED.name,"
            "category=EXCLUDED.category,source_section=EXCLUDED.source_section,model=EXCLUDED.model;")
    for rows in chunks(equipment + strengthening):
        sql.append(
            "INSERT INTO public.player_item_properties(id,legacy_id,kind,name,description,source_section,definition) "
            "SELECT j->>'id',j->>'legacyId',j->>'kind',j->>'name',j->>'description',j->>'section',j "
            f"FROM jsonb_array_elements({jsonb(rows)}) j "
            "ON CONFLICT(id) DO UPDATE SET legacy_id=EXCLUDED.legacy_id,kind=EXCLUDED.kind,"
            "name=EXCLUDED.name,description=EXCLUDED.description,"
            "source_section=EXCLUDED.source_section,definition=EXCLUDED.definition;")
    sql.append(
        "INSERT INTO public.player_item_materials(id,legacy_id,name,tier,source_section,definition) "
        "SELECT j->>'id',j->>'legacyId',j->>'name',j->>'tier',j->>'section',j "
        f"FROM jsonb_array_elements({jsonb(materials)}) j "
        "ON CONFLICT(id) DO UPDATE SET legacy_id=EXCLUDED.legacy_id,name=EXCLUDED.name,"
        "tier=EXCLUDED.tier,source_section=EXCLUDED.source_section,definition=EXCLUDED.definition;")

    sql.append("""-- Remapeamento das instâncias existentes (snapshot intocado).
UPDATE public.player_item_instances i SET model_id=m.stable_id FROM public.player_item_id_map m WHERE m.kind='model' AND i.model_id=m.legacy_id;
-- Saneamento conservador antes dos CHECKs (nunca apaga linha).
UPDATE public.player_item_instances SET quantity=GREATEST(1,quantity),pv=GREATEST(0,pv),dur=GREATEST(0,dur),loaded=GREATEST(0,loaded) WHERE quantity<1 OR pv<0 OR dur<0 OR loaded<0;
-- FK sem perda: modelo desconhecido vira linha legada a partir do snapshot.
INSERT INTO public.player_item_catalog(id,legacy_id,name,category,source_section,model) SELECT DISTINCT i.model_id,'',COALESCE(i.profile->>'name','Item legado'),'Legado','legado',i.profile FROM public.player_item_instances i WHERE NOT EXISTS (SELECT 1 FROM public.player_item_catalog c WHERE c.id=i.model_id) ON CONFLICT(id) DO NOTHING;
CREATE INDEX IF NOT EXISTS player_item_instances_model_idx ON public.player_item_instances(model_id);
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='player_item_instances_model_fk') THEN
  ALTER TABLE public.player_item_instances ADD CONSTRAINT player_item_instances_model_fk FOREIGN KEY (model_id) REFERENCES public.player_item_catalog(id);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='player_item_instances_quantity_check') THEN
  ALTER TABLE public.player_item_instances ADD CONSTRAINT player_item_instances_quantity_check CHECK (quantity>=1);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='player_item_instances_integrity_check') THEN
  ALTER TABLE public.player_item_instances ADD CONSTRAINT player_item_instances_integrity_check CHECK (pv>=0 AND dur>=0 AND loaded>=0);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='player_item_instances_quality_check') THEN
  ALTER TABLE public.player_item_instances ADD CONSTRAINT player_item_instances_quality_check CHECK (quality IN ('Mundana','Ferro','Mágica','Aura','Ego')) NOT VALID;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='player_item_instances_slot_check') THEN
  ALTER TABLE public.player_item_instances ADD CONSTRAINT player_item_instances_slot_check CHECK (slot IN ('','Armadura','Mão direita','Mão esquerda','Cabeça','Pescoço','Costas','Pulsos','Cintura','Anel esquerdo','Anel direito','Pés','Ferramenta')) NOT VALID;
 END IF;
END $$;
DO $$ BEGIN
 BEGIN ALTER TABLE public.player_item_instances VALIDATE CONSTRAINT player_item_instances_quality_check;
 EXCEPTION WHEN others THEN RAISE NOTICE 'quality_check segue NOT VALID: dado legado fora do enum'; END;
 BEGIN ALTER TABLE public.player_item_instances VALIDATE CONSTRAINT player_item_instances_slot_check;
 EXCEPTION WHEN others THEN RAISE NOTICE 'slot_check segue NOT VALID: dado legado fora dos slots'; END;
END $$;
-- RPC atômica: resolve ID antigo, registra modelo desconhecido como legado
-- (item do Mestre futuro não quebra a FK) e atualiza model_id no upsert.
CREATE OR REPLACE FUNCTION public.commit_player_sheet_action(_actor uuid,_sheet_id uuid,_version integer,_request_id uuid,_kind text,_label text,_details jsonb,_sheet jsonb,_combat jsonb,_items jsonb,_resources jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE s public.player_character_sheets; adm boolean; i jsonb; mid text; BEGIN
SELECT * INTO s FROM public.player_character_sheets WHERE id=_sheet_id FOR UPDATE;
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF s.id IS NULL OR (s.owner_id<>_actor AND NOT adm) THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
IF EXISTS(SELECT 1 FROM public.player_sheet_actions WHERE id=_request_id AND sheet_id=_sheet_id AND actor_id=_actor) THEN RETURN; END IF;
IF s.version<>_version THEN RAISE EXCEPTION 'Ficha alterada. Atualize antes de confirmar.'; END IF;
IF s.status='draft' THEN RAISE EXCEPTION 'Finalize a criação antes de usar a ficha.'; END IF;
IF _kind='permission' AND NOT adm THEN RAISE EXCEPTION 'Permissão exclusiva do mestre.'; END IF;
IF NOT adm AND COALESCE((s.combat_state->>'allowModifiers')::boolean,false) IS FALSE AND _kind='modifier' THEN RAISE EXCEPTION 'Ajuste não autorizado pelo mestre.'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(_items) j JOIN public.player_item_instances t ON t.id=(j->>'id')::uuid WHERE t.sheet_id<>_sheet_id) THEN RAISE EXCEPTION 'Objeto pertence a outra ficha.'; END IF;
DELETE FROM public.player_item_instances WHERE sheet_id=_sheet_id AND id NOT IN (SELECT (value->>'id')::uuid FROM jsonb_array_elements(_items));
FOR i IN SELECT value FROM jsonb_array_elements(_items) LOOP
mid:=COALESCE((SELECT stable_id FROM public.player_item_id_map WHERE legacy_id=i->>'model_id' AND kind='model'),i->>'model_id');
INSERT INTO public.player_item_catalog(id,legacy_id,name,category,source_section,model) VALUES(mid,'',COALESCE(i->'profile'->>'name','Item legado'),'Legado','legado',i->'profile') ON CONFLICT(id) DO NOTHING;
INSERT INTO public.player_item_instances(id,sheet_id,model_id,quality,material,quantity,profile,pv,dur,slot,bound,loaded,notes) VALUES((i->>'id')::uuid,_sheet_id,mid,i->>'quality',i->>'material',(i->>'quantity')::integer,i->'profile',(i->>'pv')::integer,(i->>'dur')::integer,i->>'slot',(i->>'bound')::boolean,(i->>'loaded')::integer,i->>'notes') ON CONFLICT(id) DO UPDATE SET model_id=EXCLUDED.model_id,quality=EXCLUDED.quality,material=EXCLUDED.material,quantity=EXCLUDED.quantity,profile=EXCLUDED.profile,pv=EXCLUDED.pv,dur=EXCLUDED.dur,slot=EXCLUDED.slot,bound=EXCLUDED.bound,loaded=EXCLUDED.loaded,notes=EXCLUDED.notes;
END LOOP;
PERFORM public.commit_nagan_sheet(_actor,_sheet_id,_version,_sheet,s.status,_resources);
UPDATE public.player_character_sheets SET combat_state=_combat WHERE id=_sheet_id;
INSERT INTO public.player_sheet_actions(id,sheet_id,actor_id,kind,label,details) VALUES(_request_id,_sheet_id,_actor,_kind,_label,_details);
END; $fn$;
REVOKE ALL ON FUNCTION public.commit_player_sheet_action(uuid,uuid,integer,uuid,text,text,jsonb,jsonb,jsonb,jsonb,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_player_sheet_action(uuid,uuid,integer,uuid,text,text,jsonb,jsonb,jsonb,jsonb,jsonb) TO service_role;
""")

    with open(MIGRATION, "w", encoding="utf-8") as fh:
        fh.write("\n".join(sql) + "\n")

    journal = json.load(open(JOURNAL, encoding="utf-8"))
    if not any(e["tag"] == TAG for e in journal["entries"]):
        last = journal["entries"][-1]
        journal["entries"].append({
            "idx": last["idx"] + 1, "version": "7",
            "when": last["when"] + 1, "tag": TAG, "breakpoints": True,
        })
        with open(JOURNAL, "w", encoding="utf-8") as fh:
            json.dump(journal, fh, indent=2)
            fh.write("\n")

    prev = json.load(open("drizzle/migrations/meta/0007_snapshot.json", encoding="utf-8"))
    snapshot = dict(prev)
    snapshot["prevId"] = prev["id"]
    snapshot["id"] = str(uuid.uuid5(uuid.NAMESPACE_URL, TAG))
    with open(SNAPSHOT, "w", encoding="utf-8") as fh:
        json.dump(snapshot, fh, indent=2)
        fh.write("\n")
    print(MIGRATION, "id_map", len(id_map))


if __name__ == "__main__":
    main()

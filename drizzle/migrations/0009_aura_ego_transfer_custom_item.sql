-- Fase 5 (Frente C): entidades especiais Aura (9.10) e Ego (9.11),
-- transferência de item entre personagens e item personalizado do Mestre.
-- Aditiva e idempotente: pode rodar de novo sem erro e sem apagar dados.
-- Aura/Ego são seres conscientes cadastrados pelo mestre: a entidade guarda
-- identidade/personalidade/memórias/objetivos, forma, estágio, Propriedade de
-- Aura/Poder Intrínseco e a integridade ÚNICA (compartilhada entre formas e
-- preservada ao trocar de portador). Quando vinculada, uma instância espelho
-- vive no inventário do portador para ataque/Aparar/Defesa Total/desgaste
-- usarem as regras existentes; a RPC de ação sincroniza PV/DUR de volta para
-- a entidade e impede a instância de sair como item comum.
-- Escrita só via RPC service-only após verificação de admin/dono no servidor
-- (e repetida dentro das RPCs). Leitura segue a visibilidade da ficha
-- portadora; entidade sem portador só é visível ao mestre.
ALTER TABLE public.player_item_catalog ADD COLUMN IF NOT EXISTS custom boolean NOT NULL DEFAULT false;
ALTER TABLE public.player_item_catalog ADD COLUMN IF NOT EXISTS created_by uuid;
CREATE TABLE IF NOT EXISTS public.player_special_entities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK (kind IN ('aura','ego')),
 name text NOT NULL,
 identity text NOT NULL DEFAULT '',
 personality text NOT NULL DEFAULT '',
 memories text NOT NULL DEFAULT '',
 goals text NOT NULL DEFAULT '',
 weapon_form text NOT NULL DEFAULT '',
 human_form text NOT NULL DEFAULT '',
 heritage text NOT NULL DEFAULT '',
 intrinsic_power text NOT NULL DEFAULT '',
 class_name text NOT NULL DEFAULT '',
 stage text CHECK (stage IN ('I','II','III')),
 current_form text NOT NULL DEFAULT 'arma' CHECK (current_form IN ('arma','humana')),
 aura_property jsonb,
 base_model_id text NOT NULL DEFAULT '',
 material text NOT NULL DEFAULT '',
 composition_effects integer NOT NULL DEFAULT 0 CHECK (composition_effects>=0),
 base_profile jsonb NOT NULL,
 profile jsonb NOT NULL,
 pv integer NOT NULL DEFAULT 0 CHECK (pv>=0),
 dur integer NOT NULL DEFAULT 0 CHECK (dur>=0),
 bearer_sheet_id uuid REFERENCES public.player_character_sheets(id) ON DELETE SET NULL,
 item_instance_id uuid UNIQUE REFERENCES public.player_item_instances(id) ON DELETE SET NULL,
 resources jsonb NOT NULL DEFAULT '{}'::jsonb,
 notes text NOT NULL DEFAULT '',
 creation_request_id uuid UNIQUE,
 created_by uuid,
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((kind='ego' AND stage IS NOT NULL AND aura_property IS NULL)
     OR (kind='aura' AND stage IS NULL AND aura_property IS NOT NULL AND current_form='arma'))
);
GRANT SELECT ON public.player_special_entities TO authenticated;
GRANT ALL ON public.player_special_entities TO service_role;
ALTER TABLE public.player_special_entities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "visible bearer special entities" ON public.player_special_entities;
CREATE POLICY "visible bearer special entities" ON public.player_special_entities FOR SELECT TO authenticated
 USING (public.has_player_admin() OR (bearer_sheet_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.player_character_sheets s WHERE s.id=bearer_sheet_id)));
CREATE INDEX IF NOT EXISTS player_special_entities_bearer_idx ON public.player_special_entities(bearer_sheet_id);
CREATE INDEX IF NOT EXISTS player_special_entities_kind_idx ON public.player_special_entities(kind);

-- Cadastro/vínculo/desvínculo/estágio/forma/descanso/integridade da entidade.
-- Só mestre (admin temporário vigente). Bump de versão+histerórico da(s)
-- ficha(s) afetada(s) invalida clientes com inventário desatualizado, pois a
-- RPC de ação reescreve as instâncias da ficha a cada ação.
CREATE OR REPLACE FUNCTION public.commit_special_entity(_actor uuid,_request_id uuid,_expected_version integer,_entity jsonb,_instance jsonb,_remove_instance_id uuid,_label text,_details jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE adm boolean; e public.player_special_entities; eid uuid; old_bearer uuid; new_bearer uuid; sheet_row public.player_character_sheets; affected uuid; action_id uuid;
BEGIN
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF NOT adm THEN RAISE EXCEPTION 'Cadastro de Aura/Ego é exclusivo do mestre.'; END IF;
eid:=(_entity->>'id')::uuid;
SELECT * INTO e FROM public.player_special_entities WHERE creation_request_id=_request_id;
IF e.id IS NOT NULL THEN RETURN e.id; END IF;
SELECT * INTO e FROM public.player_special_entities WHERE id=eid FOR UPDATE;
IF e.id IS NOT NULL AND e.version<>_expected_version THEN RAISE EXCEPTION 'Entidade alterada. Atualize antes de confirmar.'; END IF;
old_bearer:=e.bearer_sheet_id;
new_bearer:=NULLIF(_entity->>'bearer_sheet_id','')::uuid;
IF new_bearer IS NOT NULL THEN
 SELECT * INTO sheet_row FROM public.player_character_sheets WHERE id=new_bearer FOR UPDATE;
 IF sheet_row.id IS NULL OR sheet_row.status<>'active' THEN RAISE EXCEPTION 'Portador deve ser personagem ativo.'; END IF;
END IF;
IF _instance IS NOT NULL THEN
 INSERT INTO public.player_item_catalog(id,legacy_id,name,category,source_section,model,custom,created_by)
 VALUES(_instance->>'model_id','',COALESCE(_instance->'profile'->>'name',_entity->>'name'),
  CASE WHEN _entity->>'kind'='aura' THEN 'Aura' ELSE 'Ego' END,
  CASE WHEN _entity->>'kind'='aura' THEN '9.10' ELSE '9.11' END,
  _instance->'profile',true,_actor)
 ON CONFLICT(id) DO NOTHING;
END IF;
INSERT INTO public.player_special_entities(id,kind,name,identity,personality,memories,goals,weapon_form,human_form,heritage,intrinsic_power,class_name,stage,current_form,aura_property,base_model_id,material,composition_effects,base_profile,profile,pv,dur,bearer_sheet_id,item_instance_id,resources,notes,creation_request_id,created_by,version)
VALUES(eid,_entity->>'kind',_entity->>'name',COALESCE(_entity->>'identity',''),COALESCE(_entity->>'personality',''),COALESCE(_entity->>'memories',''),COALESCE(_entity->>'goals',''),COALESCE(_entity->>'weapon_form',''),COALESCE(_entity->>'human_form',''),COALESCE(_entity->>'heritage',''),COALESCE(_entity->>'intrinsic_power',''),COALESCE(_entity->>'class_name',''),NULLIF(_entity->>'stage',''),COALESCE(NULLIF(_entity->>'current_form',''),'arma'),_entity->'aura_property',COALESCE(_entity->>'base_model_id',''),COALESCE(_entity->>'material',''),COALESCE((_entity->>'composition_effects')::integer,0),_entity->'base_profile',_entity->'profile',(_entity->>'pv')::integer,(_entity->>'dur')::integer,new_bearer,NULL,COALESCE(_entity->'resources','{}'::jsonb),COALESCE(_entity->>'notes',''),_request_id,_actor,1)
ON CONFLICT(id) DO UPDATE SET kind=EXCLUDED.kind,name=EXCLUDED.name,identity=EXCLUDED.identity,personality=EXCLUDED.personality,memories=EXCLUDED.memories,goals=EXCLUDED.goals,weapon_form=EXCLUDED.weapon_form,human_form=EXCLUDED.human_form,heritage=EXCLUDED.heritage,intrinsic_power=EXCLUDED.intrinsic_power,class_name=EXCLUDED.class_name,stage=EXCLUDED.stage,current_form=EXCLUDED.current_form,aura_property=EXCLUDED.aura_property,base_model_id=EXCLUDED.base_model_id,material=EXCLUDED.material,composition_effects=EXCLUDED.composition_effects,base_profile=EXCLUDED.base_profile,profile=EXCLUDED.profile,pv=EXCLUDED.pv,dur=EXCLUDED.dur,bearer_sheet_id=EXCLUDED.bearer_sheet_id,item_instance_id=NULL,resources=EXCLUDED.resources,notes=EXCLUDED.notes,version=public.player_special_entities.version+1,updated_at=now();
IF _remove_instance_id IS NOT NULL THEN
 DELETE FROM public.player_item_instances WHERE id=_remove_instance_id;
END IF;
IF _instance IS NOT NULL THEN
 INSERT INTO public.player_item_instances(id,sheet_id,model_id,quality,material,quantity,profile,pv,dur,slot,bound,loaded,notes)
 VALUES((_instance->>'id')::uuid,new_bearer,_instance->>'model_id',_instance->>'quality',COALESCE(_instance->>'material',''),1,_instance->'profile',(_instance->>'pv')::integer,(_instance->>'dur')::integer,'',false,0,COALESCE(_instance->>'notes',''))
 ON CONFLICT(id) DO UPDATE SET sheet_id=EXCLUDED.sheet_id,model_id=EXCLUDED.model_id,quality=EXCLUDED.quality,material=EXCLUDED.material,quantity=1,profile=EXCLUDED.profile,pv=EXCLUDED.pv,dur=EXCLUDED.dur,
  slot=CASE WHEN public.player_item_instances.sheet_id<>EXCLUDED.sheet_id THEN '' ELSE public.player_item_instances.slot END,
  bound=CASE WHEN public.player_item_instances.sheet_id<>EXCLUDED.sheet_id THEN false ELSE public.player_item_instances.bound END,
  notes=EXCLUDED.notes;
END IF;
UPDATE public.player_special_entities SET item_instance_id=NULLIF(_entity->>'item_instance_id','')::uuid WHERE id=eid;
-- Fichas afetadas: novo portador e, se mudou/saiu, o portador anterior.
FOR affected IN SELECT DISTINCT x FROM unnest(ARRAY[new_bearer,old_bearer]) AS x WHERE x IS NOT NULL LOOP
 UPDATE public.player_character_sheets SET version=version+1,updated_at=now() WHERE id=affected;
 INSERT INTO public.player_character_sheet_history(sheet_id,version,actor_id,sheet,status)
  SELECT id,version,_actor,sheet,status FROM public.player_character_sheets WHERE id=affected;
 action_id:=CASE WHEN affected=new_bearer THEN _request_id ELSE md5(_request_id::text||':former-bearer')::uuid END;
 INSERT INTO public.player_sheet_actions(id,sheet_id,actor_id,kind,label,details)
 VALUES(action_id,affected,_actor,'special-entity',_label,_details)
 ON CONFLICT(id) DO NOTHING;
END LOOP;
RETURN eid;
END; $fn$;
REVOKE ALL ON FUNCTION public.commit_special_entity(uuid,uuid,integer,jsonb,jsonb,uuid,text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_special_entity(uuid,uuid,integer,jsonb,jsonb,uuid,text,jsonb) TO service_role;

-- Transferência atômica entre personagens: preserva instância/integridade/
-- propriedades/qualidade/material; equipado/vinculado chega desequipado e
-- desvinculado; pilha parcial divide sem duplicar; históricos dos dois lados.
CREATE OR REPLACE FUNCTION public.commit_item_transfer(_actor uuid,_request_id uuid,_request_id_dest uuid,_origin_sheet_id uuid,_origin_version integer,_dest_sheet_id uuid,_item_id uuid,_quantity integer,_new_item_id uuid,_origin_sheet jsonb,_origin_combat jsonb,_origin_resources jsonb,_label_out text,_details_out jsonb,_label_in text,_details_in jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE adm boolean; origin public.player_character_sheets; dest public.player_character_sheets; item public.player_item_instances;
BEGIN
IF _origin_sheet_id=_dest_sheet_id THEN RAISE EXCEPTION 'Destino deve ser outro personagem.'; END IF;
PERFORM 1 FROM public.player_character_sheets WHERE id IN (_origin_sheet_id,_dest_sheet_id) ORDER BY id FOR UPDATE;
SELECT * INTO origin FROM public.player_character_sheets WHERE id=_origin_sheet_id;
SELECT * INTO dest FROM public.player_character_sheets WHERE id=_dest_sheet_id;
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF origin.id IS NULL OR (origin.owner_id<>_actor AND NOT adm) THEN RAISE EXCEPTION 'Transferência exige dono da ficha de origem ou mestre.'; END IF;
IF dest.id IS NULL OR dest.status<>'active' THEN RAISE EXCEPTION 'Destino deve ser personagem ativo.'; END IF;
IF EXISTS(SELECT 1 FROM public.player_sheet_actions WHERE id=_request_id AND sheet_id=_origin_sheet_id AND actor_id=_actor) THEN RETURN; END IF;
IF origin.version<>_origin_version THEN RAISE EXCEPTION 'Ficha alterada. Atualize antes de confirmar.'; END IF;
IF origin.status='draft' THEN RAISE EXCEPTION 'Finalize a criação antes de transferir.'; END IF;
SELECT * INTO item FROM public.player_item_instances WHERE id=_item_id FOR UPDATE;
IF item.id IS NULL OR item.sheet_id<>_origin_sheet_id THEN RAISE EXCEPTION 'Item não pertence à ficha de origem.'; END IF;
IF item.quality IN ('Aura','Ego') OR EXISTS(SELECT 1 FROM public.player_special_entities e WHERE e.item_instance_id=_item_id) THEN
 RAISE EXCEPTION 'Aura/Ego não transferem como item comum: vínculo e troca de portador são cadastro do mestre.';
END IF;
IF _quantity<1 OR _quantity>item.quantity THEN RAISE EXCEPTION 'Quantidade inválida para a pilha.'; END IF;
IF _quantity=item.quantity THEN
 UPDATE public.player_item_instances SET sheet_id=_dest_sheet_id,slot='',bound=false WHERE id=_item_id;
ELSE
 UPDATE public.player_item_instances SET quantity=quantity-_quantity WHERE id=_item_id;
 INSERT INTO public.player_item_instances(id,sheet_id,model_id,quality,material,quantity,profile,pv,dur,slot,bound,loaded,notes)
 VALUES(_new_item_id,_dest_sheet_id,item.model_id,item.quality,item.material,_quantity,item.profile,item.pv,item.dur,'',false,0,item.notes);
END IF;
PERFORM public.commit_nagan_sheet(_actor,_origin_sheet_id,_origin_version,_origin_sheet,origin.status,_origin_resources);
UPDATE public.player_character_sheets SET combat_state=_origin_combat WHERE id=_origin_sheet_id;
UPDATE public.player_character_sheets SET version=version+1,updated_at=now() WHERE id=_dest_sheet_id;
INSERT INTO public.player_character_sheet_history(sheet_id,version,actor_id,sheet,status)
 SELECT id,version,_actor,sheet,status FROM public.player_character_sheets WHERE id=_dest_sheet_id;
INSERT INTO public.player_sheet_actions(id,sheet_id,actor_id,kind,label,details) VALUES(_request_id,_origin_sheet_id,_actor,'transfer-out',_label_out,_details_out);
INSERT INTO public.player_sheet_actions(id,sheet_id,actor_id,kind,label,details) VALUES(_request_id_dest,_dest_sheet_id,_actor,'transfer-in',_label_in,_details_in);
END; $fn$;
REVOKE ALL ON FUNCTION public.commit_item_transfer(uuid,uuid,uuid,uuid,integer,uuid,uuid,integer,uuid,jsonb,jsonb,jsonb,text,jsonb,text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_item_transfer(uuid,uuid,uuid,uuid,integer,uuid,uuid,integer,uuid,jsonb,jsonb,jsonb,text,jsonb,text,jsonb) TO service_role;

-- Item personalizado do Mestre: modelo customizado registrado no catálogo
-- (custom=true, FK da 0008 íntegra) e entrega opcional a um personagem.
-- Sem entrega, fica registrado para entrega posterior pelo mestre; nunca
-- aparece no catálogo/loja do jogador (o bundle do app não o contém).
CREATE OR REPLACE FUNCTION public.commit_custom_item(_actor uuid,_request_id uuid,_model jsonb,_instances jsonb,_sheet_id uuid,_label text,_details jsonb) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE adm boolean; sheet_row public.player_character_sheets; i jsonb; existing_custom boolean;
BEGIN
SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_actor AND role='admin' AND expires_at>now()) INTO adm;
IF NOT adm THEN RAISE EXCEPTION 'Item personalizado é exclusivo do mestre.'; END IF;
IF EXISTS(SELECT 1 FROM public.player_sheet_actions WHERE id=_request_id AND actor_id=_actor) THEN RETURN _model->>'id'; END IF;
SELECT custom INTO existing_custom FROM public.player_item_catalog WHERE id=_model->>'id';
IF existing_custom IS NOT NULL AND NOT existing_custom THEN RAISE EXCEPTION 'Modelo do catálogo oficial não pode ser sobrescrito como item do Mestre.'; END IF;
INSERT INTO public.player_item_catalog(id,legacy_id,name,category,source_section,model,custom,created_by)
VALUES(_model->>'id','',_model->>'name',_model->>'category','personalizado',_model,true,_actor)
ON CONFLICT(id) DO NOTHING;
IF _sheet_id IS NOT NULL THEN
 SELECT * INTO sheet_row FROM public.player_character_sheets WHERE id=_sheet_id FOR UPDATE;
 IF sheet_row.id IS NULL OR sheet_row.status<>'active' THEN RAISE EXCEPTION 'Entrega exige personagem ativo.'; END IF;
 FOR i IN SELECT value FROM jsonb_array_elements(COALESCE(_instances,'[]'::jsonb)) LOOP
  INSERT INTO public.player_item_instances(id,sheet_id,model_id,quality,material,quantity,profile,pv,dur,slot,bound,loaded,notes)
  VALUES((i->>'id')::uuid,_sheet_id,i->>'model_id',i->>'quality',COALESCE(i->>'material',''),(i->>'quantity')::integer,i->'profile',(i->>'pv')::integer,(i->>'dur')::integer,'',false,0,COALESCE(i->>'notes',''))
  ON CONFLICT(id) DO NOTHING;
 END LOOP;
 UPDATE public.player_character_sheets SET version=version+1,updated_at=now() WHERE id=_sheet_id;
 INSERT INTO public.player_character_sheet_history(sheet_id,version,actor_id,sheet,status)
  SELECT id,version,_actor,sheet,status FROM public.player_character_sheets WHERE id=_sheet_id;
 INSERT INTO public.player_sheet_actions(id,sheet_id,actor_id,kind,label,details)
 VALUES(_request_id,_sheet_id,_actor,'custom-item',_label,_details)
 ON CONFLICT(id) DO NOTHING;
END IF;
RETURN _model->>'id';
END; $fn$;
REVOKE ALL ON FUNCTION public.commit_custom_item(uuid,uuid,jsonb,jsonb,uuid,text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_custom_item(uuid,uuid,jsonb,jsonb,uuid,text,jsonb) TO service_role;

-- RPC de ação (0008) + guardas/sincronização de entidade: instância de
-- Aura/Ego vinculada não sai do inventário como item comum, instância com
-- entityId forjado é recusada e PV/DUR da instância sincronizam a entidade.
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
INSERT INTO public.player_sheet_actions(id,sheet_id,actor_id,kind,label,details) VALUES(_request_id,_sheet_id,_actor,_kind,_label,_details);
END; $fn$;
REVOKE ALL ON FUNCTION public.commit_player_sheet_action(uuid,uuid,integer,uuid,text,text,jsonb,jsonb,jsonb,jsonb,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_player_sheet_action(uuid,uuid,integer,uuid,text,text,jsonb,jsonb,jsonb,jsonb,jsonb) TO service_role;

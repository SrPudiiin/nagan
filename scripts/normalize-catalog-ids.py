"""Normaliza os IDs do bundle para os IDs estáveis do livro v0.19 (Fase 4).

Uso (a partir da raiz do repo):
    python3 scripts/import-equipment.py <livro.docx>   # gera o bundle bruto
    python3 scripts/normalize-catalog-ids.py <catalogo-normalizado.json>

O catálogo normalizado (seção+categoria+nome) é a fonte dos IDs estáveis:
500 registros = 490 itens (inclui 21 materiais) + 10 propriedades de
fortalecimento; 54 propriedades de equipamento separadas. O bundle tem 494
modelos porque ferramentas/instrumentos de 9.13 viram duas variantes de
qualidade (Mundana/Ferro): a variante recebe o ID estável + sufixo de
qualidade. Cada registro guarda `legacyId` (ID antigo do bundle) para o
mapeamento usado pela migração 0008 e pela leitura de snapshots antigos.
Idempotente: rodar de novo sobre o bundle já normalizado não muda nada.
Falha (sem escrever) se qualquer contagem divergir do livro.
"""
import json
import sys
from collections import Counter, defaultdict

BUNDLE = "src/lib/nagan/equipment-catalog.json"
CATEGORY = {
    "Armas corpo a corpo": "arma_corpo_a_corpo",
    "Armas à distância": "arma_a_distancia",
    "Munições": "municao",
    "Armaduras": "armadura",
    "Escudos": "escudo",
    "Equipamentos mágicos": "equipamento_magico",
    "Aura": "arma_de_aura",
    "Acessórios": "acessorio",
    "Equipamentos gerais": "equipamento_geral",
    "Consumíveis": "consumivel",
    "Componentes": "componente",
}
# Nomes do bundle que diferem do nome normalizado (matriz de poções 9.14).
NAME_FIX = {f"Poção {r} {p}": f"Poção de {r} {p}"
            for r in ("Vida", "Estamina", "Karma")
            for p in ("Menor", "Comum", "Superior", "Suprema")}
VARIANT_GROUPS = ("Ferramentas profissionais", "Instrumentos artísticos")


def stable_model_id(model, norm_by_key):
    name = NAME_FIX.get(model["name"], model["name"])
    candidates = norm_by_key.get((CATEGORY[model["category"]], name), [])
    if len(candidates) > 1:
        # Carpintaria/Joalheria (ferramenta x instalação) e Espiritual
        # (combinada x elixir): a subcategoria normalizada desempata.
        group = model["group"].lower()
        candidates = [c for c in candidates
                      if c["subcategoria"].lower() in group
                      or group in c["subcategoria"].lower()
                      or (c["subcategoria"] == "poções combinadas"
                          and "recuperação" in group)]
    if len(candidates) != 1:
        raise SystemExit(f"sem ID estável único: {model['category']} / "
                         f"{model['name']} / {model['group']} -> {candidates}")
    stable = candidates[0]["id_estavel"]
    if model["group"] in VARIANT_GROUPS:
        stable += "-" + model["quality"].lower()
    return stable


def main():
    normalized = json.load(open(sys.argv[1], encoding="utf-8"))
    bundle = json.load(open(BUNDLE, encoding="utf-8"))

    counts = normalized["contagem_por_categoria"]
    assert normalized["total_itens"] == 500, normalized["total_itens"]
    assert sum(counts.values()) == 500
    assert counts["material"] == 21 and counts["propriedade_fortalecimento"] == 10
    assert len(normalized["propriedades"]) == 54
    assert len(normalized["pericias"]) == 17

    norm_by_key = defaultdict(list)
    for item in normalized["itens"]:
        if item["categoria"] not in ("material", "propriedade_fortalecimento"):
            norm_by_key[(item["categoria"], item["nome"])].append(item)

    id_map = {}
    for model in bundle["models"]:
        legacy = model.get("legacyId", model["id"])
        stable = stable_model_id(model, norm_by_key)
        model["id"], model["legacyId"] = stable, legacy
        id_map[legacy] = stable
    assert len({m["id"] for m in bundle["models"]}) == len(bundle["models"]) == 494
    by_category = Counter(CATEGORY[m["category"]] for m in bundle["models"])
    for category, total in counts.items():
        if category in ("material", "propriedade_fortalecimento"):
            continue
        expected = total + (25 if category == "equipamento_geral" else 0)
        assert by_category[category] == expected, (category, by_category[category], expected)

    # Propriedades: 54 de equipamento (9.3 + 9.8.8) separadas das 10 de
    # fortalecimento (9.9); antes vinham misturadas numa lista de 64.
    raw_properties = bundle.get("properties", []) + bundle.get("strengtheningProperties", [])
    equipment, strengthening = [], []
    norm_props = {p["nome"]: p for p in normalized["propriedades"]}
    norm_strength = {i["nome"]: i for i in normalized["itens"]
                     if i["categoria"] == "propriedade_fortalecimento"}
    for prop in raw_properties:
        legacy = prop.get("legacyId", prop["id"])
        if prop["section"] == "9.9":
            stable = norm_strength[prop["name"]]["id_estavel"]
            prop.update(id=stable, legacyId=legacy, kind="fortalecimento")
            strengthening.append(prop)
        else:
            stable = norm_props[prop["name"]]["id_estavel"]
            prop.update(id=stable, legacyId=legacy, kind="equipamento",
                        group=norm_props[prop["name"]]["grupo"],
                        section=norm_props[prop["name"]]["secao"])
            equipment.append(prop)
        id_map[legacy] = stable
    assert len(equipment) == 54 and len(strengthening) == 10, (len(equipment), len(strengthening))

    norm_materials = {i["nome"]: i for i in normalized["itens"] if i["categoria"] == "material"}
    for material in bundle["materials"]:
        legacy = material.get("legacyId", material["id"])
        source = norm_materials[material["name"]]
        material.update(id=source["id_estavel"], legacyId=legacy,
                        tier=source["subcategoria"])
        id_map[legacy] = material["id"]
    assert len(bundle["materials"]) == 21
    assert Counter(m["tier"] for m in bundle["materials"]) == {
        "convencional": 7, "mágico": 10, "lendário": 4}

    bundle["properties"] = equipment
    bundle["strengtheningProperties"] = strengthening
    bundle["idMap"] = dict(sorted(id_map.items()))
    bundle["catalogCounts"] = {
        "registrosLivro": 500, "itensLivro": 490, "materiais": 21,
        "modelosBundle": 494, "variantesQualidade913": 25,
        "propriedadesEquipamento": 54, "propriedadesFortalecimento": 10,
        "pericias": 17,
        "porCategoriaLivro": counts,
    }
    with open(BUNDLE, "w", encoding="utf-8") as fh:
        json.dump(bundle, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print("modelos", len(bundle["models"]), "propriedades", len(equipment),
          "+", len(strengthening), "materiais", len(bundle["materials"]),
          "mapeamentos", len(id_map))


if __name__ == "__main__":
    main()

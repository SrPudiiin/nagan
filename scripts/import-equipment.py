"""Extract chapter 9 tables from the supplied rule book; preserve original cells.

Depois de importar, normalize os IDs para os estáveis do livro e regenere a
migração de seed (Fase 4):
    python3 scripts/normalize-catalog-ids.py <catalogo-normalizado.json>
    python3 scripts/generate-migration-0008.py
"""
import sys,json,re,unicodedata
from zipfile import ZipFile
from xml.etree import ElementTree as ET
source=sys.argv[1]
ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
with ZipFile(source) as z: root=ET.fromstring(z.read('word/document.xml'))
def text(el): return ''.join(t.text or '' for t in el.findall('.//w:t',ns))
def slug(s): return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()).strip('-')
section=''; heading=''; models=[]; props=[]; materials=[]; rules=[]
for el in root.find('w:body',ns):
 if el.tag.endswith('}p'):
  t=text(el);m=re.match(r'9\.(\d+)\b',t)
  if m: section='9.'+m.group(1)
  if section and 1<=int(section.split('.')[1])<=16 and t.strip():
   heading=t;rules.append({'section':section,'text':t})
 elif el.tag.endswith('}tbl') and section and 1<=int(section.split('.')[1])<=16:
  rows=[[text(c) for c in r.findall('w:tc',ns)] for r in el.findall('w:tr',ns)]
  if not rows:continue
  headers=rows[0]
  for cells in rows[1:]:
   if not cells or not cells[0]:continue
   name=cells[0];data=dict(zip(headers,cells))
   if section in ['9.3'] or section=='9.8' and headers[0]=='Propriedade' or section=='9.9' and headers[0]=='Propriedade de fortalecimento':
    props.append({'id':slug(name),'name':name,'section':section,'group':heading,'description':' · '.join(cells[1:]),'original':data});continue
   if section=='9.4':materials.append({'id':slug(name),'name':name,'section':section,'original':data});continue
   if section not in ['9.5','9.6','9.7','9.8','9.9','9.10','9.12','9.13','9.14','9.15']:continue
   if any(x in headers[0] for x in ['Categoria','Estágio','Propriedade','Complexidade']) or headers==['Recurso','Conservação'] or headers[0]=='Escudo' and len(headers)==2:continue
   cat={'9.5':'Armas corpo a corpo','9.6':'Armas à distância','9.7':'Armaduras','9.8':'Escudos','9.9':'Equipamentos mágicos','9.10':'Aura','9.12':'Acessórios','9.13':'Equipamentos gerais','9.14':'Consumíveis','9.15':'Componentes'}[section]
   if section=='9.6' and 'Munição' in headers[0]:cat='Munições'
   if section=='9.14' and headers[0]=='Potência':
    for i,resource in enumerate(['pv','pe','pk'],1):
     effect,price=cells[i].split(' / ')
     models.append({'id':slug('pocao-'+resource+'-'+name),'name':'Poção '+{'pv':'Vida','pe':'Estamina','pk':'Karma'}[resource]+' '+name,'category':cat,'section':section,'group':heading,'original':data,'recover':{resource:effect},'quality':'Mundana','priceText':price})
    continue
   if section=='9.13' and any(h in headers for h in ['Mundana','Ferro']):
    for quality in ['Mundana','Ferro']:
     models.append({'id':slug(section+'-'+heading[:25]+'-'+name+'-'+quality),'name':name,'category':cat,'section':section,'group':heading,'original':data,'quality':quality,'priceText':data.get(quality,'')})
    continue
   if section=='9.15' and len(headers)==4:
    for offset in [0,2]:
     n=cells[offset]
     if n=='—':continue
     detail=cells[offset+1];models.append({'id':slug(section+'-'+headers[offset]+'-'+n),'name':n,'category':cat,'section':section,'group':headers[offset],'original':dict(zip(headers[offset:offset+2],cells[offset:offset+2])),'quality':'Mundana','priceText':detail.split(' / ')[-1]})
    continue
   ident=slug(section+'-'+heading[:25]+'-'+name)
   models.append({'id':ident,'name':name,'category':cat,'section':section,'group':heading,'original':data,'quality':data.get('Qualidade','Aura' if section=='9.10' else 'Mágica' if section=='9.9' else 'Ferro' if section in ['9.5','9.6','9.7','9.8'] else 'Mundana'),'priceText':data.get('Preço',data.get('Mund./Ferro',''))})
# Disambiguate source instances; never silently collapse models with same names.
ids={}
for m in models:
 n=ids.get(m['id'],0);ids[m['id']]=n+1
 if n:m['id']+='-'+str(n+1)
path='src/lib/nagan/equipment-catalog.json'
open(path,'w').write(json.dumps({'edition':'0.19','models':models,'properties':props,'materials':materials,'rules':rules},ensure_ascii=False,indent=2)+'\n')
from collections import Counter
print(json.dumps(Counter(m['category'] for m in models),ensure_ascii=False));print('properties',len(props),'materials',len(materials))

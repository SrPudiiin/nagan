# Player — Planeta de Nagan: Sistema de Criação de Personagem

O documento descreve uma plataforma inteira (12 áreas). Ela será construída em fases, sempre sobre o login, a abertura e as sete seções que já existem. Esta primeira fase entrega o assistente de criação e a ficha digital, com as regras tiradas do livro "Player — Planeta de Nagan v0.1".

## Fases

```text
Fase 1 (este plano)  Assistente de criação (10 etapas) + Meus personagens + ficha básica
Fase 2               Ficha completa: abas de Combate, Inventário, Narrativa, rolagens
Fase 3               Progressão: PA/PT, árvores de Técnicas de Karma, Habilidades Únicas e Pico
Fase 4               Bibliotecas (raças, classes, habilidades, equipamentos), campanhas, painel do Mestre
```

## Fase 1 — o que o jogador vai poder fazer

- Um novo painel "CRIAR PERSONAGEM" e a área "Meus personagens" (criar, editar, duplicar, arquivar, excluir os próprios personagens).
- Assistente em 10 etapas, com barra de progresso, salvamento automático do rascunho e opção de voltar a qualquer etapa:
  1. Identidade: todos os campos do documento, os 4 continentes oficiais e a opção de origem personalizada.
  2. Raça e herança: cartões com as 14 raças e as heranças; as habilidades raciais e de herança do Capítulo 3 entram na ficha automaticamente (ex.: o Segundo Núcleo dos Angelicais soma +10 PK).
  3. Atributos: 13 pontos, no máximo 4 por atributo, botões de + e −, mostrando separadamente o valor distribuído, o bônus racial, o valor permanente e os pontos restantes. Armas de Ego pulam esta etapa.
  4. Recursos calculados: PV, PE, PK, CA, deslocamento, carga e iniciativa, cada um mostrando de onde vem cada parte do valor.
  5. Classe pretendida (opcional) e especialização, a partir das 9 classes do Capítulo 8.
  6. Perícias: 17 perícias; 5 treinadas, ou 6 para Humanos.
  7. Proficiências: 3 gratuitas, além das concedidas pela raça ou pela classe.
  8. Poder Base (editor só de texto) e os 5 PT iniciais.
  9. Equipamento inicial: orçamento de 30 Sóis, 5 Sóis em dinheiro, o kit gratuito, os conjuntos opcionais do Capítulo 9 e a conversão de até 10 Sóis em dinheiro.
  10. Revisão: resumo completo, com a lista exata do que ainda falta antes de finalizar.
- Ao finalizar, o personagem aparece em JOGADORES, no RANKING e pode entrar em PARTY, usando a ficha que já existe (sem duplicar). Na lista atual, a barra de HP mostra o PV e a de MANA mostra o PK.
- O dono edita o próprio personagem e o administrador (ADM) edita qualquer um. Os outros jogadores só podem ver os personagens públicos.
- Regras ainda em balanceamento ficam marcadas como "provisórias".

## Detalhes técnicos

- Catálogo de regras: arquivos tipados em `src/lib/nagan/` (races, heritages, classes, skills, proficiencies, equipment kits), extraídos do .docx, cada item com uma referência ao capítulo. Nada é inventado: quando o livro não traz um campo, ele fica em branco.
- Regras puras em `src/lib/nagan/rules.ts`: validação dos atributos, fórmulas dos recursos, número de perícias, orçamento de equipamento e validação da revisão, com testes no vitest para cada regra (13 pontos, máx. 4, PV = 30 + 5×VIG, PE = ⌊9 + 1,5×VIG⌋, PK = 5×ESP + bônus, CA, deslocamento, carga, 5/6 perícias, 30/10 Sóis).
- Banco: nova tabela `player_character_sheets` (record_id → player_records, owner_id, status draft|active|archived, sheet jsonb, version), com GRANTs e RLS (dono ou admin pode escrever; leitura liberada quando a ficha vinculada é visível). Mais uma tabela `player_character_sheet_history` para o histórico de alterações. A RLS de `player_records` passa a permitir que o jogador insira ou altere um `character` que seja dele (owner_id = auth.uid()).
- Server functions (com o bearer middleware que já existe) para salvar o rascunho, finalizar, duplicar, arquivar e excluir. A finalização recalcula tudo no servidor com `rules.ts` e grava hp/mana/karma em `player_records`.
- Rotas novas: `src/routes/_authenticated/personagens.tsx` (lista), `personagens.novo.tsx` (assistente) e `personagens.$id.tsx` (ficha). Um novo painel no menu principal e no menu lateral.
- Visual: segue a interface holográfica azul que já existe, com detalhes dourados para o Karma.

## Optional ideas

- Retrato enviado para o armazenamento de arquivos (na Fase 1, apenas um link de imagem).

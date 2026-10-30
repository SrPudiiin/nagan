# Sistema de RPG — primeira versão

Ponto de partida: um app de **fichas de personagem** com **rolador de dados**, que serve para qualquer sistema e pode crescer depois (mesa virtual, regras próprias, etc.).

## O que será construído
- **Página inicial (/)**: apresentação do sistema, com tema de fantasia sombria (pergaminho, dourado, tipografia serifada).
- **Meus personagens (/personagens)**: lista de fichas, botão "Novo personagem".
- **Ficha (/personagens/$id)**: nome, classe, raça, nível, atributos (FOR, DES, CON, INT, SAB, CAR) com modificadores calculados, PV/PV máx., inventário, anotações.
- **Rolador de dados**: d4, d6, d8, d10, d12, d20, d100, com quantidade e modificador (ex.: 2d6+3), e histórico das últimas rolagens. Clicar num atributo rola d20 + modificador.

## Dados
- Nesta primeira versão, as fichas ficam salvas no navegador.
- Próximo passo sugerido: ativar Lovable Cloud para login e compartilhar fichas entre você e seu colega.

## Detalhes técnicos
- Rotas TanStack: `index.tsx`, `personagens.index.tsx`, `personagens.$id.tsx`.
- Lógica de dados em `src/lib/dice.ts` (parse "XdY+Z", rolagem) e `src/lib/character.ts` (modificador = floor((valor-10)/2)), com testes Vitest.
- Persistência em localStorage lida em `useEffect` (evita erro de hidratação).
- Tokens de cor/fontes em `src/styles.css`; fontes via `<link>` no `__root.tsx`; head() próprio por rota.

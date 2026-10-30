# Player — Site do RPG (login + abertura cinematográfica)

## Fluxo do visitante
```text
Login/Cadastro -> Escolher nome de usuário (só na 1ª vez) -> Abertura CMD -> Falha revive.sistem -> Glitch -> Tela azul "Bem-vindo, Jogador." -> Página inicial
```

## 1. Login e nome de usuário
- Tela de login com e-mail e senha (entrar / criar conta), no mesmo visual escuro e tecnológico.
- Após o primeiro login, tela "Registre seu nome de Jogador" para escolher um nome de usuário único.
- Contas e nomes salvos com Lovable Cloud.

## 2. Abertura (tudo no terminal em inglês)
- **CMD**: fundo #050505, fonte monoespaçada, texto branco/cinza, verde #38D96A para sucesso, vermelho #F05252 para erro, cursor piscante, digitação sequencial com o texto exato do pedido (cabeçalho Windows, `C:\SYSTEM> boot_player.exe`, linhas [BOOT] e [OK]).
- **Carregamento**: terreno, personagens, habilidades, inventario, missoes, rank.mundial — um de cada vez, porcentagem de 0 a 100% com velocidade variável, linha fica verde e ganha [OK].
- **revive.sistem**: sobe até 100%, fica vermelho com [FAIL], depois [ERROR] / [WARNING] / [WARNING] Continuing initialization... Sempre falha, sem explicação, nunca bloqueia o acesso.
- **Instabilidade**: cursor piscando, algumas linhas com distorção breve (caracteres corrompidos, leve deslocamento), terminal fecha bruscamente, tela azul.
- **Boas-vindas**: azul intenso estilo Solo Leveling, janela holográfica translúcida com borda brilhante, digita "Bem-vindo," e depois "Jogador.", barra de carregamento luminosa embaixo, alguns segundos e depois some suavemente.

## 3. Página inicial
- Painel do sistema mostrando "Jogador: [nome]", status e seções do universo (Mundo, Personagens, Habilidades, Missões, Ranking) como janelas de sistema — primeira versão simples, para expandir depois.
- Botão sair.

## 4. Repetição da abertura
- Na 1ª visita: abertura completa.
- Nas próximas: botão "Pular" visível e escolha entre versão completa ou reduzida (só tela azul de boas-vindas), lembrada no navegador.
- Responsivo para celular (texto do terminal menor, quebra de linha nos pontos).
- Respeita a preferência "reduzir movimento" do aparelho.

## Detalhes técnicos
- Ativar Lovable Cloud; ativar login por e-mail/senha.
- Tabela `profiles` (id → auth.users, username único, criado_em) com RLS (cada um lê/edita o próprio) e trigger criando o perfil no cadastro.
- Rotas: `/login`, `/username`, `_authenticated` (layout protegido) com `/` (abertura + home). A abertura é um componente de máquina de estados (cmd → loading → fail → glitch → blue → home) com timers em `useEffect`.
- Script da abertura em `src/lib/boot-script.ts`; teste garantindo que revive.sistem sempre termina em FAIL e que a ordem dos processos é preservada.
- Fontes: JetBrains Mono / Consolas para o CMD, Rajdhani para a interface azul, via `<link>` no root. Cores como tokens em `styles.css`.

# Cliente de captura (PC)

Captura as telas da partida direto do jogo e registra no FC Career Hub, sem
você sair do jogo. Mora na bandeja do Windows: não tem janela principal, porque
qualquer coisa que roube o foco no meio de uma partida é pior que inútil.

## Baixar o `.exe`

Pela aba **Actions** do repositório → *Cliente de captura (Windows)* → **Run
workflow**. Ao terminar, o artefato `fc-career-hub-captura` traz dois arquivos:

- `FCCareerHubCaptura-Setup-<versão>.exe` — instalador.
- `FCCareerHubCaptura-<versão>-portable.exe` — roda sem instalar nada.

Uma tag `capture-v*` faz o mesmo build virar uma release com link público.

O executável **não é assinado**. O Windows mostra "O Windows protegeu o seu PC"
na primeira execução: *Mais informações* → *Executar assim mesmo*. Assinar exige
um certificado pago, e até ter um esse aviso vai aparecer para todo mundo.

> O instalador e o portátil só podem ser gerados **no Windows** — eles precisam
> do wine fora dele. Por isso o workflow usa um runner `windows-latest`.

## Como rodar do código (desenvolvimento)

Para mexer no código, rode direto:

```bash
# na raiz do repositório
pnpm install

# o pnpm bloqueia scripts de instalação por padrão, e o Electron precisa do
# dele para baixar o binário. Rode uma vez e marque "electron":
pnpm approve-builds

pnpm --filter @workspace/desktop-capture dev
```

Se preferir não liberar o script, baixe o binário manualmente uma vez:

```bash
cd artifacts/desktop-capture
node node_modules/electron/install.js
```

`dev` compila e abre o app. Ele aparece na bandeja; na primeira vez as
configurações abrem sozinhas, porque sem conta configurada nenhum atalho faz
nada.

## O que configurar

1. **Jogo** — PES/eFootball ou EA FC. Não é cosmético: as telas de desempenho
   são diferentes e cada uma tem seu leitor. Escolher errado faz o sistema ler
   a tela errada **sem avisar**.
2. **Endereço do site** — `https://fccareerhub.com`, ou seu ambiente.
3. **Chave do dispositivo** — gere em *Configurações da carreira → Programa de
   captura* no site. Ela aparece **uma única vez**; se perder, revogue e gere
   outra.
4. **Carreira e temporada** — a lista carrega sozinha depois da chave.

A chave fica só neste computador, num arquivo JSON. Ela não consegue mudar sua
senha, seu plano, nem publicar nada — e pode ser revogada no site a qualquer
momento.

## Atalhos

Todos configuráveis. Combinações com Alt em vez de teclas de função soltas:
F5, F9 e F12 já são de outros programas, e um atalho que briga com o jogo é
pior que nenhum atalho.

| Tecla | O que faz | Estado |
|---|---|---|
| `Alt+1` | Lê a escalação: competição, adversário, mando, os 11 | funciona |
| `Alt+2` | Lê o desempenho dos jogadores | funciona |
| `Alt+3` | Lê o fim de jogo: placar e números | funciona |
| `Alt+9` | Mostra o rascunho e o que falta nele | funciona |
| `Alt+Shift+0` | Descarta o rascunho | funciona |
| `Alt+F` | Abre o app por cima do jogo | funciona |
| `Alt+N` | Abre o criador de notícias | funciona |
| `Alt+C` | Abre as conversas (diretoria, comissão, transferências) | funciona |
| `Alt+M` | Abre as metas da temporada | funciona |
| `Alt+0` | Registra a partida | **ainda não** |
| `Alt+S` | Guarda um print na galeria da partida | **ainda não** |

### Por que o `Alt+0` ainda não registra

O rascunho guarda **nomes** de jogador, lidos da tela. Uma partida neste produto
guarda **IDs numéricos** (`starterIds`, `playerStats`). Resolver nome → ID exige
o elenco e o casador de nomes, que vivem no webapp junto com a tela que pergunta
quando um nome é ambíguo.

Então o caminho é o rascunho ser entregue ao webapp para você confirmar lá, não
o EXE adivinhar IDs. Até essa tela existir, o atalho diz isso em vez de parecer
que salvou algo.

## O overlay precisa de "Janela sem bordas"

As janelas do app não são injetadas no jogo: são janelas normais sempre-no-topo
que o Windows desenha acima dele. Isso funciona com o jogo em **janela sem
bordas**. Em **tela cheia exclusiva** o Windows não deixa nada ser desenhado por
cima, e o app avisa quando detecta isso em vez de deixar você apertando uma
tecla que parece não fazer nada.

Tomar o foco **não** minimiza um jogo em janela sem bordas: ele continua
renderizando e só para de receber comandos, o que é o certo enquanto você lê
suas notícias.

## Estrutura

```
src/shared/     decisões puras, sem Electron — testáveis sem jogo rodando
  capture.ts      ações, atalhos, validação de acelerador, o rascunho
  capturePlan.ts  qual leitor, que tamanho de print, como juntar a resposta
  toastCopy.ts    o que o pop-up diz (os dois processos precisam disso)
  watcher.ts      detecção automática de tela
src/main/       o processo principal: janelas, atalhos, print, HTTP
src/renderer/   as duas telas: configurações e o heads-up display
```

O que é decisão fica em `shared/`. Cada uma delas pode estar errada de um jeito
que só aparece como uma partida errada semanas depois, e nenhuma precisa de
tela, jogo ou rede para ser conferida.

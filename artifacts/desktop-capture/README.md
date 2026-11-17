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
   outra. Cole e clique em **Conectar** (ou aperte Enter): o botão só aparece
   quando há uma chave.
4. **Carreira e temporada** — a lista carrega sozinha depois da chave.

A chave fica só neste computador, num arquivo JSON. Ela não consegue mudar sua
senha, seu plano, gerenciar outras chaves nem publicar na comunidade — e pode ser
revogada no site a qualquer momento.

### O overlay já abre logado, na sua carreira

Você não digita login dentro do jogo. Ao abrir o overlay, o programa troca a
chave por uma sessão **de 12 horas** da mesma conta, e o site abre direto na
**carreira escolhida nas configurações** — não na lista de carreiras.

Essa sessão não é uma senha disfarçada:

- **Fica presa à chave.** Cada pedido confere se a chave ainda existe; revogar no
  site derruba a sessão do overlay junto, em vez de deixá-la viva por horas.
- **Só vai para o site.** O login é entregue apenas à página do endereço
  configurado. Um link seguido de dentro do overlay para outro site não recebe
  nada.
- **Não sai do computador por outro caminho.** Fica na memória do programa, nunca
  em disco.
- **Tem as mesmas travas da chave** onde importa: cobrança, administração,
  gerenciar chaves e escrever na comunidade respondem 403 para essa sessão.

Trocou de conta, de chave, de endereço ou de carreira nas configurações? O
overlay recomeça do zero na próxima abertura.

### Fechar o overlay

A janela tem barra de título: **minimizar**, **fechar** e `Esc` escondem o
overlay sem perder o que estava aberto — uma notícia pela metade continua lá. A
mesma tecla (`Alt+F`) que abriu também fecha.

## Atalhos

Todos configuráveis. Combinações com Alt em vez de teclas de função soltas:
F5, F9 e F12 já são de outros programas, e um atalho que briga com o jogo é
pior que nenhum atalho.

| Tecla | O que faz |
|---|---|
| **`Alt+Q`** | **Salva a tela, qualquer uma**: reconhece se é a escalação, o desempenho, o fim de jogo ou os eventos e usa o leitor certo. Os sons são os mesmos |
| `Alt+1` | (opcional, força) Lê a escalação: competição, adversário, mando, os 11 |
| `Alt+2` | Lê o desempenho — repita para cada jogador |
| `Alt+3` | Lê o fim de jogo: placar e estatísticas |
| `Alt+4` | Lê os eventos: gols, assistências, substituições e cartões (só do seu time; do outro, só o autor do gol) |
| `Alt+0` | Registra a partida |
| `Alt+Shift+0` | Descarta o rascunho |
| `Alt+9` | Mostra o rascunho e o que falta nele |
| `Alt+S` | Guarda um print na galeria da partida (até 7) |
| `Alt+A` | Liga e desliga o modo automático |
| `Alt+B` | Tira a borda da janela do jogo e estica até o monitor |
| `Alt+F` | Abre o app por cima do jogo |
| `Alt+N` | Abre o criador de notícias |
| `Alt+C` | Abre as conversas (diretoria, comissão, transferências) |
| `Alt+M` | Abre as metas da temporada |

Registrar pede confirmação por padrão, e a tecla é o botão: aperte uma vez para
ver o que vai ser salvo, de novo para salvar. Dá para desligar nas
configurações.

### A tela de fim de jogo tem duas abas

O topo diz "Fim de jogo" nas duas; o que muda é o nome da aba logo abaixo,
trocado com LB/RB:

- **Eventos da partida** — a linha do tempo. `Alt+4`.
- **Estatísticas da partida** — posse, finalizações, passes. `Alt+3`.

Vale ler as duas: a linha do tempo tem quem marcou e quem deu a assistência,
e a de estatísticas tem os números do time. Nenhuma das duas tem o que a outra
tem.

### A tela de desempenho do PES

Ela tem dois lados. À esquerda, a **lista de notas de todo mundo** daquela
página (o jogo pagina em 1/2 e 2/2). À direita, o **detalhe de um jogador só** —
o que está destacado na lista.

Então uma captura resolve todas as notas da página, e o detalhe vem um jogador
por vez. Aperte `Alt+2` em cada jogador que você quiser detalhar: as notas
apenas se reassentam, e o detalhe novo é anexado a quem estava destacado.

Se o leitor não conseguir dizer qual linha está destacada, ele **descarta aquele
detalhe** em vez de anexá-lo a um palpite. Os números de um jogador arquivados
no nome de outro é o tipo de erro que ninguém volta para conferir.

## Modo automático

Ligado nas configurações ou com `Alt+A`, a partida se registra sozinha.

A cada poucos segundos o programa olha **só a faixa do alto da tela**, onde os
dois jogos escrevem o nome da tela, e lê esse texto **no seu computador** — não
sai nada pela rede. Só quando reconhece uma tela conhecida é que uma captura de
verdade é enviada.

Isso não é uma promessa sobre o uso, é como foi construído: a sonda é uma tira
rasa no topo, lida como texto. Um gol, um replay, um ângulo de câmera e o campo
em si estão fora dela — e seriam ilegíveis dentro dela. A tela cheia nem chega a
ser capturada antes de um título bater.

Quando o rascunho fica completo, ele **registra sozinho** — mas não na hora. A
tela de fim de jogo tem duas abas e o registro individual tem outra, então o
placar chega enquanto você ainda vai ler os gols. Registrar ali gravaria uma
partida sem eles e mandaria cada tela seguinte para um rascunho novo e vazio.

Então completar só **arma** o registro, e qualquer leitura nova empurra ele para
frente. Vinte segundos sem nenhuma leitura e ele entende que você seguiu adiante,
e grava. A confirmação do `Alt+0` não se aplica aqui — o modo automático existe
justamente para não precisar apertar nada.

### Como saber que está funcionando

O modo automático é quieto por natureza: nada acontece até uma tela conhecida
aparecer. Isso faz "funcionando" e "morreu" parecerem iguais. Por isso ele prova
que está vivo, de três jeitos:

- **Um indicador no canto inferior esquerdo** (o aviso fica à direita). Mostra o
  estado e a última coisa que fez: *"Automático: vigiando · 2 leituras · última:
  o fim de jogo há 40s"*. O ponto pulsa — um ponto parado parece igual vivo ou
  morto, um que respira não. Fica **vermelho** (*"sem ver o jogo"*) quando o
  programa para de conseguir capturar a janela, e **amarelo** quando a última
  leitura falhou. Atualiza por relógio, não só quando lê algo: lê-se pouco por
  partida, e um indicador que só mudasse nesses momentos ficaria parado quase o
  jogo todo.
- **Avisos que dizem que foi o automático.** *"Tela reconhecida — lendo o fim de
  jogo…"* quando ele começa uma leitura sozinho, *"Rascunho completo — registro
  automático em 20s se nada mais for lido"* quando arma o registro, e
  *"Registrada automaticamente"* quando grava.
- **Sons.** O jogo costuma cobrir o aviso na tela — em tela cheia exclusiva nada
  é desenhado por cima — e o ouvido é o único canal que sempre funciona. Eles
  diferem no *formato*, não só na altura, para distinguir sem olhar:

| Som | Quando |
|---|---|
| um toque curto e suave | uma leitura começou |
| duas notas subindo | uma leitura terminou |
| quatro notas subindo | a partida foi registrada |
| dois toques iguais | funcionou, mas tem algo para conferir |
| duas notas graves descendo, mais "ásperas" | falhou — você precisa agir |
| três notas subindo / duas descendo | modo automático ligado / desligado |

Os sons tocam **mesmo quando o aviso não chega à tela**, e só dependem da janela
de avisos existir — ela não precisa estar visível. O volume é ajustável nas
configurações, e **Testar os sons** (nas configurações ou na bandeja) toca todos
em sequência: bom para conferir o volume contra o do jogo, e para saber se o
áudio sai do dispositivo certo.

### O que foi verificado com telas reais, e o que não foi

O leitor local foi rodado sobre capturas reais do PES 2021 (as que vieram nesta
conversa), tal como o programa corta e lê a faixa do topo:

| Tela | Exemplos | Resultado |
|---|---|---|
| Pré-partida (escalação) | 2, de times e competições diferentes | reconhecida |
| Registro individual de jogo | 6 | reconhecida |
| Eventos da partida | 2 | reconhecida |
| Plano de jogo | 1 | reconhecida (o cliente ainda não a trata) |
| **Estatísticas do fim de jogo** | 1 | reconhecida **só depois** de corrigida — veja abaixo |
| Classificação (tabela) | 2 | **não** reconhecida; o cliente ainda não trata essa tela |

**A tela de estatísticas do fim de jogo não tem nome de aba.** O topo dela é só
o cabeçalho *"Fim de jogo"* e a tabela abaixo, cujos rótulos nunca mudam:
*Posse de bola, Chutes, Faltas…* O padrão de título que eu usava para ela
(*"estatísticas da partida"*) **nunca bateu com a tela real**, e ninguém
percebeu porque nada tinha rodado o leitor sobre ela. Agora ela é reconhecida
pelo cabeçalho **mais** o rótulo "Posse de bola". Só o cabeçalho aparece também
na aba de eventos, e só o rótulo poderia ser a tela de estatísticas de dentro da
partida; juntos, são o fim do jogo mostrando seus números.

**Não verificado:** EA FC, qualquer outro idioma e qualquer outra edição do PES.
Os títulos em inglês e espanhol são o meu palpite do texto do jogo e **nunca
foram vistos**. Se uma tela não for reconhecida, nada acontece e nenhum erro
aparece — mande um print e ele entra.

### A tela de pré-jogo não tem título

É a tela da escalação com as abas *Uniforme · Estádio · Início · Plano de jogo*.
O topo dela são dois brasões e um anel de texto curvo — nada que diga o que ela
é — e os nomes das abas ficam no **rodapé**, onde o leitor local não consegue
extrair mais de uma por vez (testado numa foto da tela real: uma aba por
tentativa).

O que ele lê bem é o que é grande. Esta tela é a única que mostra **as duas
escalações lado a lado**, e cada lista abre com a marca de **goleiro** — `(GO)`
em português, `(GK)` em inglês. Então **duas marcas** na faixa do topo são duas
escalações: é o *layout* da tela, não quem está jogando. Vale para qualquer par
de times, em qualquer competição, **sem configurar nada**.

Se o leitor só pegar uma das duas marcas, o **nome do clube da carreira
selecionada** serve de segunda via: o clube mais uma marca ainda é esta tela;
o clube sozinho não é (ele aparece impresso em muitas).

Para isso a faixa lida no topo ficou mais funda (de 33% para 46% da imagem),
descendo até a marca de goleiro. Testado na foto real: lê *"AMAZONAS
FIGUEIRENSE"* e *"AXEL LOPES (GO)"* / *"FABRÍCIO SANTANA (GO)"*.

Consequências a saber:

- **Não precisa de carreira selecionada** para ser reconhecida: duas marcas de
  goleiro bastam. A carreira só ajuda no caso de uma marca ter passado.
- **Uma captura por tela por partida.** Um reconhecedor que acerta quase sempre
  mas falha de vez em quando, junto de um fundo animado, recapturaria a mesma
  escalação cada vez que voltasse, gastando o limite de chamadas.
- **Uma segunda chance** se a leitura falhar (rede, quadro pela metade), e só
  uma — um leitor que falha sempre não pode ser chamado a cada poucos segundos.
- **Um engano do reconhecimento é silencioso.** Se o programa achar que viu a
  tela e o leitor responder que não era, isso vai para o log e nada mais: nem
  som de erro, nem aviso. O som de erro precisa continuar querendo dizer algo.

### O mouse travando

Cada olhada pede ao Windows uma imagem da tela e a lê como texto. Em algumas
máquinas isso basta para o cursor dar um engasgo a cada ciclo, e um intervalo
fixo não serve para todo mundo: o custo depende do computador, de quantas
janelas estão abertas e do jogo. Por isso o programa **mede o que as próprias
olhadas custam e se limita a uma fração pequena do tempo**:

- O ritmo normal é de uma olhada a cada **2,5 s** (era 1,5 s).
- Uma olhada cara se espaça sozinha: o intervalo é ao menos **8 vezes** o custo
  dela. Uma que leve 600 ms passa a rodar a cada ~5 s.
- Sem nenhuma tela conhecida por um tempo, ele **desacelera aos poucos**, até
  5 s. Logo que reconhece uma, volta ao normal por 30 s — os menus vêm em
  sequência.
- A mesma imagem não é lida duas vezes: um menu parado reaproveita a resposta.
- Se ficar pesado, o indicador mostra o ritmo, e o `capture.log` ganha uma linha
  a cada 20 olhadas com o **custo médio**: *"custo medio por olhada: 410ms |
  intervalo: 3280ms"*. Se o mouse ainda travar, esse número é o que precisa vir
  junto do relato.

**O que isto não resolve:** com a **janela do jogo escolhida**, o Windows monta
a imagem de *todas* as janelas abertas para o programa achar a certa. Quanto mais
janelas (navegador com muitas abas, Discord, etc.), mais cara cada olhada. Fechar
o que não precisa ajuda, e deixar a janela do jogo **sem bordas e do tamanho do
monitor** (`Alt+B`) não muda esse custo, mas deixa o ritmo mais fácil de medir.

Três travas, para o modo automático não virar uma torneira aberta:

- Uma tela precisa aparecer igual em **duas olhadas seguidas** antes de valer.
  Logo que aparece ela ainda está deslizando, e uma captura aí sai pela metade.
- Uma tela **já capturada não é capturada de novo**. As exceções são o registro
  individual e a tabela, que mudam de conteúdo sem mudar de tela.
- Existe um **teto de chamadas por partida**. Se algo disparar em loop, ele para.

O reconhecimento de texto roda localmente com dados de idioma (português e
inglês) que vão **dentro do instalador**. Não há download na primeira execução:
senão a primeira partida de uma instalação nova dependeria de um CDN estar no ar,
e quando não estivesse o modo automático simplesmente nunca dispararia — sem erro
nenhum, porque nada foi apertado.

## O PES não tem "Janela sem bordas" — `Alt+B` resolve

Ele só oferece **Tela cheia** e **Janela**. E em tela cheia exclusiva nada pode
ser desenhado por cima — não é limitação deste app: o jogo passa a ser dono da
tela e o gerenciador de janelas do Windows sai do caminho, então não sobra
ninguém para colocar uma janela acima. O overlay, os avisos e o painel todos
dependem do gerenciador ainda estar no comando.

Mas **"janela sem bordas" não é um modo que o jogo precisa oferecer.** É só uma
janela comum com as bordas removidas, esticada até o monitor. A janela é do
jogo, e o jogo não precisa saber nem concordar: o estilo de uma janela é
assunto do Windows, e qualquer programa pode mudá-lo. É o que fazem os
utilitários de "borderless" que existem por aí.

Então:

1. No jogo, **opções de vídeo → Janela**, com a **resolução igual à do seu
   monitor** (se for menor, a imagem é esticada e perde nitidez).
2. Dentro do jogo, aperte **`Alt+B`**. A borda sai e a janela passa a ocupar o
   monitor inteiro. Também tem botão nas configurações e item na bandeja.
3. Nas configurações, em **Janela do jogo**, escolha a janela do jogo — é de lá
   que o `Alt+B` sabe em quem mexer, e é o que faz a captura pegar o jogo em vez
   da tela.

Nada é alterado no jogo nem gravado em lugar nenhum: a janela é criada de novo a
cada vez que o jogo abre, então fechar o jogo desfaz tudo.

O passo 3 não é cosmético. No modo automático a faixa onde o título é procurado
é uma *fração* do que foi capturado: medida contra a tela, ela cai no papel de
parede em vez de cair no topo do jogo, e nenhuma tela seria reconhecida.

### Por que não injetar no jogo, como o Steam faz

Desenhar de verdade **sobre** tela cheia exclusiva exige estar dentro da
renderização do jogo: injetar uma DLL no processo e interceptar o `Present` do
Direct3D. É assim que o overlay da Steam, o do Discord e o do RivaTuner
aparecem ali.

Dá para fazer, e não vamos: é um binário nativo por API gráfica (DX11, DX12,
Vulkan, OpenGL), que roda dentro do processo do jogo, podendo derrubá-lo num
jogo que ninguém recompila há anos — e é exatamente o padrão que qualquer
anti-cheat trata como ataque. Tirar a borda de uma janela custa uma chamada e
não entra no jogo.

## Apertei a tecla e não apareceu nada

Três causas diferentes, com a mesma aparência. Na bandeja, em **Testar o aviso
na tela**, com o jogo minimizado:

- **O aviso aparece** → o programa está bem. Durante o jogo ele só é desenhado
  se o jogo estiver em **Janela sem bordas** (veja abaixo).
- **Não aparece nem fora do jogo** → mande o diagnóstico: bandeja → **Abrir a
  pasta de diagnóstico** → `capture.log`.

Se o aviso não chega à tela, o programa manda a mensagem pela **notificação do
Windows**, que o jogo não consegue suprimir. Então silêncio total normalmente
significa que a tecla nem chegou a disparar — outro programa pode já usar a
combinação, e o log diz quais foram recusadas.

O log não guarda a sua chave de dispositivo.

## O overlay precisa de "Janela sem bordas"

As janelas do app não são injetadas no jogo: são janelas normais sempre-no-topo
que o Windows desenha acima dele. Isso funciona com o jogo em **janela sem
bordas** — que o `Alt+B` produz a partir do modo janela, já que o PES não
oferece essa opção. Em **tela cheia exclusiva** o Windows não deixa nada ser
desenhado por cima, e o app avisa quando detecta isso em vez de deixar você
apertando uma tecla que parece não fazer nada.

### Conectar à conta

Conectar é **um botão**, ao lado do campo da chave, e o resultado aparece **logo
abaixo dele**. Antes, a conexão só disparava quando o campo **perdia o foco** —
algo que quem acabou de colar uma chave não tem motivo para saber — e uma
falha aparecia na barra de baixo, que numa janela longa fica fora da tela. Dava
para colar uma chave perfeita e não ver nada.

**Conectar já deixa o programa usando a chave nova — não precisa salvar.** Isto
era um buraco: o botão testava a chave **do campo**, enquanto o programa seguia
usando a que estava **salva**, e *Salvar* é a última coisa de uma janela longa. Dava
para colar uma chave boa, ver *"Conectado"* e continuar recebendo *"chave
inválida"* ao registrar, porque a chave antiga — revogada — ainda era a que
estava em uso. Agora, ao conectar, a **conta** (endereço e chave) é aplicada na
hora; escolher **carreira** ou **temporada** também. O resto da janela
(atalhos, sons) continua esperando o *Salvar*, porque aplicar atalhos pela
metade os re-registraria enquanto você digita. O botão *Salvar* agora fica
**fixo na parte de baixo da janela**, sempre à vista.

A mensagem diz **qual chave** o programa está usando, pelos quatro últimos
caracteres — *"Conectado — 3 carreiras encontradas. Chave …89mY em uso."* — e o
cartão vermelho de chave recusada diz a mesma coisa: *"O programa está usando a
chave …89mY."* Quem gerou várias chaves, e o site mostra várias *Revogadas*,
não consegue saber qual delas o programa tem; comparar o final nos dois lados
transforma o palpite em conferência. Quatro caracteres de uma chave aleatória
de 40 não identificam nada dela, e é só isso que vai para o log.

O cartão distingue **revogada** de **não reconhecida** pelo código que o
servidor devolve, e diz os passos, porque o lugar de corrigir não está na tela:
*gere outra no site; na bandeja → Configurações, cole e clique em Conectar.*

Cada resultado tem uma frase que diz o que mudar:

| Situação | O que aparece |
|---|---|
| tudo certo | *Conectado — 3 carreiras encontradas.* |
| conta sem carreira | *Conectado, mas esta conta não tem nenhuma carreira ainda.* |
| chave errada ou revogada (401) | *Chave não reconhecida… Gere outra no site.* |
| endereço errado (404) | *Endereço não encontrado.* — sem culpar a chave |
| sem internet / servidor fora | *Não consegui falar com o servidor…* |
| servidor lento (mais de 10 s) | *O servidor demorou demais.* |
| servidor com defeito (5xx) | *O servidor está com problema (erro 503).* |

Antes de falar com o servidor a chave é **limpa e conferida** no próprio
programa, porque os erros mais comuns não parecem erros da cadeira: um espaço ou
quebra de linha que veio junto na cópia (o servidor compara a chave exatamente e
responderia "inválida" para uma chave certa), aspas de um trecho copiado, ou ter
colado **a sessão do navegador** em vez da chave — que é longa e vem do mesmo
lugar. Cada um tem a sua mensagem. A chave limpa é a que vai para o campo, para
que o *Salvar* não grave a quebra de linha.

O `capture.log` ganha uma linha por tentativa — `[conta] conectar recusado: HTTP
401 em https://…` — **sem a chave**, para distinguir chave errada de endereço
errado quando alguém diz que "não acontece nada".

### Gols que faltam na linha do tempo

O placar são dois números grandes e quase sempre certos; um gol é uma linha de
texto pequena no meio de várias, e o leitor pode perder uma. Por isso, quando a
lista tem **menos gols do que o placar**, o programa não só avisa: ele **pergunta
de novo, de forma estreita**, ao leitor — *"o placar diz que o time da esquerda
fez 2, mas só achei 1 (Ytalo, 25'). Ache o que falta."*

- **Só quando discordam.** Uma segunda chamada por lado que ficou curto, e nenhuma
  se a lista bate com o placar.
- **Achar nada é uma resposta aceita.** O leitor é instruído a devolver lista
  vazia em vez de inventar um gol para fechar a conta, e um nome inventado
  gravado como fato é pior que um gol faltando com aviso.
- **Só entra o que é novo, e no máximo o que falta.** Um gol que já estava na
  lista (mesmo minuto e jogador) é a primeira leitura se repetindo, e três gols
  para um buraco de um é sinal de que está chutando.
- **O que foi achado numa segunda leitura aparece no cartão:** *"Gol de KEKÉ (77')
  achado numa segunda leitura — confira."*

**Dois "77'" na mesma tela.** Quando há um gol e uma troca no mesmo minuto, o jogo
os desenha sob **dois círculos de minuto separados**, um embaixo do outro. A
regra antiga — *"triângulo logo abaixo de uma bola, no mesmo minuto, é
assistência"* — se aplicava literalmente à troca, e o leitor era empurrado a lê-la
como assistência do gol. Agora cada círculo é um grupo (`group`), a assistência
tem de estar **no mesmo círculo** da bola, e o prompt traz esta tela como exemplo
resolvido.

**O que ficou no log.** Cada leitura da tela de eventos escreve uma linha:

`[eventos] placar 2-0 | lido: 1:25:home:goal:YTALO | 1:25:home:assist:IAGO DIAS | 2:77:home:goal:KEKÉ | … | avisos: …`

É o que o leitor devolveu *antes* de qualquer coisa aqui mexer. Quando falta um
gol, esta linha diz se o leitor nunca o viu ou se algo depois o perdeu — e sem
ela a única evidência é a lembrança da tela.

**Quem entra na partida (regra de time).** Do **outro time** só entra o **autor do
gol** — sem assistência, sem substituição, sem cartão. Do **seu time** entram
gols, assistências, substituições e **cartões** (amarelo, 2º amarelo, vermelho).
Se o lado do seu clube não puder ser estabelecido, nenhum cartão é lançado a
ninguém.

**Gol que não pode ser gol.** Um nome que aparece como gol mas cujo minuto não
combina com a tela (por exemplo, um jogador que só aparece numa substituição) é
descartado ou marcado com aviso. Os artilheiros e cartões lidos aparecem no cartão
de confirmação **antes** de salvar, para conferir de relance.

**Editar a escalação.** Ao abrir "Editar" numa partida salva, a escalação volta
com a formação e os titulares. Em partidas já salvas sem titulares, eles são
recuperados dos jogadores com desempenho que começaram em campo; salve uma vez
para fixar.

**Cartões: não verificado.** Os ícones de cartão nunca foram vistos numa tela real
— falta uma captura da tela de eventos com um cartão para confirmar a leitura.

**Não verificado:** isto foi testado com um leitor *simulado*, reproduzindo a sua
tela. Não há acesso ao modelo de visão de verdade neste ambiente, então não se
sabe se a segunda pergunta de fato acha o gol que a primeira perdeu.

### Quando o registro é recusado (cartão vermelho)

Um 403 do servidor não é uma coisa só, e o programa antigo tratava todos como
*"esta chave não pode fazer isso — gere outra"*. Agora ele separa:

| Cartão | Quando | O que fazer |
|---|---|---|
| **Esta chave não pode fazer isso** | o servidor respondeu `DEVICE_SCOPE`: a *chave* não tem permissão | gerar outra no site |
| **A temporada escolhida não existe mais** | a temporada das configurações não é desta carreira ou foi substituída — o caso comum é a carreira ter passado para uma temporada nova no app | escolher de novo em Configurações e apertar `Alt+0` |
| **O servidor recusou esta operação** | qualquer outro 403 | conferir carreira e temporada |

No caso da temporada o programa **pergunta ao servidor o que a carreira tem
agora** e mostra: *"Esta carreira tem agora: 2025, 2026, 2027"*. E todos dizem
que **o rascunho foi mantido** — o medo ao ver um cartão vermelho no fim da
partida é ter perdido o jogo, e ele não se perde: só é apagado quando o registro
dá certo.

O programa **não troca a temporada sozinho**. Registrar uma partida numa
temporada que ninguém escolheu seria gravar o jogo no lugar errado, em silêncio.

### Quando o overlay não aparece: o que mandar

Duas informações resolvem a maior parte dos casos, e o programa agora as dá:

- **A versão.** É o primeiro item do menu da bandeja (*"FC Career Hub 0.6.5"*).
  Um instalador bloqueado pelo navegador, ou nunca executado, deixa você na
  versão anterior sem nenhuma pista visível — e as correções só valem na versão
  em que entraram.
- **O `capture.log`** (bandeja → *Abrir a pasta de diagnóstico*). A cada minuto,
  no máximo, quando um aviso é mostrado, ele ganha uma linha assim:

  `[overlay] aviso "Modo automático ligado" | windows: estado=3 (exclusive) | hud: visivel=true topo=true minimizada=false foco=false 1920x1080@0,0 | painel: nao existe | tela: 1920x1080@0,0 escala=1`

  O `estado` é o que o Windows diz sobre a tela naquele instante (3 = jogo em
  tela cheia exclusiva; 2 = janela em tela cheia, que **não** é problema). O
  resto diz se as janelas do programa se acham no topo.

O programa **só registra isso, não decide nada a partir disso**. Ele chegou a ter
uma regra do tipo "tela cheia exclusiva ⇒ avisar e não abrir o painel", e ela foi
retirada: o overlay foi fotografado funcionando por cima de um jogo que o usuário
chama de tela cheia, então essa conclusão não é algo que o programa possa supor.

### Depois do Alt+Tab

"Sempre no topo" não é um posto permanente, é uma faixa: toda janela que pede
isso fica nela, e dentro dela manda quem afirmou por último. Um jogo que se fixa
de novo ao voltar do Alt+Tab — a maioria dos que rodam sem bordas faz isso —
sobe acima de janelas que pediram uma vez só, ao abrir. É exatamente o sintoma:
o overlay funcionava até você sair do jogo e voltar, e depois ficava por baixo.

Por isso as janelas do programa reafirmam a posição **a cada segundo** enquanto
estão na tela, sem ativar nada: o painel de avisos nunca pode tirar uma tecla do
jogo.

Esse é **um** jeito de sumir. Há outro, que da cadeira parece igual: o aviso
continua por cima, mas **não cobre mais a tela do jogo**, porque a resolução
mudou por baixo dele. Um jogo em tela cheia costuma trocar a resolução do
monitor ao entrar e ao voltar do Alt+Tab, e o Windows redimensiona e reposiciona
as outras janelas junto. Então, a cada segundo, o programa também confere se a
janela de avisos **ainda está onde deveria** e **ainda está visível**, e
corrige se o sistema a moveu, redimensionou ou escondeu. Uma mudança de
resolução ou de monitores o faz seguir a tela na hora.

O que acontece com ela fica no `capture.log`, linha a linha:

```
[hud] hide 1920x1080@0,0
[tela] resolucao ou escala mudou
[hud] resize 1280x720@0,0
[hud] fora do lugar: 1280x720@0,0 → 1920x1080@0,0
```

Se ainda sumir depois do Alt+Tab, essa sequência diz qual dos dois foi — e não
é preciso adivinhar.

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

## Um só atalho para todas as telas (`Alt+Q`)

Aperte `Alt+Q` em qualquer tela de captura. O cliente tira a faixa do título,
lê localmente (o mesmo olho do modo automático), diz qual tela é e manda para o
leitor certo — escalação, desempenho do jogador, fim de jogo ou eventos. Os
sons são os de sempre: um toque curto ao começar, o de pronto ao terminar, o de
aviso/erro se algo falhar. Se a tela não for reconhecida, o app avisa e não
salva nada. `Alt+0` continua registrando a partida. Os atalhos antigos
(`Alt+1` a `Alt+4`) seguem valendo, para forçar um leitor específico.

**Não verificado no Windows:** a reconhecimento usa a mesma leitura do modo
automático, que já funciona com a sua tela; o atalho em si não foi pressionado
num jogo de verdade neste ambiente.

## Partida incompleta vira rascunho no site

`Alt+0` não recusa mais uma partida por faltar algo. O que foi lido é enviado e
o site decide:

- **Competição, adversário e placar presentes:** a partida entra normal. Se
  faltar só o mando de campo ou a escalação, ela entra com o que há e você ajusta
  no editor.
- **Falta algo crucial (competição, adversário ou placar):** a partida fica
  salva como **rascunho**, com tudo o que foi lido. Ela aparece em
  *Partidas → Rascunhos de partida*, fora das contagens e das estatísticas. Abra,
  complete e salve: ela vira partida e entra nas estatísticas.
- **Nada lido:** nada é enviado.

O cartão de confirmação diz o que falta antes de enviar e, depois, que foi salva
como rascunho.

**Sobre "não leu escalação nem competição":** a competição e os 11 vêm da tela
da escalação *antes* da partida. Se o `Alt+Q` só foi apertado nas telas de depois
do jogo, essas duas coisas nunca foram lidas — não é um erro de leitura. Aperte
`Alt+Q` na tela de escalação antes do apito para que entrem. Não foi possível
confirmar isto com o seu log.

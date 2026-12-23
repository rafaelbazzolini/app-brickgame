# Regras do Brick Pocket

## Implementação anterior

O projeto já tinha cinco jogos independentes no mesmo tabuleiro LCD de 10 × 20, controles por toque e teclado e um APK Android que executa o HTML, CSS e JavaScript localmente. Não havia modalidades de tanques, tiro espacial, preenchimento por tiros, Frogger ou quebra de blocos com duas raquetes. Tênis de mesa é um duelo, não uma variante de Quebra-tijolos.

A implementação anterior multiplicava diversas recompensas por nível e velocidade, usava pontos ou tempo de maneira desigual para avançar, e consumia no máximo um passo de jogo por quadro. A seleção mostrava apenas número e título sobre o tabuleiro e aplicava as mesmas preferências iniciais a todos os jogos. Esta revisão mantém os controles, opções, temas, recordes existentes e o empacotamento Android.

## Regras em vigor

As letras A–E são identificadores **do aplicativo**, não o mapeamento de uma ROM. Nível e velocidade vão de **1 a 10**, partem de 1 em instalações novas e são escolhidos separadamente por jogo. As travas impedem somente avanços automáticos. Mudar a velocidade nas opções durante uma pausa aplica o novo intervalo ao retomar; a mudança manual de nível não recria o tabuleiro em andamento.

Na seleção, o próprio tabuleiro funciona como prévia, com a letra e o nome sobre a grade. O botão grande ou DOWN / MODE avança, UP volta, LEFT ajusta SPEED, RIGHT ajusta LEVEL e START inicia. O visor não tem botões nem seletores próprios.

| Jogo | Pontos | LEVEL e dificuldade | SPEED e intervalo de movimento |
| --- | --- | --- | --- |
| A · Blocos clássico | 100 / 300 / 700 / 1.500 por 1 / 2 / 3 / 4 linhas eliminadas **juntas**. Quatro linhas separadas valem 400. Sem pontos por encaixe, movimento, giro ou queda; sem multiplicadores ou bônus modernos. | Fixo durante a partida. Nível 1 vazio; níveis 2–10 começam respectivamente com 1/1/2/2/3/3/4/4/5 linhas incompletas na base, com um poço alinhado de duas colunas. | +1 a cada 10.000 pontos acumulados a partir do SPEED inicial, até 10, salvo trava. Um passo por 800 / 700 / 600 / 500 / 425 / 350 / 275 / 210 / 150 / 100 ms (SPEED 1–10). |
| B · Cobrinha | 100 por alimento; cresce um segmento, sem bônus ou multiplicadores. | +1 a cada 2.000 pontos, até 10. Nível 1 livre; níveis 2–4 têm poucos obstáculos, 5–7 têm dificuldade intermediária e 8–10 têm padrões mais complexos. Obstáculos são opcionais e não são inseridos sobre a cobra, o alimento ou em posições que isolem caminhos alcançáveis. | +1 a cada 1.000 pontos, até 10, independente do LEVEL. Intervalos em ms: 500 / 450 / 400 / 350 / 300 / 250 / 220 / 190 / 160 / 130. |
| C · Corrida | 100 por veículo que sai pela parte inferior da pista. Sem pontos por tempo, quadro, colisão ou aceleração. | +1 a cada 5 ultrapassagens. Novos carros aparecem a cada 9/9/8/8/7/7/7/6/6/6 passos, conforme o nível. Terminar LEVEL 10 volta para 1, desde que o nível não esteja travado. Cinco vidas. | +1 ao fechar um ciclo de nível, salvo trava. 310 ms iniciais, redução de 18 ms por incremento, mínimo de 100 ms inclusive com aceleração. Acelerar multiplica o intervalo por 0,63; frear por 1,52. |
| D · Quebra-tijolos | 100 por tijolo destruído; sem multiplicadores. | +1 a cada 8 tijolos. Parede inicial de 4 a 7 linhas conforme o nível inicial; raquete de 3 células, reduzida para 2 a partir do nível 6. Vitória quando a parede acaba; cinco vidas. | +1 a cada 16 tijolos. 190 ms iniciais, redução de 12 ms por incremento, mínimo de 80 ms. |
| E · Tênis de mesa | 10 × LEVEL por devolução do jogador, mais 20% dos pontos da rodada ao vencer, arredondados. SPEED não multiplica pontos. | +1 por rodada vencida. A CPU reage a cada 4/4/4/3/3/3/3/2/2/2 passos na parte superior. Cada lado tem quatro reservas mais a vida em jogo. | +1 a cada 2 rodadas vencidas. 210 ms iniciais, redução de 13 ms por incremento, mínimo de 90 ms. |

O visor mantém o SCORE atual e o HI-SCORE individual. A Corrida mantém o contador visual de seis dígitos do app anterior: o SCORE reinicia visualmente após 999.999, mas o total usado para o recorde não é truncado. Os recordes anteriores são preservados, mesmo se obtidos com uma regra antiga. São mantidos no armazenamento local do mesmo navegador ou instalação Android, sem sincronização entre aparelhos.

## O que é histórico e o que é balanceamento

- **Observado no aparelho físico, conforme os dados fornecidos pelo usuário:** Corrida, 100 por ultrapassagem; Blocos, 100 para uma linha e 300 para duas simultâneas. A série relatada de 900 a 10.200 pontos com LEVEL/SPEED 1/1 não indica avanço por esses marcos. Essa observação vale para aquele aparelho e não demonstra que todas as ROMs se comportam assim.
- **Referência histórica não oficial:** relatos de jogadores de modelos antigos descrevem +1 SPEED a cada 10.000 pontos. O app adota essa regra para Blocos quando SPEED está destravado, sem tratá-la como especificação confirmada pelo fabricante.
- **Documentado:** o [manual 18221, p. 36](https://verk.online/manuals/18221.pdf#page=36) descreve seleção por letras e ajustes separados de velocidade e dificuldade. O [manual complementar](https://www.jedinecnezbozi.cz/fotky61087/fotov/_ps_173navod_elektronickahra.pdf) também descreve jogos por letras, mas usa L para o jogo de blocos. Nenhum dos dois valida a tabela de pontuação ou a curva usada no app.
- **Estimado para balanceamento:** 700 e 1.500 para triplas e quádruplas; 100 por alimento (inspirado em referências históricas do Brick Game, sem confirmação oficial) ou tijolo; pontos e bônus do Tênis; os limites 1–10, curvas em milissegundos, demais limiares de progressão, obstáculos e comportamento dos adversários.
- **Pendente de confirmação no E-9999:** pontos por três/quatro linhas, intervalos reais, inicialização em níveis altos, condições de mudança de nível e velocidade nos cinco jogos. Os vídeos [Corrida](https://www.youtube.com/watch?v=xajp-FcqFvI) e [Blocos: duas linhas](https://www.youtube.com/watch?v=I7rxHShcouA&t=69s) / [Blocos: perto de 10.000 pontos](https://www.youtube.com/watch?v=I7rxHShcouA&t=643s) são as referências indicadas, mas a reprodução não ficou disponível para conferência independente nesta revisão.

## Configuração e verificação

Edite [game-config.js](../game-config.js) para ajustar identificação, valores, limites, intervalos e dificuldade. Cada eixo de progressão pode ser fixo (sem regra) ou configurado com um evento e um limiar. Os eventos disponíveis são `lines`, `food`, `brick`, `overtake`, `round`, `levelCycle`, `score` e `time` (milissegundos de partida ativa). Uma variante pode fornecer `{ id, name, rules }` para substituir seções inteiras da configuração; o seletor MODE em OPTIONS só aparece antes da partida quando há alguma variante cadastrada, e o recorde da variante é separado. Não há variantes de Blocos implementadas nesta versão. Em Blocos, `progression.speed` configura `enabled`, `event: 'score'`, `every: 10000` e `increment: 1`; `speed.min` e `speed.max` definem os limites. Pontos ganhos durante a trava não avançam o contador de SPEED. Para uma futura variante progressiva, `speed: { event: 'lines', every: 20 }` pode ser usado sem alterar o LEVEL.

O motor usa tempo decorrido e consome todos os passos de movimento que couberem no intervalo acumulado; limita a recuperação de quadros muito atrasados para não simular grandes rajadas de jogadas. Tempo de pausa não conta.

Execute `node --test tests/game-rules.test.cjs` para validar as regras sem dependências.
Para verificar o menu no Chrome/Chromium, execute `CHROME=/caminho/para/chrome node tests/menu-browser.cjs`.

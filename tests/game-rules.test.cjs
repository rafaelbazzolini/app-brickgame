const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = ['game-config.js','game.js']
  .map(file => readFileSync(resolve(__dirname, '..', file), 'utf8')).join('\n');

function loadGame(storage = new Map()) {
  const nodes = new Map();
  function element() {
    return {
      value: '', children: [], dataset: {}, style: { setProperty() {} }, classList: { toggle() {} },
      add() {}, appendChild(child) { this.children.push(child); }, addEventListener() {}, focus() {},
      getContext: () => ({ canvas: {}, fillRect() {}, clearRect() {}, drawImage() {} }),
      setAttribute(key, value) { this[key] = value; },
      getAttribute(key) { return this[key]; },
    };
  }
  function get(id) {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  }
  const context = vm.createContext({
    assert, document: {
      getElementById: get, querySelector: get, querySelectorAll: () => [],
      addEventListener() {}, createElement: element, body: element(),
    },
    window: { addEventListener() {} }, navigator: {}, Option: function () {},
    localStorage: { getItem: key => storage.get(key), setItem: (key,value) => storage.set(key,value) },
    performance: { now: () => 0 }, requestAnimationFrame() {},
  });
  vm.runInContext(source, context);
  return code => vm.runInContext(code, context);
}

test('Blocos: tabela por eliminação simultânea, sem multiplicadores nem pontos por encaixe', () => {
  loadGame()(`
    function clear(count) {
      grid = Array.from({length:20}, () => Array(10).fill(0));
      for (let y = 20 - count; y < 20; y++) grid[y].fill(1,1);
      piece = {cells:[[0,0],[0,1],[0,2],[0,3]],x:0,y:16};
      drop();
    }
    level = speed = 10;
    for (const [lines, points] of [[0,0],[1,100],[2,300],[3,700],[4,1500]]) {
      score = 0;
      clear(lines);
      assert.equal(score, points);
    }
    score = 0;
    for (let i = 0; i < 4; i++) clear(1);
    assert.equal(score, 400);
    reset();
    addScore(9900);
    clear(1); clear(1); clear(1);
    assert.equal(score, 10200);
    assert.equal(level, 1);
    assert.equal(speed, 2);
  `);
});

test('Blocos: SPEED sobe a cada 10.000 pontos, respeitando ajuste inicial, limite e trava', () => {
  loadGame()(`
    const boardBefore = grid;
    addScore(9900); assert.equal(speed, 1);
    addScore(100); assert.equal(speed, 2);
    assert.equal(movementInterval(), 700);
    addScore(500); assert.equal(speed, 2);
    addScore(9500); assert.equal(speed, 3);
    assert.equal(grid, boardBefore);
    assert.equal(level, 1);
    perform('start'); perform('start'); perform('start');
    assert.equal(speed, 3);
    saveStartingSetting('speed', 5);
    reset(); assert.equal(speed, 5); assert.equal(score, 0);
    addScore(10000); assert.equal(speed, 6);
    addScore(90000); assert.equal(speed, 10);
    reset();
    prefs.lockSpeed = true;
    addScore(10000); assert.equal(speed, 5);
    prefs.lockSpeed = false;
    games.stack.progression.speed.enabled = false;
    addScore(10000); assert.equal(speed, 5);
  `);
});

test('Blocos: curva exata, área de spawn segura e estratégia opcional de 20 linhas', () => {
  loadGame()(`
    for (let value = 1; value <= 10; value++) {
      saveStartingSetting('level', value);
      saveStartingSetting('speed', value);
      reset();
      assert.equal(grid.filter(row => row.some(Boolean)).length, gameConfig().difficulty.initialRows[value - 1]);
      assert.ok(grid.every(row => row.includes(0)));
      assert.ok(fits(piece.cells,piece.x,piece.y));
      assert.equal(movementInterval(), [800,700,600,500,425,350,275,210,150,100][value - 1]);
    }
    games.stack.progression.speed = { event: 'lines', every: 20 };
    speed = 1;
    for (let i = 0; i < 4; i++) earn('lines',4);
    assert.equal(speed,1);
    earn('lines',4);
    assert.equal(speed,2);
    assert.equal(level,10);
  `);
});

test('Cobrinha: 100 por alimento, progressão independente, obstáculos e colisão', () => {
  loadGame()(`
    mode = 'snake'; reset();
    const initialLength = snake.length;
    food = [4,9]; moveSnake();
    assert.equal(score,100);
    assert.equal(snake.length, initialLength + 1);
    assert.ok(occupies(snakeReachableCells(obstacles), ...food));
    assert.ok(!occupies(snake, ...food));
    for (let i = 2; i <= 180; i++) {
      earn('food');
      assert.equal(level, Math.min(10, 1 + Math.floor(i / 20)));
      assert.equal(speed, Math.min(10, 1 + Math.floor(i / 10)));
      assert.equal(movementInterval(), [500,450,400,350,300,250,220,190,160,130][speed - 1]);
    }
    assert.equal(score, 18000);
    assert.equal(snake.length, initialLength + 1);
    assert.ok(!obstacles.some(([x,y]) => occupies(snake,x,y) || (food[0] === x && food[1] === y)));
    prefs.disableSnakeObstacles = true; updatePreferences(); assert.equal(obstacles.length,0);
    snake = [[0,0]]; queued = vectors.up; moveSnake(); assert.equal(state,'over');
  `);
});

test('Cobrinha: configurações iniciais, pausa e corredores em transições de dificuldade', () => {
  loadGame()(`
    mode = 'snake';
    saveStartingSetting('level', 6);
    saveStartingSetting('speed', 8);
    reset(); perform('start');
    addScore(2000);
    perform('start');
    assert.equal(state, 'paused');
    perform('start');
    assert.equal(level, 7); assert.equal(speed, 10); assert.equal(score, 2000);
    reset();
    assert.equal(level, 6); assert.equal(speed, 8); assert.equal(score, 0);

    games.snake.difficulty.obstacles = Array.from({length: 10}, (_, x) => [x,5]);
    level = 10;
    obstacles = [];
    food = [4,1];
    updateSnakeObstacles();
    assert.equal(obstacles.length, 9);
    assert.ok(occupies(snakeReachableCells(obstacles), ...food));
  `);
});

test('Corrida: só ultrapassagem pontua, ciclo 10 → 1 e quinta colisão encerra', () => {
  loadGame()(`
    mode = 'road'; reset(); perform('start');
    cars = [{ lane:1,y:19 }];
    moveRoad(); assert.equal(score,100);
    moveRoad(); assert.equal(score,100);
    level = 10; progress.level = 4;
    cars = [{ lane:1,y:19 }];
    moveRoad(); assert.equal(score,200); assert.equal(level,1); assert.equal(speed,2);
    for (let i = 0; i < 5; i++) { cars = [{lane,y:roadPlayerRow}]; roadCollision(); }
    assert.equal(lives,0); assert.equal(state,'over'); assert.equal(score,200);
  `);
});

test('Quebra-tijolos: pontua uma vez, evolui por tijolos, tem 5 vidas e pode vencer', () => {
  loadGame()(`
    mode = 'breaker'; reset(); perform('start');
    bricks = [[1,2],[8,8]];
    ball = {x:0,y:3,dx:1,dy:-1,served:true,ticks:0};
    moveBall(); assert.equal(score,100);
    moveBall(); assert.equal(score,100);
    progress.level = 7; progress.speed = 15; earn('brick');
    assert.equal(level,2); assert.equal(speed,2);
    for (let i = 0; i < 5; i++) {
      ball = {x:0,y:19,dx:1,dy:1,served:true,ticks:0}; moveBall();
    }
    assert.equal(state,'over');
    perform('start');
    bricks = [[1,2]]; ball = {x:0,y:3,dx:1,dy:-1,served:true,ticks:0};
    moveBall(); assert.equal(state,'won'); assert.equal(score,100);
  `);
});

test('Tênis: devolução e bônus, intervalos independentes e travas', () => {
  loadGame()(`
    mode = 'duel'; reset(); perform('start');
    ball = {x:5,y:17,dx:1,dy:1,served:true,ticks:0};
    moveBall(); assert.equal(score,10);
    winDuelRound(); assert.equal(score,12); assert.equal(level,2); assert.equal(speed,1);
    winDuelRound(); assert.equal(level,3); assert.equal(speed,2);
    prefs.lock = prefs.lockSpeed = true;
    winDuelRound(); winDuelRound(); assert.equal(level,3); assert.equal(speed,2);
    for (let i = 0; i < 5; i++) {
      ball = {x:0,y:19,dx:1,dy:1,served:true,ticks:0}; moveBall();
    }
    assert.equal(state,'over');
  `);
});

test('Recordes sobrevivem ao recarregamento e não se misturam entre jogos e variantes', () => {
  const storage = new Map([['brick-records', '{"snake":200}']]);
  loadGame(storage)(`
    earn('lines', 2); reset(); earn('lines', 1);
    assert.equal(records.stack,300);
    games.stack.variations.push({id:'test',name:'Test',rules:{}});
    prefs.gameSettings.stack = {variation:'test'};
    reset(); earn('lines', 4);
    assert.equal(records['stack:test'],1500);
    assert.equal(records.stack,300);
  `);
  loadGame(storage)(`
    assert.equal($('highScore').getAttribute('aria-label'),'000300');
    perform('down');
    assert.equal(mode,'snake');
    assert.equal($('highScore').getAttribute('aria-label'),'000200');
  `);
});

test('Pausa, retomada, repetição por tempo e navegação preservam o estado', () => {
  loadGame()(`
    perform('start');
    animate(400); animate(800); assert.equal(piece.y,1);
    perform('start'); animate(9000); assert.equal(piece.y,1);
    perform('start'); animate(400); animate(800); assert.equal(piece.y,2);
    perform('reset');
    assert.equal(piece.y,0); assert.equal(state,'ready');
    saveStartingSetting('speed', 10);
    reset(); perform('start'); animate(500); assert.equal(piece.y,5);
    perform('reset');
    perform('up'); assert.equal(mode,'duel');
    perform('down'); assert.equal(mode,'stack');
    assert.equal(speed,10);
  `);
});

test('Blocos: segurar para baixo só acelera a peça em que o botão foi pressionado', () => {
  loadGame()(`
    let pending;
    globalThis.setTimeout = callback => { pending = callback; return 1; };
    globalThis.clearTimeout = () => { pending = null; };
    function repeatDown() {
      const callback = pending;
      pending = null;
      callback();
    }
    $('settings').hidden = true;
    perform('start');
    piece = {cells:[[0,0]],x:0,y:18};
    pressControl('ArrowDown', 'down');
    assert.equal(piece.y, 19);
    repeatDown();
    assert.equal(piece.y, 0);
    repeatDown();
    pressControl('ArrowDown', 'down');
    assert.equal(piece.y, 0);
    assert.equal(pending, null);
    releaseControl('ArrowDown');
    pressControl('ArrowDown', 'down');
    assert.equal(piece.y, 1);
    releaseControl('ArrowDown');
  `);
});

test('Ajustes: zerar recorde exige confirmação e só afeta o jogo selecionado', () => {
  const storage = new Map([['brick-records', JSON.stringify({ stack: 100, snake: 200 })]]);
  loadGame(storage)(`
    recordSelector.value = 'snake';
    $('resetRecord').onclick();
    $('cancelResetRecord').onclick();
    $('confirmResetRecord').onclick();
    assert.equal(records.snake, 200);
    $('resetRecord').onclick();
    $('confirmResetRecord').onclick();
    assert.equal(records.snake, undefined);
    assert.equal(records.stack, 100);
  `);
  loadGame(storage)(`
    assert.equal(records.snake, undefined);
    assert.equal(records.stack, 100);
  `);
});

test('A queda tem o mesmo número de passos a 30, 60 e 120 FPS', () => {
  for (const fps of [30,60,120]) {
    loadGame()(`
      saveStartingSetting('speed', 10);
      reset(); perform('start');
      const frames = ${fps};
      for (let frame = 1; frame <= frames; frame++) animate(frame * 1000 / frames);
      assert.equal(piece.y, 10);
    `);
  }
});

test('O tabuleiro não é redesenhado entre passos de movimento', () => {
  loadGame()(`
    let redraws = 0;
    board.clearRect = () => { redraws++; };
    perform('start');
    redraws = 0;
    animate(200); animate(400); animate(600);
    assert.equal(redraws,0);
    animate(800);
    assert.equal(redraws,1);
    prefs.showTimer = true;
    animate(1000);
    assert.equal(redraws,1);
    assert.equal($('time').getAttribute('aria-label'),'00:01');
  `);
});

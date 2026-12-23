const $ = (id) => document.getElementById(id);
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const savedPrefs = read('brick-prefs', {});
const prefs = { sound: false, showTimer: true, expandDisplay: false, plainBackground: false, vibrate: true, quick: true, lock: false, lockSpeed: false, disableSnakeObstacles: false, skin: 0, ...savedPrefs };
const togglePreferences = ['sound','vibrate','quick','lock','lockSpeed','showTimer','expandDisplay','plainBackground','disableSnakeObstacles'];
const oldSettingOffset = savedPrefs.zeroBased ? 0 : 1;
prefs.startLevel = Number(savedPrefs.startLevel) - oldSettingOffset;
prefs.startSpeed = Number(savedPrefs.startSpeed) - oldSettingOffset;
prefs.zeroBased = true;
prefs.gameSettings = savedPrefs.gameSettings ?? {};
const records = read('brick-records', {});
const shapes = [
  [[0,0],[1,0],[2,0],[3,0]], [[0,0],[1,0],[0,1],[1,1]],
  [[0,0],[1,0],[2,0],[1,1]], [[0,0],[1,0],[2,0],[0,1]],
  [[0,0],[1,0],[2,0],[2,1]], [[0,0],[1,0],[1,1],[2,1]],
  [[1,0],[2,0],[0,1],[1,1]],
];
const vectors = { up: [0,-1], down: [0,1], left: [-1,0], right: [1,0] };
const roadCar = [[0,0],[-1,1],[0,1],[1,1],[0,2],[-1,3],[1,3]];
const roadPlayerRow = 16;
let mode = 'stack', state, score, level, speed, elapsed, debt;
let progress, nextCarAt;
let grid, piece, upcoming, snake, heading, queued, food, obstacles, lane, cars, distance;
let paddle, opponent, ball, bricks, lives, playerLives, opponentLives, roundPoints, roadBoost;
let audio;

async function beep(frequency) {
  if (!prefs.sound) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  audio ??= new Audio();
  if (audio.state !== 'running') await audio.resume();
  if (!prefs.sound) return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.18, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.08);
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.09);
}
function feedback(frequency = 300) {
  beep(frequency).catch(() => {});
  if (prefs.vibrate) navigator.vibrate?.(14);
}
function gameConfig(id = mode) {
  const game = games[id];
  const selected = game.variations.find(variant => variant.id === prefs.gameSettings[id]?.variation);
  return selected ? { ...game, ...selected.rules } : game;
}
function recordKey(id = mode) {
  const variation = games[id].variations.find(item => item.id === prefs.gameSettings[id]?.variation);
  return variation ? id + ':' + variation.id : id;
}
function settingValue(value, range) {
  return Number.isFinite(value) ? Math.max(range.min, Math.min(range.max, Math.round(value))) : range.initial;
}
function startingSetting(axis) {
  const legacy = axis === 'level' ? prefs.startLevel : prefs.startSpeed;
  return settingValue(prefs.gameSettings[mode]?.[axis] ?? legacy, gameConfig()[axis]);
}
function saveStartingSetting(axis, value) {
  const settings = prefs.gameSettings[mode] ?? (prefs.gameSettings[mode] = {});
  settings[axis] = settingValue(value, gameConfig()[axis]);
}

function reset() {
  state = 'ready';
  score = elapsed = debt = 0;
  progress = { level: 0, speed: 0 };
  level = startingSetting('level');
  speed = startingSetting('speed');
  grid = Array.from({length:20}, () => Array(10).fill(0));
  if (mode === 'stack') {
    const difficulty = gameConfig().difficulty;
    const rows = difficulty.initialRows[level - gameConfig().level.min];
    const gap = Math.floor(Math.random() * (11 - difficulty.openColumns));
    for (let y = grid.length - rows; y < grid.length; y++) {
      grid[y].fill(1);
      grid[y].fill(0, gap, gap + difficulty.openColumns);
    }
  }
  upcoming = randomShape();
  spawn();
  snake = [[4,10],[4,11],[4,12]];
  heading = queued = vectors.up;
  food = undefined;
  obstacles = [];
  updateSnakeObstacles();
  placeFood();
  lane = 0;
  cars = [{lane: 1, y: 0}, {lane: 1, y: 9}];
  distance = 0;
  nextCarAt = games.road.difficulty.spawnEvery[level - games.road.level.min];
  roadBoost = 0;
  lives = gameConfig().difficulty.lives ?? 0;
  playerLives = opponentLives = gameConfig().difficulty.reserves ?? 0;
  roundPoints = 0;
  const wallRows = mode === "breaker" ? gameConfig().difficulty.wallRows[level - gameConfig().level.min] : 0;
  bricks = Array.from({length:wallRows * 8}, (_,i) => [i%8+1, Math.floor(i/8)+2]);
  resetBall();
  draw();
}
function rotateCells(cells) {
  const maxY = Math.max(...cells.map(([,y]) => y));
  return cells.map(([x,y]) => [maxY-y,x]);
}
function randomShape() {
  const index = Math.floor(Math.random() * shapes.length);
  const rotationCount = [2,1,4,4,4,2,2][index];
  let cells = shapes[index];
  for (let turns = Math.floor(Math.random() * rotationCount); turns > 0; turns--) {
    cells = rotateCells(cells);
  }
  return cells;
}
function spawn() {
  piece = { cells: upcoming, x: 3, y: 0 };
  upcoming = randomShape();
}
function fits(cells, x, y) {
  return cells.every(([dx,dy]) => x+dx >= 0 && x+dx < 10 && y+dy >= 0 && y+dy < 20 && !grid[y+dy][x+dx]);
}
function advanceProgress(event, amount) {
  const config = gameConfig();
  for (const axis of ['level','speed']) {
    const rule = config.progression[axis];
    const locked = axis === 'level' ? prefs.lock : prefs.lockSpeed;
    if (locked || rule?.event !== event || rule.enabled === false) continue;
    progress[axis] += amount;
    while (progress[axis] >= rule.every) {
      progress[axis] -= rule.every;
      if (axis === 'level') {
        if (level < config.level.max) {
          level++;
          updateSnakeObstacles();
        } else if (rule.wrap) {
          level = config.level.min;
          advanceProgress('levelCycle', 1);
        }
      } else {
        speed = Math.min(config.speed.max, speed + (rule.increment ?? 1));
      }
    }
  }
}
function earn(event, amount = 1) {
  const rules = gameConfig().scoring;
  const base = event === 'lines' ? rules.lines[amount] : rules[event] * amount;
  const points = base * (rules.levelMultiplier ? level : 1) * (rules.speedMultiplier ? speed : 1);
  addScore(points);
  if (mode === 'duel') roundPoints += points;
  advanceProgress(event, amount);
}
function addScore(points) {
  score += points;
  const key = recordKey();
  if (score > (records[key] ?? 0)) {
    records[key] = score;
    save('brick-records', records);
  }
  advanceProgress('score', points);
}
function winDuelRound() {
  addScore(Math.round(roundPoints * gameConfig().scoring.roundBonus));
  roundPoints = 0;
  advanceProgress('round', 1);
  playerLives = opponentLives = gameConfig().difficulty.reserves;
  resetBall();
  feedback(660);
}
function finish(won = false) {
  state = won ? 'won' : 'over';
  feedback(won ? 660 : 130);
}
function drop(quick = false) {
  if (quick) while (fits(piece.cells, piece.x, piece.y+1)) piece.y++;
  if (!quick && fits(piece.cells, piece.x, piece.y+1)) { piece.y++; return; }
  for (const [x,y] of piece.cells) grid[piece.y+y][piece.x+x] = 1;
  grid = grid.filter(row => !row.every(Boolean));
  const cleared = 20 - grid.length;
  for (let i = 0; i < cleared; i++) grid.unshift(Array(10).fill(0));
  if (cleared) { earn('lines', cleared); feedback(520); }
  spawn();
  if (!fits(piece.cells, piece.x, piece.y)) finish();
}
function occupies(cells, x, y) {
  return cells.some(([cx,cy]) => cx === x && cy === y);
}
function snakeReachableCells(walls) {
  const cellKey = ([x,y]) => y * 10 + x;
  // The tail can move out of the way on the next non-eating step.
  const visited = new Set([...walls, ...snake.slice(0,-1), snake[0]].map(cellKey));
  const reachable = [snake[0]];
  for (const [x,y] of reachable) {
    for (const [dx,dy] of Object.values(vectors)) {
      const next = [x + dx, y + dy];
      const [nx,ny] = next;
      const key = cellKey(next);
      if (nx < 0 || nx >= 10 || ny < 0 || ny >= 20 || visited.has(key)) continue;
      visited.add(key);
      reachable.push(next);
    }
  }
  return reachable;
}
function updateSnakeObstacles() {
  if (mode !== 'snake') return;
  const config = gameConfig();
  const count = config.difficulty.obstacleCount[level - config.level.min];
  const pattern = prefs.disableSnakeObstacles ? [] : config.difficulty.obstacles.slice(0,count);
  obstacles = obstacles.filter(([x,y]) => occupies(pattern,x,y));
  for (const cell of pattern) {
    const [x,y] = cell;
    if (occupies(obstacles,x,y) || occupies(snake,x,y) || (food?.[0] === x && food?.[1] === y)) continue;
    const candidate = [...obstacles, cell];
    if (snakeReachableCells(candidate).length >= snakeReachableCells(obstacles).length - 1) {
      obstacles = candidate;
    }
  }
}
function placeFood() {
  const vacant = snakeReachableCells(obstacles).filter(([x,y]) => !occupies(snake,x,y));
  food = vacant[Math.floor(Math.random() * vacant.length)];
  if (!food && snake.length + obstacles.length === 200) finish(true);
}
function moveSnake() {
  heading = queued;
  const x = snake[0][0] + heading[0], y = snake[0][1] + heading[1];
  const eating = x === food?.[0] && y === food?.[1];
  const body = eating ? snake : snake.slice(0,-1);
  if (x < 0 || x >= 10 || y < 0 || y >= 20 || occupies(body,x,y) || occupies(obstacles,x,y)) {
    finish();
    return;
  }
  snake.unshift([x,y]);
  if (eating) {
    food = undefined;
    earn('food');
    feedback(480);
    updateSnakeObstacles();
  }
  else snake.pop();
  if (!food) placeFood();
}
function roadCollision() {
  if (!cars.some(car => car.lane === lane && Math.abs(car.y - roadPlayerRow) <= 2)) return;
  if (--lives === 0) finish();
  else {
    cars = cars.filter(car => car.y < 10);
    lane = 0;
    feedback(175);
  }
}
function moveRoad() {
  const passed = cars.filter(car => ++car.y === 20).length;
  cars = cars.filter(car => car.y < 20);
  if (passed) earn('overtake', passed);
  roadCollision();
  if (state !== 'playing') return;
  const config = gameConfig();
  distance++;
  if (distance >= nextCarAt) {
    cars.push({lane: Math.floor(Math.random() * config.difficulty.laneCount), y: -3});
    nextCarAt = distance + config.difficulty.spawnEvery[level - config.level.min];
  }
  roadBoost -= Math.sign(roadBoost);
}

function resetBall() {
  paddle = opponent = 3;
  ball = {x: 4, y: playerPaddleRow() - 1, dx: 1, dy: -1, ticks: 0, served: false};
}
function paddleWidth() {
  if (mode === 'duel') return 4;
  return mode === 'breaker' && level >= gameConfig().difficulty.narrowPaddleAt ? 2 : 3;
}
function playerPaddleRow() { return mode === 'duel' ? 18 : 19; }
function moveBall() {
  if (!ball.served) return;
  ball.ticks++;
  if (mode === 'duel' && ball.y < 12 && ball.ticks % gameConfig().difficulty.opponentEvery[level - gameConfig().level.min] === 0) {
    opponent = Math.max(0, Math.min(10 - paddleWidth(), opponent + Math.sign(ball.x - opponent - 1.5)));
  }
  if (ball.x + ball.dx < 0 || ball.x + ball.dx > 9) ball.dx *= -1;
  const x = ball.x + ball.dx;
  const y = ball.y + ball.dy;
  const hit = bricks.findIndex(([bx,by]) => bx === x && by === y);
  if (mode === 'breaker' && hit !== -1) {
    bricks.splice(hit,1);
    earn('brick');
    if (!bricks.length) { finish(true); return; }
    ball.dy *= -1;
  } else if (ball.dy > 0 && y === playerPaddleRow() && x >= paddle && x < paddle+paddleWidth()) {
    ball.dx = x === paddle ? -1 : x === paddle+paddleWidth()-1 ? 1 : ball.dx;
    ball.dy = -1;
    if (mode === 'duel') earn('return');
  } else if (mode === 'duel' && ball.dy < 0 && y === 1 && x >= opponent && x < opponent+paddleWidth()) {
    ball.dy = 1;
  } else if (mode === 'breaker' && y < 0) {
    ball.dy = 1;
  } else if (y < 0 || y >= 20) {
    if (mode === 'breaker') {
      if (--lives === 0) { finish(); return; }
    } else if (y < 0) {
      if (opponentLives === 0) { winDuelRound(); return; }
      opponentLives--;
    } else {
      if (playerLives === 0) { finish(); return; }
      playerLives--;
    }
    resetBall();
  } else {
    ball.x = x;
    ball.y = y;
  }
}

const board = $('board').getContext('2d'), next = $('next').getContext('2d');
const lifeDisplay = $('lifeDisplay').getContext('2d');
function cell(ctx,x,y,on) {
  ctx.fillStyle = on ? '#242e26' : '#a7b09f';
  ctx.fillRect(x*20+1,y*20+1,18,18);
  ctx.fillStyle = '#b9c0af';
  ctx.fillRect(x*20+3,y*20+3,14,14);
  ctx.fillStyle = on ? '#242e26' : '#a7b09f';
  ctx.fillRect(x*20+5,y*20+5,10,10);
}
function car(ctx,lane,y) {
  const x = lane*3+3;
  for (const [dx,dy] of roadCar) cell(ctx,x+dx,y+dy,true);
}
const digitSegments = ['012345','12','01643','01236','1256','02536','023456','012','0123456','012356'];
function replaceContents(element, children) {
  element.textContent = '';
  children.forEach(child => element.appendChild(child));
}
function lcdNumber(id, value) {
  const output = $(id);
  if (output.getAttribute('aria-label') === value) return;
  output.setAttribute('aria-label', value);
  replaceContents(output, [...value].map(char => {
    const digit = document.createElement('span');
    digit.className = char === ':' ? 'lcd-colon' : 'lcd-digit';
    digit.setAttribute('aria-hidden', 'true');
    for (const segment of digitSegments[char] ?? '') {
      const bar = document.createElement('i');
      bar.className = 'seg s' + segment;
      digit.appendChild(bar);
    }
    return digit;
  }));
}
function drawTimer() {
  const seconds = Math.floor(elapsed/1000);
  lcdNumber('time', [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':'));
}

function draw() {
  board.clearRect(0,0,200,400);
  for (let y=0;y<20;y++) for (let x=0;x<10;x++) cell(board,x,y,mode==='stack' && grid[y][x]);
  if (mode === 'stack') {
    piece.cells.forEach(([x,y]) => cell(board,piece.x+x,piece.y+y,true));
    next.clearRect(0,0,80,80);
    const width = Math.max(...upcoming.map(([x]) => x)) + 1;
    const height = Math.max(...upcoming.map(([,y]) => y)) + 1;
    const offsetX = Math.round((4 - width) / 2);
    const offsetY = Math.round((4 - height) / 2);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      cell(next, x, y, upcoming.some(([dx,dy]) => dx + offsetX === x && dy + offsetY === y));
    }
  } else if (mode === 'snake') {
    obstacles.forEach(([x,y]) => cell(board,x,y,true));
    snake.forEach(([x,y]) => cell(board,x,y,true));
    if (food) cell(board,...food,true);
  } else if (mode === 'road') {
    for (let y=0;y<20;y++) {
      if ((y - distance%5 + 6) % 5 < 3) {
        cell(board,0,y,true);
        cell(board,9,y,true);
      }
    }
    cars.forEach(obstacle => car(board,obstacle.lane,obstacle.y));
    car(board,lane,roadPlayerRow);
  } else {
    if (mode === 'duel') {
      for (let x = 0; x < 10; x++) cell(board,x,9+x%2,true);
    }
    for (let dx=0;dx<paddleWidth();dx++) {
      cell(board,paddle+dx,playerPaddleRow(),true);
      if (mode === 'duel') cell(board,opponent+dx,1,true);
    }
    if (mode === 'breaker') bricks.forEach(([x,y]) => cell(board,x,y,true));
    cell(board,ball.served ? ball.x : paddle + Math.floor((paddleWidth() - 1) / 2),ball.y,true);
  }
  $('lifeGrid').hidden = mode === 'stack';
  if (!$('lifeGrid').hidden) {
    const topLives = mode === 'duel' ? opponentLives : mode === 'snake' ? 0 : Math.max(0,lives-1);
    const bottomLives = mode === 'duel' ? playerLives : 0;
    $('lifeDisplay').setAttribute('aria-hidden', String(mode === 'snake'));
    $('lifeDisplay').setAttribute('aria-label', mode === 'duel'
      ? `Lives remaining: CPU ${opponentLives + 1}, player ${playerLives + 1}`
      : `Lives remaining: ${lives}`);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        cell(lifeDisplay, x, y, (y === 0 && x < topLives) || (y === 3 && x < bottomLives));
      }
    }
  }
  $('preview').hidden = mode !== 'stack';
  const displayedScore = mode === 'road' ? score % 1000000 : score;
  lcdNumber('score', String(displayedScore).padStart(6,'0'));
  lcdNumber('highScore', String(records[recordKey()] ?? 0).padStart(6,'0'));
  lcdNumber('level', String(level).padStart(2,'0'));
  lcdNumber('speed', String(speed).padStart(2,'0'));
  $('speedLocked').hidden = !prefs.lockSpeed;
  $('locked').hidden = !prefs.lock;
  $('soundState').setAttribute('aria-hidden', String(!prefs.sound));
  $('time').hidden = !prefs.showTimer;
  $('pauseState').hidden = state !== 'paused';
  if (prefs.showTimer) drawTimer();
  const selecting = ['ready','over','won'].includes(state);
  const title = games[mode].name.toUpperCase();
  $('gameSelection').hidden = state !== 'ready';
  if (state === 'ready') {
    $('gameNumber').textContent = games[mode].letter;
    $('gameTitle').textContent = title;
  }
  $('overlay').textContent = {
    over: 'GAME OVER\n' + title, won: 'YOU WIN!\n' + title,
  }[state] ?? '';
  const action = selecting ? 'SELECT GAME' : {stack:'ROTATE',snake:'TURN',road:'ACCELERATE',breaker:'LAUNCH',duel:'SERVE'}[mode];
  document.querySelector('.rotate').setAttribute('aria-label', action);
  document.querySelector('[data-action="start"]').setAttribute(
    'aria-label', state === 'playing' ? 'Pause' : state === 'paused' ? 'Resume' : 'Start',
  );
  document.querySelector('[data-action="sound"]').setAttribute('aria-pressed', prefs.sound);
}
function perform(action) {
  const selecting = ['ready','over','won'].includes(state);
  if (selecting && ['rotate','down','up'].includes(action)) {
    const modes = Object.keys(games);
    const direction = action === 'up' ? -1 : 1;
    mode = modes[(modes.indexOf(mode) + direction + modes.length) % modes.length];
    reset();
    syncSelectors();
    return;
  }
  if (state === 'ready' && (action === 'left' || action === 'right')) {
    const axis = action === 'right' ? 'level' : 'speed';
    const range = gameConfig()[axis];
    const current = startingSetting(axis);
    saveStartingSetting(axis, current === range.max ? range.min : current + 1);
    reset();
    updatePreferences();
    return;
  }
  if (action === 'sound') {
    prefs.sound = !prefs.sound;
    updatePreferences();
    if (prefs.sound) feedback();
  } else if (action === 'reset') reset();
  else if (action === 'start') {
    if (state === 'over' || state === 'won') reset();
    state = state === 'playing' ? 'paused' : 'playing';
    last = performance.now();
    feedback();
  } else if (state === 'playing') {
    if (mode === 'stack') {
      if (action === 'rotate' && piece.cells !== shapes[1]) {
        const cells = rotateCells(piece.cells);
        const offset = [0,-1,1,-2,2].find(dx=>fits(cells,piece.x+dx,piece.y));
        if (offset !== undefined) {
          piece.cells = cells;
          piece.x += offset;
          beep(380).catch(() => {});
        }
      } else if (action === 'down' || action === 'up') drop(action === 'up' && prefs.quick);
      else if (action === 'left' || action === 'right') {
        const x = piece.x + vectors[action][0];
        if (fits(piece.cells,x,piece.y)) piece.x = x;
      }
    } else if (mode === 'snake') {
      const direction = action === 'rotate' ? [heading[1],-heading[0]] : vectors[action];
      if (direction && direction[0]*heading[0]+direction[1]*heading[1] !== -1) queued = direction;
    } else if (mode === 'road') {
      if (action === 'left' || action === 'right') {
        lane = Math.max(0,Math.min(gameConfig().difficulty.laneCount - 1,lane+vectors[action][0]));
        roadCollision();
      } else if (action === 'up' || action === 'rotate') roadBoost = gameConfig().difficulty.boostSteps;
      else if (action === 'down') roadBoost = -gameConfig().difficulty.boostSteps;
    } else if (action === 'left' || action === 'right') {
      paddle = Math.max(0,Math.min(10-paddleWidth(),paddle+vectors[action][0]));
    } else if (action === 'rotate' && !ball.served) {
      ball.x = paddle + Math.floor((paddleWidth() - 1) / 2);
      ball.served = true;
    }
  }
  draw();
}

function syncRange(id, range, value) {
  const select = $(id);
  const limits = range.min + ':' + range.max;
  if (select.dataset.limits !== limits) {
    select.textContent = '';
    for (let n = range.min; n <= range.max; n++) select.add(new Option(n,n));
    select.dataset.limits = limits;
  }
  select.value = value;
}
function syncSelectors() {
  const config = gameConfig();
  syncRange('startLevel', config.level, startingSetting('level'));
  syncRange('startSpeed', config.speed, startingSetting('speed'));
  syncRange('currentLevel', config.level, level);
  const variants = games[mode].variations;
  $('menuVariationRow').hidden = state !== 'ready' || !variants.length;
  const select = $('menuVariation');
  select.textContent = '';
  select.add(new Option('Clássico', ''));
  variants.forEach(variant => select.add(new Option(variant.name, variant.id)));
  select.value = prefs.gameSettings[mode]?.variation ?? '';
}
function updatePreferences() {
  save('brick-prefs',prefs);
  for (const key of togglePreferences) $(key).checked = prefs[key];
  document.querySelector('.device').classList.toggle('expanded', prefs.expandDisplay);
  document.body.classList.toggle('plain-background', prefs.plainBackground);
  const config = gameConfig();
  $('speedHelp').textContent = prefs.lockSpeed || !config.progression.speed || config.progression.speed.enabled === false
    ? 'A velocidade só muda se você ajustá-la.'
    : mode === 'road'
      ? 'A velocidade sobe ao concluir o nível 10 e voltar ao nível 1.'
      : 'A velocidade aumenta independentemente do nível conforme você joga.';
  $('levelHelp').textContent = prefs.lock || !config.progression.level
    ? 'O nível fica fixo. Você pode alterá-lo aqui durante a pausa.'
    : 'O nível aumenta conforme você joga. Você também pode alterá-lo aqui durante a pausa.';
  updateSnakeObstacles();
  syncSelectors();
  draw();
}

for (const key of togglePreferences) {
  $(key).onchange = () => {
    prefs[key] = $(key).checked;
    updatePreferences();
    if (key === 'sound' && prefs.sound) feedback();
  };
}
for (const [id, axis] of Object.entries({
  startLevel: 'level', startSpeed: 'speed',
})) {
  $(id).onchange = () => {
    const value = Number($(id).value);
    saveStartingSetting(axis, value);
    if (state === 'ready') reset();
    else if (axis === 'speed') {
      speed = startingSetting('speed');
      debt = 0;
    }
    updatePreferences();
  };
}
$('currentLevel').onchange = () => {
  if (state !== 'paused') return;
  level = settingValue(Number($('currentLevel').value), gameConfig().level);
  progress.level = 0;
  updateSnakeObstacles();
  draw();
};
$('menuVariation').onchange = () => {
  const settings = prefs.gameSettings[mode] ?? (prefs.gameSettings[mode] = {});
  settings.variation = $('menuVariation').value;
  reset();
  updatePreferences();
};
const skins = [
  ['Grafite','#55505d','#33303a'],['Azul','#336595','#203952'],
  ['Verde','#3b6b57','#263c33'],['Vinho','#883c58','#4a2836'],
  ['Roxo','#6e5089','#3e2b51'],['Bronze','#98613d','#573921'],
];
function applySkin() {
  const [,top,bottom] = skins[prefs.skin] ?? skins[0];
  document.querySelector('.device').style.setProperty('--shell',top);
  document.querySelector('.device').style.setProperty('--edge',bottom);
  [...$('skins').children].forEach((button,i)=>button.setAttribute('aria-pressed',i===prefs.skin));
}
skins.forEach(([name,color],i)=>{
  const button = document.createElement('button');
  button.style.background = color;
  button.setAttribute('aria-label',name);
  button.title = name;
  button.onclick = () => { prefs.skin = i; applySkin(); save('brick-prefs',prefs); };
  $('skins').appendChild(button);
});
const recordOptions = Object.entries(games).flatMap(([key,game]) => [
  [key,game.name], ...game.variations.map(variant => [key + ':' + variant.id, game.name + ' / ' + variant.name]),
]);
const recordSelector = $('recordToReset');
for (const [key,name] of recordOptions) recordSelector.add(new Option(name, key));
function hideRecordConfirmation() {
  $('resetRecordConfirm').hidden = true;
  $('resetRecordStatus').hidden = true;
}
recordSelector.onchange = hideRecordConfirmation;
$('cancelResetRecord').onclick = hideRecordConfirmation;
$('resetRecord').onclick = () => {
  const name = recordOptions.find(([key]) => key === recordSelector.value)?.[1];
  if (!name) return;
  $('resetRecordStatus').hidden = true;
  $('resetRecordQuestion').textContent = 'Zerar o recorde de ' + name + '?';
  $('resetRecordConfirm').hidden = false;
  $('confirmResetRecord').focus();
};
$('confirmResetRecord').onclick = () => {
  const key = recordSelector.value;
  if ($('resetRecordConfirm').hidden || !recordOptions.some(([id]) => id === key)) return;
  delete records[key];
  save('brick-records', records);
  hideRecordConfirmation();
  $('resetRecordStatus').textContent = 'Recorde zerado.';
  $('resetRecordStatus').hidden = false;
  $('resetRecord').focus();
  draw();
};
function showTab(tab) {
  hideRecordConfirmation();
  document.querySelectorAll('[data-tab]').forEach(button => {
    const selected = button.dataset.tab === tab;
    button.setAttribute('aria-pressed', selected);
    $(button.dataset.tab+'Panel').hidden = !selected;
  });
  if (tab === 'scores') {
    replaceContents($('scoresPanel'), recordOptions.map(([key,name])=>{
      const row = document.createElement('div');
      row.className = 'record';
      row.textContent = name;
      const points = document.createElement('strong');
      points.textContent = records[key] ?? 0;
      row.appendChild(points);
      return row;
    }));
  }
}
$('options').onclick = () => {
  if (state === 'playing') state = 'paused';
  $('currentLevelRow').hidden = state !== 'paused';
  $('currentLevel').value = level;
  updatePreferences();
  $('console').hidden = true;
  $('settings').hidden = false;
  recordSelector.value = recordKey();
  showTab('options');
  $('back').focus();
};
$('back').onclick = () => {
  hideRecordConfirmation();
  $('settings').hidden = true;
  $('console').hidden = false;
  $('options').focus();
};
document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>showTab(button.dataset.tab));
document.querySelector('.controls').addEventListener('contextmenu', event => event.preventDefault());
if (window.BrickUpdates) {
  $('checkUpdate').hidden = false;
  $('checkUpdate').onclick = () => window.BrickUpdates.check();
}
const repeatableActions = ['up','down','left','right','rotate'];
const heldControls = new Map();
function releaseControl(id) {
  clearTimeout(heldControls.get(id));
  heldControls.delete(id);
}
function pressControl(id, action) {
  if (heldControls.has(id)) return;
  const activeMode = mode;
  const pressedPiece = mode === 'stack' && action === 'down' ? piece : null;
  const canRepeat = state === 'playing' && (
    mode === 'stack' ||
    mode === 'road' ||
    (['breaker','duel'].includes(mode) && ['left','right'].includes(action))
  );
  perform(action);
  if (!canRepeat) return;
  const interval = action === 'rotate' && mode === 'stack' ? 105 : 65;
  const tick = () => {
    if (state !== 'playing' || mode !== activeMode || !$('settings').hidden) {
      releaseControl(id);
      return;
    }
    // Keep the button held, but don't carry its fast drop into the next piece.
    if (pressedPiece && piece !== pressedPiece) return;
    perform(action);
    heldControls.set(id, setTimeout(tick, interval));
  };
  heldControls.set(id, setTimeout(tick, 180));
}
document.querySelectorAll('[data-action]').forEach(button=>{
  const action = button.dataset.action;
  if (!repeatableActions.includes(action)) {
    button.onclick = () => perform(action);
    return;
  }
  const stop = event => releaseControl(event.pointerId);
  button.onpointerdown = event => {
    if (event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    pressControl(event.pointerId, action);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = stop;
  if (!window.PointerEvent) {
    button.addEventListener('touchstart', event => {
      event.preventDefault();
      for (const touch of Array.from(event.changedTouches)) pressControl(touch.identifier, action);
    });
    const endTouch = event => {
      for (const touch of Array.from(event.changedTouches)) releaseControl(touch.identifier);
    };
    button.addEventListener('touchend', endTouch);
    button.addEventListener('touchcancel', endTouch);
  }
  button.onclick = event => {
    // Pointer presses are handled on pointerdown; keep virtual clicks accessible.
    if (!window.PointerEvent || (!event.pointerType && event.detail === 0)) perform(action);
  };
});
document.addEventListener('keydown', event=>{
  if (!$('settings').hidden) {
    if (event.key === 'Escape') $('back').click();
    return;
  }
  if (event.target.closest('select,input')) return;
  const action = {ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',' ':'rotate',Enter:'start',Escape:'start'}[event.key];
  if (!action || (event.key === 'Escape' && state !== 'playing')) return;
  event.preventDefault();
  if (event.repeat) return;
  if (repeatableActions.includes(action)) pressControl(event.key, action);
  else perform(action);
});
document.addEventListener('keyup', event => releaseControl(event.key));
window.addEventListener('blur', () => heldControls.forEach((_,id) => releaseControl(id)));
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden) return;
  heldControls.forEach((_,id) => releaseControl(id));
  if (state === 'playing') { state = 'paused'; draw(); }
});
let last = performance.now();
function movementInterval() {
  const config = gameConfig();
  const index = speed - config.speed.min;
  const curve = config.movement;
  const interval = curve.intervals?.[index] ?? curve.initial - index * curve.step;
  const modifier = mode === 'road' ? roadBoost > 0 ? curve.boost : roadBoost < 0 ? curve.brake : 1 : 1;
  return Math.max(curve.minimum, interval * modifier);
}
function animate(now) {
  const delta = Math.max(0, now - last);
  last = now;
  if (state === 'playing') {
    const previousSecond = Math.floor(elapsed / 1000);
    const previousLevel = level;
    const previousSpeed = speed;
    let moved = false;
    elapsed += delta;
    debt += Math.min(500, delta);
    advanceProgress('time', delta);
    let interval = movementInterval();
    while (state === 'playing' && debt >= interval) {
      moved = true;
      debt -= interval;
      if (mode === 'stack') drop();
      else if (mode === 'snake') moveSnake();
      else if (mode === 'road') moveRoad();
      else moveBall();
      interval = movementInterval();
    }
    if (moved || level !== previousLevel || speed !== previousSpeed) draw();
    else if (prefs.showTimer && Math.floor(elapsed / 1000) !== previousSecond) drawTimer();
  }
  requestAnimationFrame(animate);
}
reset();
applySkin();
updatePreferences();
requestAnimationFrame(animate);

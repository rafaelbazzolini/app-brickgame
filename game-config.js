// IDs (keys) are stable: they also identify existing saved records.
const initialSetting = { min: 1, initial: 1, max: 10 };

const games = {
  stack: {
    letter: 'A', name: 'Blocos',
    level: { ...initialSetting }, speed: { ...initialSetting },
    scoring: { lines: [0, 100, 300, 700, 1500] },
    evidence: { lines: ['none', 'observed', 'observed', 'estimated', 'estimated'] },
    movement: { intervals: [800,700,600,500,425,350,275,210,150,100], minimum: 100 },
    progression: { speed: { enabled: true, event: 'score', every: 10000, increment: 1 } },
    difficulty: { initialRows: [0,1,1,2,2,3,3,4,4,5], openColumns: 2 },
    variations: [],
  },
  snake: {
    letter: 'B', name: 'Cobrinha',
    level: { ...initialSetting }, speed: { ...initialSetting },
    scoring: { food: 100 },
    evidence: { food: 'estimated' },
    movement: { intervals: [500,450,400,350,300,250,220,190,160,130], minimum: 130 },
    progression: { level: { event: 'score', every: 2000 }, speed: { event: 'score', every: 1000 } },
    difficulty: {
      obstacleCount: [0,2,3,4,6,8,10,12,14,16],
      obstacles: [[2,4],[7,15],[3,4],[6,15],[2,5],[7,14],[2,6],[7,13],
        [6,7],[3,12],[7,7],[2,12],[8,7],[1,12],[8,8],[1,11]],
    },
    variations: [],
  },
  road: {
    letter: 'C', name: 'Corrida',
    level: { ...initialSetting }, speed: { ...initialSetting },
    scoring: { overtake: 100 },
    evidence: { overtake: 'observed' },
    movement: { initial: 310, step: 18, minimum: 100, boost: 0.63, brake: 1.52 },
    progression: { level: { event: 'overtake', every: 5, wrap: true }, speed: { event: 'levelCycle', every: 1 } },
    difficulty: { laneCount: 2, spawnEvery: [9,9,8,8,7,7,7,6,6,6], lives: 5, boostSteps: 4 },
    variations: [],
  },
  breaker: {
    letter: 'D', name: 'Quebra-tijolos',
    level: { ...initialSetting }, speed: { ...initialSetting },
    scoring: { brick: 100 },
    evidence: { brick: 'estimated' },
    movement: { initial: 190, step: 12, minimum: 80 },
    progression: { level: { event: 'brick', every: 8 }, speed: { event: 'brick', every: 16 } },
    difficulty: { wallRows: [4,4,4,5,5,5,6,6,6,7], narrowPaddleAt: 6, lives: 5 },
    variations: [],
  },
  duel: {
    letter: 'E', name: 'Tênis de mesa',
    level: { ...initialSetting }, speed: { ...initialSetting },
    scoring: { return: 10, levelMultiplier: true, roundBonus: 0.20 },
    evidence: { return: 'estimated', roundBonus: 'estimated' },
    movement: { initial: 210, step: 13, minimum: 90 },
    progression: { level: { event: 'round', every: 1 }, speed: { event: 'round', every: 2 } },
    difficulty: { opponentEvery: [4,4,4,3,3,3,3,2,2,2], reserves: 4 },
    variations: [],
  },
};

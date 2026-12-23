// Run with CHROME=/path/to/chrome node tests/menu-browser.cjs.
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const chrome = process.env.CHROME;
if (!chrome) throw new Error('Set CHROME to the Chrome or Chromium executable.');
const temp = mkdtempSync(join(tmpdir(), 'brick-menu-'));
const fixture = join(temp, 'menu.html');
const app = pathToFileURL(resolve(__dirname, '..', 'index.html')).href;

function verifyMenu(app) {
  async function check(width, height) {
    const frame = document.createElement('iframe');
    frame.width = width;
    frame.height = height;
    frame.src = app;
    const ready = new Promise(resolve => { frame.onload = resolve; });
    document.body.appendChild(frame);
    await ready;
    const doc = frame.contentDocument;
    const get = id => doc.getElementById(id);
    const control = action => doc.querySelector('[data-action="' + action + '"]');
    function expect(condition, reason) {
      if (!condition) throw new Error(width + '×' + height + ': ' + reason);
    }
    const titles = ['BLOCOS','COBRINHA','CORRIDA','QUEBRA-TIJOLOS','TÊNIS DE MESA'];
    const title = doc.querySelector('.brand strong').getBoundingClientRect();
    const edition = doc.querySelector('.brand small').getBoundingClientRect();
    const options = get('options').getBoundingClientRect();
    expect(edition.left > title.right && edition.top < title.bottom &&
      edition.right <= options.left, 'edition fits beside the title without overlapping settings');
    expect(options.bottom <= doc.querySelector('.frame').getBoundingClientRect().top,
      'settings does not overlap the display');
    const sound = get('soundState');
    for (const id of ['speed','level']) {
      const reading = get(id).parentElement;
      const items = Array.from(reading.children).filter(item => !item.hidden);
      expect(Math.abs(items[items.length - 1].getBoundingClientRect().right -
        reading.getBoundingClientRect().right) < 1, id + ' is right-aligned');
    }
    for (const id of ['score','highScore']) {
      const [first, second] = get(id).children;
      expect(second.getBoundingClientRect().left > first.getBoundingClientRect().right, id + ' digit spacing');
    }
    const dividerTop = sound.parentElement.getBoundingClientRect().top;
    const initialSound = sound.getAttribute('aria-hidden');
    control('sound').click();
    expect(sound.getAttribute('aria-hidden') !== initialSound, 'sound icon changes visibility');
    expect(sound.parentElement.getBoundingClientRect().top === dividerTop, 'sound does not move the LCD divider');
    control('sound').click();
    const label = control('left').querySelector('span');
    for (const action of ['up','left','right','down']) {
      const key = control(action).getBoundingClientRect();
      expect(Math.abs(key.width - key.height) < 1, action + ' is circular');
    }
    const rotate = control('rotate').getBoundingClientRect();
    expect(Math.abs(rotate.width - rotate.height) < 1, 'large action button is circular');
    const switches = ['start','reset','sound'].map(control);
    const top = switches[0].getBoundingClientRect().top;
    for (const button of switches) {
      const style = frame.contentWindow.getComputedStyle(button,'::before');
      expect(Math.abs(button.getBoundingClientRect().top - top) < 1 &&
        style.position === 'absolute' && style.top === '0px', 'small buttons are top-aligned');
    }
    if (width === 360) {
      for (const sheet of doc.styleSheets) for (const rule of Array.from(sheet.cssRules)) {
        if (rule.conditionText === 'not (aspect-ratio: 1)') {
          for (const fallback of Array.from(rule.cssRules)) {
            if (fallback.selectorText === '.rotate') sheet.insertRule(fallback.cssText, sheet.cssRules.length);
          }
        }
      }
      const legacyRotate = control('rotate').getBoundingClientRect();
      expect(legacyRotate.width === 78 && legacyRotate.height === 78, 'Xperia fallback uses a 78px circle');
    }
    if (width === 360 && height === 640) {
      expect(doc.querySelector('.device').getBoundingClientRect().bottom <= height, 'case fits above the footer');
    }
    expect(frame.contentWindow.getComputedStyle(label).userSelect === 'none', 'button text cannot be selected');
    expect(!control('left').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
      'long-press context menu is blocked');
    for (const [i, title] of titles.entries()) {
      expect(get('gameTitle').textContent === title, title);
      expect(get('gameNumber').textContent === 'ABCDE'[i], 'letter');
      const menu = get('gameSelection').getBoundingClientRect();
      const titleBox = get('gameTitle').getBoundingClientRect();
      expect(menu.width > 0 && titleBox.left >= menu.left && titleBox.right <= menu.right, 'title fits the menu');
      expect(!get('gameSelection').querySelector('button,select'), 'no on-display buttons or selects');
      const border = frame.contentWindow.getComputedStyle(get('board').parentElement,'::before');
      expect(border.borderTopStyle === 'solid' && border.borderLeftStyle === 'solid', 'playfield border');
      expect(doc.documentElement.scrollWidth <= width, 'no horizontal overflow');
      const pixels = get('board').getContext('2d').getImageData(0,0,200,400).data;
      expect(pixels.some((value,index) => index % 4 === 3 && value > 0), 'rendered preview');
      control('rotate').click();
    }
    control('up').click();
    expect(get('gameTitle').textContent === 'TÊNIS DE MESA', 'previous wraps');
    control('down').click();
    expect(get('gameTitle').textContent === 'BLOCOS', 'mode button');
    const setting = id => Number(get(id).getAttribute('aria-label'));
    const increment = value => value === 10 ? 1 : value + 1;
    const wantedLevel = increment(setting('level'));
    const wantedSpeed = increment(setting('speed'));
    control('right').click();
    control('left').click();
    const start = control('start');
    start.click();
    expect(get('gameSelection').hidden && setting('level') === wantedLevel, 'start with physical level selection');
    expect(setting('speed') === wantedSpeed, 'start with physical speed selection');
    start.click();
    expect(!get('pauseState').hidden, 'pause');
    start.click();
    expect(get('pauseState').hidden, 'resume');
    expect(get('options').closest('header') && !get('options').closest('.switches'), 'options gear in header');
    get('options').click();
    const [backButton, optionsTab] = doc.querySelectorAll('#settings nav button');
    expect(optionsTab.getBoundingClientRect().left > backButton.getBoundingClientRect().right, 'spacing between settings tabs');
    expect(get('settings').lang === 'pt-BR' && get('back').textContent === 'Voltar', 'Portuguese settings');
    get('plainBackground').click();
    expect(doc.body.classList.contains('plain-background') && frame.contentWindow.getComputedStyle(doc.body).backgroundColor === 'rgb(0, 0, 0)', 'plain black background');
    get('plainBackground').click();
    expect(!doc.body.classList.contains('plain-background'), 'restore decorated case');
    get('back').click();
    expect(get('settings').hidden, 'close options');
    frame.remove();
  }

  (async () => {
    for (const [w,h] of [[280,480],[320,568],[360,640],[390,844],[640,360],[1024,768]]) await check(w,h);
    document.body.textContent = 'BRICK_BROWSER_PASS';
  })().catch(error => { document.body.textContent = 'BRICK_BROWSER_FAIL ' + error.message; });
}

try {
  writeFileSync(fixture, '<!doctype html><meta charset="utf-8"><body><script>(' +
    verifyMenu.toString() + ')(' + JSON.stringify(app) + ')</script>');
  const chromeRun = spawnSync(chrome, [
    '--headless', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files',
    '--user-data-dir=' + join(temp,'profile'), '--virtual-time-budget=8000', '--dump-dom',
    pathToFileURL(fixture).href,
  ], { encoding: 'utf8', timeout: 25000 });
  const result = chromeRun.stdout?.match(/BRICK_BROWSER_(?:PASS|FAIL[^<]*)/);
  if (chromeRun.status !== 0 || result?.[0] !== 'BRICK_BROWSER_PASS') {
    throw new Error(chromeRun.error?.message || result?.[0] || chromeRun.stderr);
  }
  console.log('Five games passed menu, preview, pause, resume and geometry checks at six viewport sizes.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}

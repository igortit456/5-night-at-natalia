/**
 * ============================================================
 * FIVE NIGHTS AT SCHOOL — ИГРОВАЯ ЛОГИКА
 * Полная реализация механик FNaF:
 *  - Камеры, двери, свет, энергия
 *  - 4 аниматроника со своими ИИ
 *  - Скримеры, Game Over, победа
 *  - 5 ночей с нарастающей сложностью
 * ============================================================
 */

'use strict';

// ============================================================
// КОНСТАНТЫ И КОНФИГУРАЦИЯ
// ============================================================

const TIMES = ['12 AM','1 AM','2 AM','3 AM','4 AM','5 AM','6 AM'];
const NIGHT_QUOTES = [
  'Добро пожаловать на работу.\nПостарайтесь не умереть.',
  'Они начинают двигаться быстрее.\nБудьте осторожны.',
  'Три часа ночи. Самое тихое время.\nИли нет?',
  'Они злятся. Почему вы всё ещё здесь?',
  'Последняя ночь. Они знают.',
];

// Расположение аниматроников по камерам (последовательность движения)
const ANIMATRONIC_PATHS = {
  natalia:  ['1A','1B','1C','5','office'], // Наталия: медленно через центр
  aleksey:  ['1A','2A','5','7','left'],    // Алексей: через западный коридор
  maria:    ['1A','1B','4B','2B','right'], // Мария: через кухню, восток
  erina:    ['4A'],                         // Эрина: сидит в кабинете биологии
};

// Описания камер
const CAMERA_LABELS = {
  '1A': 'КАМ 1А — СЦЕНА',
  '1B': 'КАМ 1Б — СТОЛОВАЯ',
  '1C': 'КАМ 1В — ЗАЛ',
  '2A': 'КАМ 2А — КОРИДОР ЗАП.',
  '2B': 'КАМ 2Б — КОРИДОР ВОС.',
  '3':  'КАМ 3 — КЛАДОВАЯ',
  '4A': 'КАМ 4А — КАБИНЕТ БИОЛ.',
  '4B': 'КАМ 4Б — КУХНЯ',
  '5':  'КАМ 5 — БЭКСТЕЙДЖ',
  '6':  'КАМ 6 — ТУАЛЕТ',
  '7':  'КАМ 7 — ВЕНТИЛЯЦИЯ',
};

// Эмодзи персонажей (вместо изображений)
const CHAR_EMOJI = {
  natalia: '🤖',
  aleksey: '🦾',
  maria:   '🤡',
  erina:   '💀',
};

const CHAR_NAMES = {
  natalia: 'Наталия',
  aleksey: 'Алексей',
  maria:   'Мария',
  erina:   'Эрина',
};

// Описания персонажей для камер
const CHAR_DESCRIPTIONS = {
  natalia: { icon: '👩‍🏫', color: '#8b7040', label: 'НАТАЛИЯ' },
  aleksey: { icon: '👨‍🏫', color: '#4070b0', label: 'АЛЕКСЕЙ' },
  maria:   { icon: '👩‍💼', color: '#b04080', label: 'МАРИЯ' },
  erina:   { icon: '🏃', color: '#b04000', label: 'ЭРИНА' },
};

// ============================================================
// ГЛОБАЛЬНОЕ СОСТОЯНИЕ ИГРЫ
// ============================================================
let gameState = {
  night: 1,
  hour: 0,           // 0=12AM, 1=1AM, ..., 6=6AM
  energy: 100,
  isRunning: false,
  camsOpen: false,
  doors: { left: false, right: false },   // false = открыта
  lights: { left: false, right: false },
  powerOut: false,

  // Уровни агрессии (0–20), растут с каждой ночью
  difficulty: { natalia: 0, aleksey: 0, maria: 0, erina: 0 },

  // Позиции аниматроников
  positions: {
    natalia: '1A',
    aleksey: '1A',
    maria:   '1A',
    erina:   '4A',
  },

  // Фазы Эрины (аналог Foxy: peek1 → peek2 → peek3 → run)
  erinaPeek: 0,
  erinaCooldown: 0,

  // Наталия: специальная механика — не двигается пока смотришь на камеру 1A
  nataliaLookTimer: 0,

  // Таймеры
  gameLoopInterval: null,
  hourInterval: null,
  energyInterval: null,
  aiInterval: null,
  erinavInterval: null,

  // Активная камера
  activeCamera: '1A',

  // Кастомная ночь
  isCustomNight: false,
  customDifficulty: null,

  // Скример идёт
  jumpscareActive: false,
};

// ============================================================
// АУДИО (Web Audio API — генерируем звуки программно)
// ============================================================
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

/** Играет тональный звук */
function playTone(freq, duration, type = 'sine', gainVal = 0.3, fadeOut = true) {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    if (fadeOut) gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  } catch(e) {}
}

/** Белый шум — помехи камеры */
function playStaticNoise(duration = 0.3, vol = 0.15) {
  try {
    const ctx = getAudioCtx();
    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  } catch(e) {}
}

/** Амбиент-гул офиса */
let ambientNode = null;
function startAmbient() {
  try {
    const ctx = getAudioCtx();
    if (ambientNode) { try { ambientNode.stop(); } catch(e){} }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 40;
    gain.gain.value = 0.04;
    osc.connect(gain); gain.connect(ctx.destination);
    osc2.type = 'sine';
    osc2.frequency.value = 60;
    gain2.gain.value = 0.02;
    osc2.connect(gain2); gain2.connect(ctx.destination);
    osc.start(); osc2.start();
    ambientNode = { stop: () => { osc.stop(); osc2.stop(); } };
  } catch(e) {}
}
function stopAmbient() {
  if (ambientNode) { try { ambientNode.stop(); } catch(e){} ambientNode = null; }
}

/** Звук двери */
function playDoorSound(closing) {
  playTone(closing ? 180 : 280, 0.3, 'sawtooth', 0.25);
  setTimeout(() => playTone(closing ? 120 : 200, 0.2, 'sawtooth', 0.15), 100);
}

/** Звук шагов */
function playFootstep() {
  playTone(80 + Math.random()*30, 0.15, 'sawtooth', 0.12 + Math.random()*0.08);
}

/** Звук скримера */
function playJumpscareSound() {
  try {
    const ctx = getAudioCtx();
    // Громкий хаотичный шум
    const bufferSize = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.max(0, 1 - i / bufferSize * 0.7);
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = 1.0;
    source.buffer = buffer;
    source.connect(gain); gain.connect(ctx.destination);
    source.start();
    // + пронзительный тон
    playTone(880, 0.8, 'sawtooth', 0.6, true);
    playTone(440, 1.2, 'square', 0.4, true);
  } catch(e) {}
}

/** Звук выигрыша (6 AM) */
function playWinJingle() {
  const notes = [523, 659, 784, 1047];
  notes.forEach((f, i) => setTimeout(() => playTone(f, 0.4, 'sine', 0.3), i * 200));
}

/** Звук помехи камеры */
function playCameraStatic() {
  playStaticNoise(0.4, 0.1);
}

/** Тревожный звук — кто-то у двери */
function playAlertSound() {
  playTone(440, 0.1, 'square', 0.2);
  setTimeout(() => playTone(420, 0.1, 'square', 0.2), 150);
}

// ============================================================
// УПРАВЛЕНИЕ ЭКРАНАМИ
// ============================================================

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function showMainMenu() {
  stopGame();
  updateSavedNightDisplay();
  showScreen('main-menu');
}

function showCustomNight() {
  showScreen('custom-night-screen');
  // Слайдеры — обновление значений
  ['natalia','aleksey','maria','erina'].forEach(name => {
    const sl = document.getElementById(`sl-${name}`);
    const val = document.getElementById(`sl-${name}-val`);
    if (sl && val) {
      sl.addEventListener('input', () => { val.textContent = sl.value; });
    }
  });
}

function updateSavedNightDisplay() {
  const saved = parseInt(localStorage.getItem('fnaf_night') || '1');
  const el = document.getElementById('saved-night');
  if (el) el.textContent = Math.min(saved, 5);
}

// ============================================================
// НАЧАЛО ИГРЫ
// ============================================================

function startNewGame() {
  localStorage.setItem('fnaf_night', '1');
  gameState.night = 1;
  gameState.isCustomNight = false;
  beginNight();
}

function continueGame() {
  const saved = parseInt(localStorage.getItem('fnaf_night') || '1');
  gameState.night = Math.min(saved, 5);
  gameState.isCustomNight = false;
  beginNight();
}

function startCustomNight() {
  gameState.isCustomNight = true;
  gameState.night = 6; // спецночь
  gameState.customDifficulty = {
    natalia: parseInt(document.getElementById('sl-natalia').value),
    aleksey: parseInt(document.getElementById('sl-aleksey').value),
    maria:   parseInt(document.getElementById('sl-maria').value),
    erina:   parseInt(document.getElementById('sl-erina').value),
  };
  beginNight();
}

function retryNight() {
  beginNight();
}

function nextNight() {
  if (gameState.night >= 5) {
    showScreen('final-win-screen');
    return;
  }
  gameState.night++;
  localStorage.setItem('fnaf_night', gameState.night);
  beginNight();
}

function quitGame() {
  if (confirm('Выйти из игры? (Закрыть вкладку)')) {
    window.close();
  }
}

// ============================================================
// ЗАПУСК НОЧИ
// ============================================================

function beginNight() {
  // Сбросить состояние
  resetGameState();

  // Показать вступление ночи
  const nightNames = ['НОЧЬ 1','НОЧЬ 2','НОЧЬ 3','НОЧЬ 4','НОЧЬ 5','СВОЯ НОЧЬ'];
  const nightIdx = Math.min(gameState.night - 1, 5);
  document.getElementById('night-number-display').textContent = nightNames[nightIdx];
  document.getElementById('night-quote').textContent = NIGHT_QUOTES[nightIdx] || '';

  showScreen('night-intro');

  // Через 3 секунды запустить игру
  setTimeout(() => {
    showGameScreen();
    startGameLoop();
  }, 3000);
}

function resetGameState() {
  // Очищаем все интервалы
  stopGame();

  gameState.hour = 0;
  gameState.energy = 100;
  gameState.camsOpen = false;
  gameState.doors = { left: false, right: false };
  gameState.lights = { left: false, right: false };
  gameState.powerOut = false;
  gameState.jumpscareActive = false;
  gameState.erinaPeek = 0;
  gameState.erinaCooldown = 0;
  gameState.nataliaLookTimer = 0;
  gameState.activeCamera = '1A';

  // Позиции
  gameState.positions = {
    natalia: '1A',
    aleksey: '1A',
    maria:   '1A',
    erina:   '4A',
  };

  // Сложность по ночи
  if (gameState.isCustomNight && gameState.customDifficulty) {
    gameState.difficulty = { ...gameState.customDifficulty };
  } else {
    const n = gameState.night;
    gameState.difficulty = {
      natalia: Math.max(0, (n - 2) * 3),      // Наталия — медленно активируется
      aleksey: n * 3,                           // Алексей — с первой ночи
      maria:   n * 2,                           // Мария — средне
      erina:   n >= 2 ? (n - 1) * 4 : 0,      // Эрина — со 2-й ночи
    };
  }
}

function showGameScreen() {
  // Скрыть все экраны
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('game-screen').classList.add('active');

  // Сбросить UI
  updateHUD();
  resetOfficeUI();
  resetCameraUI();

  // Скрыть power out
  document.getElementById('power-out-overlay').classList.add('hidden');
}

function resetOfficeUI() {
  // Двери открыты
  document.getElementById('left-door').classList.remove('closed');
  document.getElementById('right-door').classList.remove('closed');
  document.getElementById('left-close-btn').classList.remove('door-active');
  document.getElementById('right-close-btn').classList.remove('door-active');

  // Свет выключен
  document.getElementById('left-hall-light').classList.remove('on');
  document.getElementById('right-hall-light').classList.remove('on');
  document.getElementById('left-light-btn').classList.remove('active');
  document.getElementById('right-light-btn').classList.remove('active');

  // Скрыть персонажей у дверей
  const lc = document.getElementById('left-door-char');
  const rc = document.getElementById('right-door-char');
  lc.classList.remove('visible'); lc.innerHTML = '';
  rc.classList.remove('visible'); rc.innerHTML = '';

  // Скрыть глаза
  document.getElementById('dark-eyes').classList.remove('visible');
}

function resetCameraUI() {
  document.getElementById('camera-view').classList.add('hidden');
  document.getElementById('office').style.display = 'flex';
  selectCamera('1A');
}

// ============================================================
// ГЛАВНЫЙ ИГРОВОЙ ЦИКЛ
// ============================================================

function startGameLoop() {
  gameState.isRunning = true;
  startAmbient();

  // Время: каждые 90 секунд реального времени = 1 игровой час
  // Для играбельности: 1 час = 90 секунд, но мы делаем интервал обновления 1с
  const hourDuration = 90000; // 90 секунд = 1 час
  gameState.hourInterval = setInterval(() => {
    if (!gameState.isRunning || gameState.powerOut) return;
    advanceHour();
  }, hourDuration);

  // ИИ — проверка движений (каждые 5 секунд)
  gameState.aiInterval = setInterval(() => {
    if (!gameState.isRunning || gameState.powerOut) return;
    updateAI();
  }, 5000);

  // Энергия — убывает каждую секунду
  gameState.energyInterval = setInterval(() => {
    if (!gameState.isRunning || gameState.powerOut) return;
    drainEnergy();
  }, 1000);

  // Помехи камер — случайные
  setInterval(() => {
    if (!gameState.isRunning || !gameState.camsOpen) return;
    if (Math.random() < 0.3) {
      triggerCameraStatic();
      playCameraStatic();
    }
  }, 3000);

  // Случайные мерцания офиса
  setInterval(() => {
    if (!gameState.isRunning || gameState.camsOpen) return;
    if (Math.random() < 0.1) flickerOffice();
  }, 8000);

  // VHS дата — обновление
  setInterval(() => {
    if (!gameState.isRunning) return;
    updateVhsDate();
  }, 1000);
}

function stopGame() {
  gameState.isRunning = false;
  clearInterval(gameState.hourInterval);
  clearInterval(gameState.aiInterval);
  clearInterval(gameState.energyInterval);
  stopAmbient();
}

// ============================================================
// ВРЕМЯ
// ============================================================

function advanceHour() {
  gameState.hour++;
  updateHUD();

  if (gameState.hour >= 6) {
    // 6 AM — победа!
    winNight();
  }
}

function updateHUD() {
  const timeEl = document.getElementById('time-display');
  const nightEl = document.getElementById('night-display');
  if (timeEl) timeEl.textContent = TIMES[Math.min(gameState.hour, 6)];

  const nightNames = ['НОЧЬ 1','НОЧЬ 2','НОЧЬ 3','НОЧЬ 4','НОЧЬ 5','СВОЯ НОЧЬ'];
  const nightIdx = Math.min(gameState.night - 1, 5);
  if (nightEl) nightEl.textContent = nightNames[nightIdx];
}

// ============================================================
// ЭНЕРГИЯ
// ============================================================

function drainEnergy() {
  if (gameState.energy <= 0) return;

  // Базовое потребление + за каждое включённое устройство
  let usage = 0.15; // базовый уровень
  if (gameState.doors.left)   usage += 0.15;
  if (gameState.doors.right)  usage += 0.15;
  if (gameState.lights.left)  usage += 0.1;
  if (gameState.lights.right) usage += 0.1;
  if (gameState.camsOpen)     usage += 0.1;

  gameState.energy = Math.max(0, gameState.energy - usage);
  updateEnergyUI(usage);

  if (gameState.energy <= 0) {
    triggerPowerOut();
  }
}

function updateEnergyUI(usage) {
  const bar = document.getElementById('energy-bar');
  const pct = document.getElementById('energy-percent');
  const useEl = document.getElementById('energy-usage');

  if (bar) {
    bar.style.width = gameState.energy + '%';
    if (gameState.energy < 20) {
      bar.classList.add('low');
    } else {
      bar.classList.remove('low');
    }
  }
  if (pct) pct.textContent = Math.ceil(gameState.energy) + '%';

  // Множитель использования
  const mult = Math.round(usage / 0.15 * 10) / 10;
  if (useEl) useEl.textContent = `Использование: ${mult}x`;
}

// ============================================================
// ОТКЛЮЧЕНИЕ ПИТАНИЯ
// ============================================================

function triggerPowerOut() {
  gameState.powerOut = true;
  gameState.isRunning = false;
  stopAmbient();

  // Открыть все двери
  document.getElementById('left-door').classList.remove('closed');
  document.getElementById('right-door').classList.remove('closed');
  document.getElementById('left-hall-light').classList.remove('on');
  document.getElementById('right-hall-light').classList.remove('on');

  // Закрыть камеры
  if (gameState.camsOpen) {
    document.getElementById('camera-view').classList.add('hidden');
    document.getElementById('office').style.display = 'flex';
    gameState.camsOpen = false;
  }

  // Показать оверлей отключения
  const overlay = document.getElementById('power-out-overlay');
  overlay.classList.remove('hidden');

  // Низкое гудение
  playTone(60, 2, 'sawtooth', 0.3, true);

  // Глаза Наталии в темноте
  document.getElementById('dark-eyes').classList.add('visible');

  // Через 10 секунд — скример от Наталии
  setTimeout(() => {
    if (!gameState.jumpscareActive) {
      triggerJumpscare('natalia');
    }
  }, 10000 + Math.random() * 5000);
}

// ============================================================
// ИИ АНИМАТРОНИКОВ
// ============================================================

function updateAI() {
  // Каждый аниматроник по своим правилам
  moveNatalia();
  moveAleksey();
  moveMaria();
  updateErina();
  checkAttacks();
}

/** НАТАЛИЯ — аналог Freddy. Медленно, но неотвратимо */
function moveNatalia() {
  const ai = gameState.difficulty.natalia;
  if (ai === 0) return;
  if (Math.random() * 20 > ai) return; // вероятностное движение

  // Наталия не двигается, если игрок смотрит на камеру 1A (только ночи 3+)
  if (gameState.night >= 3 && gameState.camsOpen && gameState.activeCamera === '1A') {
    return;
  }

  const path = ANIMATRONIC_PATHS.natalia;
  const pos = gameState.positions.natalia;
  const idx = path.indexOf(pos);

  if (idx < path.length - 1) {
    const nextPos = path[idx + 1];
    gameState.positions.natalia = nextPos;
    updateCameraUI();
    if (nextPos !== 'office') {
      playFootstep();
    }
  }
}

/** АЛЕКСЕЙ — аналог Bonnie. Часто двигается */
function moveAleksey() {
  const ai = gameState.difficulty.aleksey;
  if (ai === 0) return;
  if (Math.random() * 20 > ai) return;

  const path = ANIMATRONIC_PATHS.aleksey;
  const pos = gameState.positions.aleksey;
  const idx = path.indexOf(pos);

  if (idx < path.length - 1) {
    const nextPos = path[idx + 1];
    gameState.positions.aleksey = nextPos;
    updateCameraUI();
    playFootstep();

    // Если у левой двери — предупреждение
    if (nextPos === 'left') {
      showDoorCharacter('left', 'aleksey');
      playAlertSound();
    } else {
      hideDoorCharacter('left');
    }
  }
}

/** МАРИЯ — аналог Chica. Смотрит в камеру */
function moveMaria() {
  const ai = gameState.difficulty.maria;
  if (ai === 0) return;
  if (Math.random() * 20 > ai) return;

  const path = ANIMATRONIC_PATHS.maria;
  const pos = gameState.positions.maria;
  const idx = path.indexOf(pos);

  if (idx < path.length - 1) {
    const nextPos = path[idx + 1];
    gameState.positions.maria = nextPos;
    updateCameraUI();
    playFootstep();

    if (nextPos === 'right') {
      showDoorCharacter('right', 'maria');
      playAlertSound();
    } else {
      hideDoorCharacter('right');
    }
  }
}

/** ЭРИНА — аналог Foxy. Фазы выглядывания → атака */
function updateErina() {
  const ai = gameState.difficulty.erina;
  if (ai === 0) return;

  if (gameState.erinaCooldown > 0) {
    gameState.erinaCooldown--;
    return;
  }

  // Фазы выглядывания зависят от того, смотрит ли игрок на камеру 4A
  const watchingErina = gameState.camsOpen && gameState.activeCamera === '4A';

  if (watchingErina) {
    // Если смотришь — замедляем движение
    gameState.erinaPeek = Math.max(0, gameState.erinaPeek - 1);
    return;
  }

  // Увеличиваем фазу
  if (Math.random() * 20 < ai) {
    gameState.erinaPeek = Math.min(4, gameState.erinaPeek + 1);
    updateCameraUI();
  }

  // Если достигла фазы 4 — бежит к офису
  if (gameState.erinaPeek >= 4) {
    erinarun();
  }
}

/** Эрина бежит к офису */
function erinarun() {
  gameState.positions.erina = 'running';
  gameState.erinaPeek = 0;
  updateCameraUI();

  // Громкий звук бега
  playTone(300, 0.5, 'sawtooth', 0.5);
  setTimeout(() => playTone(250, 0.3, 'sawtooth', 0.4), 200);
  setTimeout(() => playTone(200, 0.3, 'sawtooth', 0.3), 400);

  // Через 2 секунды атакует левую дверь
  setTimeout(() => {
    if (!gameState.isRunning) return;

    if (!gameState.doors.left) {
      // Дверь открыта — скример!
      triggerJumpscare('erina');
    } else {
      // Дверь закрыта — Эрина отступает
      playTone(150, 0.5, 'sawtooth', 0.3, true);
      gameState.positions.erina = '4A';
      gameState.erinaCooldown = 3;
      updateCameraUI();
    }
  }, 2000);
}

/** Проверка атак (персонаж у двери, дверь открыта) */
function checkAttacks() {
  if (!gameState.isRunning || gameState.jumpscareActive) return;

  // Алексей у левой двери
  if (gameState.positions.aleksey === 'left' && !gameState.doors.left) {
    // Вероятность атаки
    if (Math.random() < 0.3) {
      triggerJumpscare('aleksey');
      return;
    }
  }

  // Мария у правой двери
  if (gameState.positions.maria === 'right' && !gameState.doors.right) {
    if (Math.random() < 0.3) {
      triggerJumpscare('maria');
      return;
    }
  }

  // Наталия у офиса
  if (gameState.positions.natalia === 'office') {
    triggerJumpscare('natalia');
    return;
  }
}

// ============================================================
// СКРИМЕР
// ============================================================

function triggerJumpscare(character) {
  if (gameState.jumpscareActive) return;
  gameState.jumpscareActive = true;
  gameState.isRunning = false;
  stopAmbient();

  // Красная вспышка
  const flash = document.createElement('div');
  flash.className = 'red-flash';
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 300);

  // Скример
  playJumpscareSound();

  const screen = document.getElementById('jumpscare-screen');
  const charEl = document.getElementById('jumpscare-char');
  const info = CHAR_DESCRIPTIONS[character] || { icon: '👾', label: '???' };

  // Большой эмодзи + текст
  charEl.innerHTML = `<div style="font-size:20vw;filter:drop-shadow(0 0 40px ${info.color});">${info.icon}</div>
    <div style="position:absolute;bottom:10%;font-family:'Creepster',cursive;color:${info.color};font-size:3vw;text-shadow:0 0 20px ${info.color};">${info.label}</div>`;

  screen.classList.add('active');

  // Game Over через 2.5 секунды
  setTimeout(() => {
    screen.classList.remove('active');
    showGameOver(character);
  }, 2500);
}

function showGameOver(character) {
  const names = {
    natalia: 'НАТАЛИЯ поймала вас',
    aleksey: 'АЛЕКСЕЙ застал вас врасплох',
    maria:   'МАРИЯ не простила вас',
    erina:   'ЭРИНА настигла вас',
  };
  const el = document.getElementById('go-killer');
  if (el) el.textContent = names[character] || 'Вас поймали';
  showScreen('gameover-screen');
  playTone(110, 3, 'sawtooth', 0.4, true);
}

// ============================================================
// ПОБЕДА
// ============================================================

function winNight() {
  gameState.isRunning = false;
  stopAmbient();
  stopGame();

  playWinJingle();

  // Сохранить прогресс
  if (!gameState.isCustomNight) {
    localStorage.setItem('fnaf_night', Math.min(gameState.night + 1, 6).toString());
  }

  const winNightEl = document.getElementById('win-night');
  const winStars = document.getElementById('win-stars');
  const nightNames = ['НОЧЬ 1','НОЧЬ 2','НОЧЬ 3','НОЧЬ 4','НОЧЬ 5'];
  const nightIdx = Math.min(gameState.night - 1, 4);

  if (winNightEl) winNightEl.textContent = (nightNames[nightIdx] || 'НОЧЬ') + ' ПРОЙДЕНА!';
  if (winStars) winStars.textContent = '★'.repeat(gameState.night);

  const nextBtn = document.getElementById('win-next-btn');
  if (nextBtn) {
    if (gameState.night >= 5 || gameState.isCustomNight) {
      nextBtn.style.display = 'none';
    } else {
      nextBtn.style.display = '';
    }
  }

  showScreen('win-screen');
}

// ============================================================
// КАМЕРЫ
// ============================================================

function toggleCameras() {
  if (gameState.powerOut) return;
  gameState.camsOpen = !gameState.camsOpen;

  const camView = document.getElementById('camera-view');
  const office = document.getElementById('office');

  if (gameState.camsOpen) {
    camView.classList.remove('hidden');
    office.style.opacity = '0.3';
    playCameraStatic();
    updateCameraUI();
    selectCamera(gameState.activeCamera);
  } else {
    camView.classList.add('hidden');
    office.style.opacity = '1';
  }
}

function selectCamera(camId) {
  gameState.activeCamera = camId;

  // Подсветить активную кнопку
  document.querySelectorAll('.cam-spot').forEach(el => el.classList.remove('active'));
  const btn = document.getElementById(`cam-btn-${camId}`);
  if (btn) btn.classList.add('active');

  // Обновить метку
  const label = document.getElementById('cam-label-overlay');
  if (label) label.textContent = CAMERA_LABELS[camId] || camId;

  // Обновить VHS дату
  const vhs = document.querySelector('.cam-vhs-date');
  if (vhs) vhs.textContent = `REC ● ${getCurrentTimeStr()}  CAM ${camId}`;

  // Отрисовать содержимое камеры
  renderCameraContent(camId);

  // Помехи
  triggerCameraStatic();
}

function getCurrentTimeStr() {
  return TIMES[gameState.hour] || '12:00';
}

function renderCameraContent(camId) {
  const content = document.getElementById('cam-content');
  if (!content) return;

  // Найти всех персонажей на этой камере
  const chars = [];
  const posDef = ANIMATRONIC_PATHS;

  if (gameState.positions.natalia === camId) chars.push('natalia');
  if (gameState.positions.aleksey === camId) chars.push('aleksey');
  if (gameState.positions.maria === camId) chars.push('maria');
  if (gameState.positions.erina === camId) chars.push('erina');

  // Фон камеры
  const roomColors = {
    '1A': '#0a1a0a', '1B': '#0a100a', '1C': '#080d08',
    '2A': '#050808', '2B': '#050808', '3':  '#030505',
    '4A': '#100808', '4B': '#080806', '5':  '#050508',
    '6':  '#060608', '7':  '#040406',
  };
  const roomIcons = {
    '1A': '🎭', '1B': '🍽️', '1C': '🏛️',
    '2A': '🚪', '2B': '🚪', '3':  '📦',
    '4A': '🔬', '4B': '🍳', '5':  '🎪',
    '6':  '🚽', '7':  '💨',
  };

  const bg = roomColors[camId] || '#050808';
  const icon = roomIcons[camId] || '🏫';

  let html = `<div style="
    width:100%; height:100%;
    background: ${bg};
    display:flex; align-items:center; justify-content:center;
    position:relative; overflow:hidden;
  ">`;

  // Декор комнаты
  html += `<div style="font-size:4rem;opacity:0.06;position:absolute;">${icon}</div>`;

  // Зелёный оттенок ночного видения
  html += `<div style="position:absolute;inset:0;background:rgba(0,40,0,0.3);mix-blend-mode:multiply;"></div>`;

  // Сетка камеры
  html += `<div style="position:absolute;inset:0;
    background: repeating-linear-gradient(0deg,transparent,transparent 20px,rgba(0,50,0,0.05) 20px,rgba(0,50,0,0.05) 21px),
                repeating-linear-gradient(90deg,transparent,transparent 20px,rgba(0,50,0,0.05) 20px,rgba(0,50,0,0.05) 21px);
  "></div>`;

  // Персонажи
  if (chars.length > 0) {
    chars.forEach((char, idx) => {
      const info = CHAR_DESCRIPTIONS[char];
      const xOffset = chars.length > 1 ? (idx === 0 ? '30%' : '60%') : '50%';

      // Специальная отрисовка Эрины по фазам
      let charDisplay = info.icon;
      let extraStyle = '';

      if (char === 'erina') {
        const phases = ['🙈', '👀', '🏃', '💨'];
        charDisplay = phases[Math.min(gameState.erinaPeek, phases.length - 1)];
        if (gameState.erinaPeek >= 3) {
          extraStyle = 'animation: camCharFloat 0.3s ease-in-out infinite;';
        }
      }

      html += `<div class="cam-character" style="
        left:${xOffset}; transform:translateX(-50%);
        bottom:10%; font-size:5rem;
        color:${info.color}; ${extraStyle}
        text-shadow: 0 0 20px ${info.color}, 0 0 40px rgba(0,0,0,0.8);
        filter: brightness(0.5) sepia(0.3);
      ">
        ${charDisplay}
        <div style="font-size:0.8rem;font-family:var(--font-mono);color:${info.color};text-align:center;opacity:0.6;">${info.label}</div>
      </div>`;
    });
  }

  html += '</div>';
  content.innerHTML = html;
}

function updateCameraUI() {
  // Обновить маркеры на карте (есть ли персонаж)
  const positions = gameState.positions;

  document.querySelectorAll('.cam-spot').forEach(el => {
    el.classList.remove('has-character');
  });

  // Пометить камеры с персонажами
  [positions.natalia, positions.aleksey, positions.maria, positions.erina].forEach(pos => {
    if (pos && pos !== 'left' && pos !== 'right' && pos !== 'office' && pos !== 'running') {
      const btn = document.getElementById(`cam-btn-${pos}`);
      if (btn) btn.classList.add('has-character');
    }
  });

  // Если открыта камера — перерисовать
  if (gameState.camsOpen) {
    renderCameraContent(gameState.activeCamera);
  }
}

function triggerCameraStatic() {
  const staticEl = document.getElementById('cam-static');
  if (!staticEl) return;
  staticEl.classList.add('active');
  setTimeout(() => staticEl.classList.remove('active'), 300 + Math.random() * 500);
}

// ============================================================
// ДВЕРИ И СВЕТ
// ============================================================

function toggleDoor(side) {
  if (gameState.powerOut) return;
  const current = gameState.doors[side];
  gameState.doors[side] = !current;

  const doorEl = document.getElementById(`${side}-door`);
  const btnEl = document.getElementById(`${side}-close-btn`);

  if (gameState.doors[side]) {
    doorEl.classList.add('closed');
    btnEl.classList.add('door-active');
  } else {
    doorEl.classList.remove('closed');
    btnEl.classList.remove('door-active');
  }

  playDoorSound(gameState.doors[side]);
}

function toggleLight(side, on) {
  if (gameState.powerOut) return;
  gameState.lights[side] = on;

  const lightEl = document.getElementById(`${side}-hall-light`);
  const btnEl = document.getElementById(`${side}-light-btn`);

  if (on) {
    lightEl.classList.add('on');
    btnEl.classList.add('active');
  } else {
    lightEl.classList.remove('on');
    btnEl.classList.remove('active');
  }

  // При включении света — проверить, есть ли кто у двери
  checkDoorLight(side);
}

function checkDoorLight(side) {
  if (!gameState.lights[side]) return;

  const charEl = document.getElementById(`${side}-door-char`);
  const charOnSide = (side === 'left') ? 'aleksey' : 'maria';
  const ernaOnLeft = (side === 'left') && gameState.positions.erina === 'running';

  const isPresent = gameState.positions[charOnSide] === side ||
                    (ernaOnLeft && side === 'left');

  if (isPresent) {
    charEl.style.display = 'flex';
    const info = CHAR_DESCRIPTIONS[charOnSide];
    charEl.innerHTML = `<div style="font-size:5rem;filter:brightness(0.6);color:${info.color};text-shadow:0 0 20px ${info.color};">${info.icon}</div>`;
    playAlertSound();
  }
}

function showDoorCharacter(side, character) {
  const charEl = document.getElementById(`${side}-door-char`);
  const info = CHAR_DESCRIPTIONS[character];
  charEl.classList.add('visible');
  charEl.style.display = 'flex';
  charEl.innerHTML = `<div style="font-size:5rem;filter:brightness(0.4) blur(0.5px);color:${info.color};">${info.icon}</div>`;
}

function hideDoorCharacter(side) {
  const charEl = document.getElementById(`${side}-door-char`);
  charEl.classList.remove('visible');
  charEl.style.display = 'none';
  charEl.innerHTML = '';
}

// ============================================================
// ВИЗУАЛЬНЫЕ ЭФФЕКТЫ
// ============================================================

function flickerOffice() {
  const bg = document.getElementById('office-bg');
  if (!bg) return;
  bg.classList.add('flicker');
  setTimeout(() => bg.classList.remove('flicker'), 200);
}

function updateVhsDate() {
  const vhs = document.querySelector('.cam-vhs-date');
  if (!vhs || !gameState.camsOpen) return;
  const recDot = (Date.now() % 1000 < 500) ? '●' : '○';
  vhs.textContent = `REC ${recDot} ${getCurrentTimeStr()}  CAM ${gameState.activeCamera}`;
}

// ============================================================
// КЛАВИАТУРНОЕ УПРАВЛЕНИЕ
// ============================================================

document.addEventListener('keydown', (e) => {
  if (!gameState.isRunning) return;

  switch(e.key.toLowerCase()) {
    case 'c':
      toggleCameras();
      break;
    case 'a':
    case 'arrowleft':
      if (!gameState.camsOpen) toggleLight('left', true);
      break;
    case 'd':
    case 'arrowright':
      if (!gameState.camsOpen) toggleLight('right', true);
      break;
    case 'q':
      if (!gameState.camsOpen) toggleDoor('left');
      break;
    case 'e':
      if (!gameState.camsOpen) toggleDoor('right');
      break;
  }
});

document.addEventListener('keyup', (e) => {
  if (!gameState.isRunning) return;
  switch(e.key.toLowerCase()) {
    case 'a':
    case 'arrowleft':
      toggleLight('left', false);
      break;
    case 'd':
    case 'arrowright':
      toggleLight('right', false);
      break;
  }
});

// ============================================================
// СЛАЙДЕРЫ КАСТОМНОЙ НОЧИ
// ============================================================

function initCustomSliders() {
  ['natalia','aleksey','maria','erina'].forEach(name => {
    const sl = document.getElementById(`sl-${name}`);
    const val = document.getElementById(`sl-${name}-val`);
    if (sl && val) {
      sl.oninput = () => { val.textContent = sl.value; };
    }
  });
}

// ============================================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================================

window.addEventListener('load', () => {
  // Убедиться что меню показано
  updateSavedNightDisplay();
  showScreen('main-menu');
  initCustomSliders();

  // Анимация теней в меню
  animateMenuShadows();

  // Периодические визуальные глюки в меню
  setInterval(() => {
    if (document.getElementById('main-menu').classList.contains('active')) {
      if (Math.random() < 0.05) {
        const logo = document.querySelector('.logo-title');
        if (logo) {
          logo.style.transform = `translateX(${(Math.random()-0.5)*4}px)`;
          setTimeout(() => logo.style.transform = '', 100);
        }
      }
    }
  }, 2000);
});

function animateMenuShadows() {
  const shadows = document.querySelectorAll('.menu-shadow');
  shadows.forEach((s, i) => {
    setInterval(() => {
      const h = 250 + Math.random() * 100;
      s.style.height = h + 'px';
      s.style.opacity = (0.2 + Math.random() * 0.4).toString();
    }, 3000 + i * 1000);
  });
}

// ============================================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================================

/** Сбросить персонажей в начальные позиции (после победы на камере) */
function resetAnimatronics() {
  gameState.positions = {
    natalia: '1A',
    aleksey: '1A',
    maria:   '1A',
    erina:   '4A',
  };
  gameState.erinaPeek = 0;
  hideDoorCharacter('left');
  hideDoorCharacter('right');
  updateCameraUI();
}

// Экспортируем для HTML onclick атрибутов (уже глобальные, но явно)
window.startNewGame = startNewGame;
window.continueGame = continueGame;
window.showCustomNight = showCustomNight;
window.startCustomNight = startCustomNight;
window.quitGame = quitGame;
window.showMainMenu = showMainMenu;
window.toggleCameras = toggleCameras;
window.selectCamera = selectCamera;
window.toggleDoor = toggleDoor;
window.toggleLight = toggleLight;
window.retryNight = retryNight;
window.nextNight = nextNight;

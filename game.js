const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const ROWS = 5;
const COLS = 9;
const GRID_LEFT = 155;
const GRID_TOP = 70;
const CELL_W = 90;
const CELL_H = 92;

// Арсенал растений (включая Кабачок PvZ1, Звездофрукт PvZ2, Ночной гриб и мемы)
const PLANT_TYPES = [
    { id: 'sunflower', name: 'Подсолнух', cost: 50, cd: 4.5, hp: 100, icon: '🌻' },
    { id: 'shroom', name: 'Хайп-Гриб', cost: 25, cd: 4, hp: 90, icon: '🍄' },
    { id: 'peashooter', name: 'Горох', cost: 100, cd: 4.5, hp: 110, icon: '🌱' },
    { id: 'squash', name: 'Кабачок PvZ1', cost: 50, cd: 13, hp: 999, icon: '🍐' },
    { id: 'starfruit', name: 'Звезда PvZ2', cost: 125, cd: 6.5, hp: 120, icon: '⭐' },
    { id: 'sigma', name: 'Сигма-Орех', cost: 75, cd: 11, hp: 750, icon: '🗿' },
    { id: 'shrek', name: 'Шрек-Огр', cost: 175, cd: 16, hp: 160, icon: '👹' },
    { id: 'rickroll', name: 'Рикролл', cost: 150, cd: 18, hp: 120, icon: '🕺' }
];

// Процедурный 8-битный синтезатор (Web Audio API)
const SoundFX = {
    enabled: true,
    ctx: null,
    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
    },
    play(freq, type = 'sine', duration = 0.12, vol = 0.12, slide = 0) {
        if (!this.enabled) return;
        this.init();
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slide !== 0) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), now + duration);
        }
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + duration);
    },
    sun() { this.play(660, 'sine', 0.15, 0.14, 320); },
    plant() { this.play(220, 'triangle', 0.1, 0.15, 110); },
    shoot() { this.play(440, 'square', 0.07, 0.05, -180); },
    squash() { this.play(140, 'sawtooth', 0.35, 0.22, -100); },
    roar() { this.play(95, 'sawtooth', 0.45, 0.2, -35); },
    ult() { this.play(520, 'triangle', 0.4, 0.18, 480); },
    hit() { this.play(180, 'square', 0.05, 0.04, -50); }
};

let gameMode = 'day'; // 'day' | 'night'
let sun = 150;
let tacos = 1;
let score = 0;
let wave = 1;
let gameRunning = false;
let selectedPlant = null;
let shovelActive = false;
let tacoActive = false;

let grid = [];
let plants = [];
let zombies = [];
let projectiles = [];
let suns = [];
let mowers = [];
let particles = [];
let floatingTexts = [];
let cooldowns = {};

let lastTime = 0;
let skySunTimer = 4;
let zombieSpawnTimer = 5;
let zombiesSpawnedInWave = 0;
let bossActive = false;
let shakeTimer = 0;

// DOM элементы
const sunValEl = document.getElementById('sun-val');
const tacoValEl = document.getElementById('taco-val');
const waveValEl = document.getElementById('wave-val');
const scoreValEl = document.getElementById('score-val');
const modeBadgeEl = document.getElementById('mode-badge');
const seedBankEl = document.getElementById('seed-bank');
const shovelBtn = document.getElementById('shovel-btn');
const tacoBtn = document.getElementById('taco-btn');
const soundBtn = document.getElementById('sound-btn');
const overlayScreen = document.getElementById('overlay-screen');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const startBtn = document.getElementById('start-btn');
const bossBanner = document.getElementById('boss-banner');

// Выбор режима День / Ночь
document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        gameMode = btn.dataset.mode;
    });
});

soundBtn.addEventListener('click', () => {
    SoundFX.enabled = !SoundFX.enabled;
    soundBtn.textContent = SoundFX.enabled ? '🔊' : '🔇';
});

tacoBtn.addEventListener('click', () => {
    if (!gameRunning || tacos <= 0) return;
    selectedPlant = null;
    shovelActive = false;
    tacoActive = !tacoActive;
    updateUI();
});

shovelBtn.addEventListener('click', () => {
    if (!gameRunning) return;
    selectedPlant = null;
    tacoActive = false;
    shovelActive = !shovelActive;
    updateUI();
});

function buildSeedBank() {
    seedBankEl.innerHTML = '';
    PLANT_TYPES.forEach(p => {
        cooldowns[p.id] = 0;
        const card = document.createElement('div');
        card.className = 'seed-card';
        card.id = 'card-' + p.id;
        card.innerHTML = `
            <div class="seed-icon">${p.icon}</div>
            <div class="seed-name">${p.name}</div>
            <div class="seed-cost">${p.cost}</div>
            <div class="cooldown-overlay" id="cd-${p.id}" style="height: 0%"></div>
        `;
        card.addEventListener('click', () => {
            if (!gameRunning) return;
            if (sun < p.cost || cooldowns[p.id] > 0) return;
            shovelActive = false;
            tacoActive = false;
            selectedPlant = (selectedPlant && selectedPlant.id === p.id) ? null : p;
            updateUI();
        });
        seedBankEl.appendChild(card);
    });
}

function updateUI() {
    sunValEl.textContent = sun;
    tacoValEl.textContent = tacos;
    waveValEl.textContent = wave;
    scoreValEl.textContent = score;
    modeBadgeEl.textContent = gameMode === 'day' ? '☀️ ДЕНЬ' : '🌙 НОЧЬ';

    shovelBtn.classList.toggle('selected', shovelActive);
    tacoBtn.classList.toggle('selected', tacoActive);
    tacoBtn.style.opacity = tacos > 0 ? '1' : '0.45';

    PLANT_TYPES.forEach(p => {
        const card = document.getElementById('card-' + p.id);
        const cdEl = document.getElementById('cd-' + p.id);
        const isDisabled = sun < p.cost || cooldowns[p.id] > 0;
        card.classList.toggle('disabled', isDisabled);
        card.classList.toggle('selected', selectedPlant && selectedPlant.id === p.id);
        const pct = cooldowns[p.id] > 0 ? (cooldowns[p.id] / p.cd) * 100 : 0;
        cdEl.style.height = pct + '%';
    });
}

function initGame() {
    sun = gameMode === 'day' ? 150 : 125;
    tacos = 1;
    score = 0;
    wave = 1;
    selectedPlant = null;
    shovelActive = false;
    tacoActive = false;
    bossActive = false;
    bossBanner.classList.add('hidden');

    plants = [];
    zombies = [];
    projectiles = [];
    suns = [];
    particles = [];
    floatingTexts = [];
    mowers = [];
    skySunTimer = 3.5;
    zombieSpawnTimer = 4.5;
    zombiesSpawnedInWave = 0;

    grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    for (let r = 0; r < ROWS; r++) {
        mowers.push({ row: r, x: 80, active: false, used: false });
    }
    PLANT_TYPES.forEach(p => cooldowns[p.id] = 0);
    updateUI();
}

function addFloatingText(x, y, text, color = '#fff') {
    floatingTexts.push({ x, y, text, color, life: 1.1 });
}

function spawnSun(x, y, targetY, value = 25, isTaco = false) {
    suns.push({
        x, y, targetY, value, isTaco,
        life: 11,
        radius: 25
    });
}

function addParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 45 + Math.random() * 150;
        particles.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.45 + Math.random() * 0.3,
            color,
            size: 4 + Math.random() * 5
        });
    }
}

function triggerPlantUltimate(p) {
    SoundFX.ult();
    shakeTimer = 0.25;
    addParticles(p.x, p.y, '#00e676', 30);
    addFloatingText(p.x, p.y - 30, 'МЕМ-УЛЬТА!', '#00e676');

    if (p.type === 'sunflower' || p.type === 'shroom') {
        for (let k = 0; k < 6; k++) {
            spawnSun(p.x + (Math.random() * 80 - 40), p.y - 20, p.y + 20, 25);
        }
    } else if (p.type === 'peashooter') {
        // Пулеметная очередь горохом
        for (let k = 0; k < 18; k++) {
            setTimeout(() => {
                if (!gameRunning) return;
                projectiles.push({
                    x: p.x + 22, y: p.y + (Math.random() * 16 - 8),
                    vx: 460, vy: 0, dmg: 30, kind: 'pea'
                });
                SoundFX.shoot();
            }, k * 55);
        }
    } else if (p.type === 'starfruit') {
        // Звездный шторм во все 16 сторон!
        for (let a = 0; a < 16; a++) {
            const ang = (a * Math.PI * 2) / 16;
            projectiles.push({
                x: p.x, y: p.y,
                vx: Math.cos(ang) * 380,
                vy: Math.sin(ang) * 380,
                dmg: 45, kind: 'star'
            });
        }
    } else if (p.type === 'sigma') {
        // Гига-броня + волна пафоса
        p.hp = 2000;
        p.maxHp = 2000;
        addFloatingText(p.x, p.y - 50, 'ГИГА-БРОНЯ 2000 HP!', '#ffd54f');
    } else if (p.type === 'shrek') {
        // Мега-рев на все 5 дорожек!
        for (let r = 0; r < ROWS; r++) {
            projectiles.push({
                x: p.x, y: GRID_TOP + r * CELL_H + CELL_H / 2,
                vx: 580, vy: 0, dmg: 260, kind: 'roar', pierce: true, hitSet: new Set()
            });
        }
    } else if (p.type === 'rickroll') {
        // Все зомби на экране начинают танцевать и замирают на 5 секунд
        zombies.forEach(z => {
            z.stunTimer = 5;
            addFloatingText(z.x, z.y - 30, '🎵 NEVER GONNA GIVE YOU UP!', '#ff80ab');
        });
    } else if (p.type === 'squash') {
        // Плющит сразу 3 случайных зомби!
        for (let k = 0; k < 3 && zombies.length > 0; k++) {
            const target = zombies[Math.floor(Math.random() * zombies.length)];
            addParticles(target.x, target.y, '#76ff03', 25);
            target.hp -= 2000;
        }
    }
}

function spawnZombie(forceBoss = false) {
    const row = Math.floor(Math.random() * ROWS);
    const rand = Math.random();
    let type = 'normal';
    let hp = 150 + wave * 22;
    let speed = 18 + Math.random() * 5;

    if (forceBoss) {
        type = 'boss';
        hp = 1800 + wave * 350;
        speed = 11;
        bossActive = true;
        bossBanner.classList.remove('hidden');
        SoundFX.roar();
    } else if (wave >= 2 && rand > 0.65) {
        type = 'cone';
        hp = 310 + wave * 28;
    } else if (wave >= 3 && rand > 0.85) {
        type = 'runner';
        hp = 200 + wave * 20;
        speed = 34;
    }

    zombies.push({
        row,
        x: canvas.width + 25,
        y: GRID_TOP + row * CELL_H + CELL_H / 2,
        hp,
        maxHp: hp,
        speed,
        type,
        eatTimer: 0,
        stunTimer: 0,
        wobble: Math.random() * 6
    });
}

canvas.addEventListener('pointerdown', (e) => {
    if (!gameRunning) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;

    // 1. Сбор солнышек и бонусных Тако
    for (let i = suns.length - 1; i >= 0; i--) {
        const s = suns[i];
        if (Math.hypot(mx - s.x, my - s.y) <= s.radius + 16) {
            if (s.isTaco) {
                tacos++;
                addFloatingText(s.x, s.y, '+1 МЕМ-ТАКО 🌮', '#69f0ae');
                SoundFX.ult();
            } else {
                sun += s.value;
                addFloatingText(s.x, s.y, '+' + s.value, '#ffd54f');
                SoundFX.sun();
            }
            addParticles(s.x, s.y, '#ffd54f', 10);
            suns.splice(i, 1);
            updateUI();
            return;
        }
    }

    // 2. Клик по клетке газона
    const col = Math.floor((mx - GRID_LEFT) / CELL_W);
    const row = Math.floor((my - GRID_TOP) / CELL_H);

    if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
        const existingPlant = grid[row][col];

        // Применение Мем-Тако (ульта)
        if (tacoActive && existingPlant && tacos > 0) {
            tacos--;
            tacoActive = false;
            triggerPlantUltimate(existingPlant);
            updateUI();
            return;
        }

        // Лопата
        if (shovelActive) {
            if (existingPlant) {
                const idx = plants.indexOf(existingPlant);
                if (idx !== -1) plants.splice(idx, 1);
                grid[row][col] = null;
                SoundFX.plant();
                addParticles(GRID_LEFT + col * CELL_W + CELL_W / 2, GRID_TOP + row * CELL_H + CELL_H / 2, '#8d6e63', 10);
            }
            shovelActive = false;
            updateUI();
            return;
        }

        // Посадка нового растения
        if (selectedPlant && !existingPlant && sun >= selectedPlant.cost) {
            sun -= selectedPlant.cost;
            cooldowns[selectedPlant.id] = selectedPlant.cd;
            SoundFX.plant();

            const newPlant = {
                type: selectedPlant.id,
                row,
                col,
                x: GRID_LEFT + col * CELL_W + CELL_W / 2,
                y: GRID_TOP + row * CELL_H + CELL_H / 2,
                hp: selectedPlant.hp,
                maxHp: selectedPlant.hp,
                timer: (selectedPlant.id === 'sunflower' || selectedPlant.id === 'shroom') ? 3.5 : 1.1,
                squashState: 'idle',
                squashTargetX: 0,
                jumpOffset: 0
            };

            grid[row][col] = newPlant;
            plants.push(newPlant);
            addParticles(newPlant.x, newPlant.y, '#76ff03', 10);
            selectedPlant = null;
            updateUI();
        }
    }
});

function update(dt) {
    if (shakeTimer > 0) shakeTimer -= dt;

    // Перезарядка карточек
    let uiDirty = false;
    PLANT_TYPES.forEach(p => {
        if (cooldowns[p.id] > 0) {
            cooldowns[p.id] = Math.max(0, cooldowns[p.id] - dt);
            uiDirty = true;
        }
    });
    if (uiDirty) updateUI();

    // Падающие солнышки с неба (только днём)
    if (gameMode === 'day') {
        skySunTimer -= dt;
        if (skySunTimer <= 0) {
            skySunTimer = 7.5 + Math.random() * 3;
            const sx = GRID_LEFT + 40 + Math.random() * (COLS * CELL_W - 80);
            const targetY = GRID_TOP + 60 + Math.random() * (ROWS * CELL_H - 90);
            spawnSun(sx, -20, targetY, 25);
        }
    }

    // Спавн зомби и волн
    zombieSpawnTimer -= dt;
    if (zombieSpawnTimer <= 0) {
        const waveLimit = 6 + wave * 3;
        if (zombiesSpawnedInWave === waveLimit - 1 && wave % 2 === 0) {
            spawnZombie(true); // Босс каждую чётную волну!
        } else {
            spawnZombie(false);
        }

        zombiesSpawnedInWave++;
        if (zombiesSpawnedInWave >= waveLimit) {
            wave++;
            zombiesSpawnedInWave = 0;
            addFloatingText(canvas.width / 2, 110, `ВОЛНА ${wave}!`, '#76ff03');
            updateUI();
        }
        zombieSpawnTimer = Math.max(1.6, 5.2 - wave * 0.42);
    }

    // Обновление солнышек
    for (let i = suns.length - 1; i >= 0; i--) {
        const s = suns[i];
        if (s.y < s.targetY) {
            s.y += 58 * dt;
        } else {
            s.life -= dt;
            if (s.life <= 0) suns.splice(i, 1);
        }
    }

    // Логика растений
    for (let i = plants.length - 1; i >= 0; i--) {
        const p = plants[i];

        if (p.type === 'sunflower') {
            p.timer -= dt;
            if (p.timer <= 0) {
                p.timer = 11;
                spawnSun(p.x + (Math.random() * 20 - 10), p.y - 10, p.y + 18, 25);
            }
        } else if (p.type === 'shroom') {
            // Хайп-Гриб: быстрее ночью, медленнее днём
            p.timer -= dt;
            if (p.timer <= 0) {
                p.timer = gameMode === 'night' ? 8.5 : 14;
                spawnSun(p.x + (Math.random() * 20 - 10), p.y - 10, p.y + 18, 25);
            }
        } else if (p.type === 'peashooter') {
            p.timer -= dt;
            const hasZombie = zombies.some(z => z.row === p.row && z.x > p.x);
            if (hasZombie && p.timer <= 0) {
                p.timer = 1.45;
                SoundFX.shoot();
                projectiles.push({ x: p.x + 22, y: p.y - 10, vx: 380, vy: 0, dmg: 26, kind: 'pea' });
            }
        } else if (p.type === 'starfruit') {
            p.timer -= dt;
            if (p.timer <= 0 && zombies.length > 0) {
                p.timer = 1.7;
                SoundFX.shoot();
                const dirs = [
                    { vx: -340, vy: 0 },
                    { vx: 0, vy: -340 },
                    { vx: 0, vy: 340 },
                    { vx: 290, vy: -195 },
                    { vx: 290, vy: 195 }
                ];
                dirs.forEach(d => {
                    projectiles.push({ x: p.x, y: p.y, vx: d.vx, vy: d.vy, dmg: 24, kind: 'star' });
                });
            }
        } else if (p.type === 'squash') {
            // Кабачок из PvZ 1
            if (p.squashState === 'idle') {
                const target = zombies.find(z => z.row === p.row && Math.abs(z.x - p.x) < CELL_W * 1.15);
                if (target) {
                    p.squashState = 'jumping';
                    p.squashTargetX = target.x;
                    p.timer = 0.42;
                }
            } else if (p.squashState === 'jumping') {
                p.timer -= dt;
                p.x += (p.squashTargetX - p.x) * 8.5 * dt;
                p.jumpOffset = Math.sin((1 - p.timer / 0.42) * Math.PI) * 60;
                if (p.timer <= 0) {
                    SoundFX.squash();
                    shakeTimer = 0.2;
                    addParticles(p.x, p.y + 15, '#76ff03', 24);
                    for (let zi = zombies.length - 1; zi >= 0; zi--) {
                        const z = zombies[zi];
                        if (z.row === p.row && Math.abs(z.x - p.x) < 70) {
                            z.hp -= 1800;
                            if (z.hp <= 0) handleZombieDeath(zi);
                        }
                    }
                    grid[p.row][p.col] = null;
                    plants.splice(i, 1);
                }
            }
        } else if (p.type === 'shrek') {
            p.timer -= dt;
            if (p.timer <= 0) {
                p.timer = 7.2;
                SoundFX.roar();
                addParticles(p.x + 30, p.y, '#aeea00', 22);
                projectiles.push({
                    x: p.x + 25, y: p.y, vx: 540, vy: 0, dmg: 145, kind: 'roar', pierce: true, hitSet: new Set()
                });
            }
        } else if (p.type === 'rickroll') {
            // Рикролл гипнотизирует и замедляет зомби на своей и соседних дорожках
            p.timer -= dt;
            if (p.timer <= 0) {
                p.timer = 6.5;
                addParticles(p.x, p.y, '#ff80ab', 18);
                zombies.forEach(z => {
                    if (Math.abs(z.row - p.row) <= 1 && Math.abs(z.x - p.x) < 220) {
                        z.stunTimer = 2.4;
                        z.hp -= 35;
                    }
                });
            }
        }
    }

    // Снаряды
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const proj = projectiles[i];
        proj.x += proj.vx * dt;
        proj.y += proj.vy * dt;

        if (proj.x < -40 || proj.x > canvas.width + 40 || proj.y < -40 || proj.y > canvas.height + 40) {
            projectiles.splice(i, 1);
            continue;
        }

        for (let zi = zombies.length - 1; zi >= 0; zi--) {
            const z = zombies[zi];
            if (proj.pierce && proj.hitSet.has(z)) continue;

            if (Math.abs(proj.x - z.x) < 30 && Math.abs(proj.y - z.y) < 38) {
                z.hp -= proj.dmg;
                SoundFX.hit();
                addParticles(proj.x, proj.y, proj.kind === 'star' ? '#ffd54f' : '#76ff03', 6);

                if (z.hp <= 0) {
                    handleZombieDeath(zi);
                }

                if (proj.pierce) {
                    proj.hitSet.add(z);
                } else {
                    projectiles.splice(i, 1);
                    break;
                }
            }
        }
    }

    // Зомби
    for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        if (z.hp <= 0) {
            handleZombieDeath(i);
            continue;
        }

        z.wobble += dt * 6;
        if (z.stunTimer > 0) {
            z.stunTimer -= dt;
            continue; // Танцует под рикролл!
        }

        let eatingPlant = null;
        for (let p of plants) {
            if (p.row === z.row && p.type !== 'squash' && Math.abs(z.x - p.x) < 36) {
                eatingPlant = p;
                break;
            }
        }

        if (eatingPlant) {
            z.eatTimer += dt;
            if (z.eatTimer >= 0.5) {
                z.eatTimer = 0;
                const biteDmg = z.type === 'boss' ? 85 : 25;
                eatingPlant.hp -= biteDmg;
                addParticles(eatingPlant.x, eatingPlant.y, '#ff5252', 4);
                if (eatingPlant.hp <= 0) {
                    grid[eatingPlant.row][eatingPlant.col] = null;
                    const pIdx = plants.indexOf(eatingPlant);
                    if (pIdx !== -1) plants.splice(pIdx, 1);
                }
            }
        } else {
            z.x -= z.speed * dt;
        }

        const mower = mowers[z.row];
        if (!mower.used && z.x < mower.x + 28) {
            mower.active = true;
            mower.used = true;
            SoundFX.roar();
        }

        if (z.x < 38) {
            gameOver();
            return;
        }
    }

    // Газонокосилки
    mowers.forEach(m => {
        if (m.active) {
            m.x += 510 * dt;
            for (let zi = zombies.length - 1; zi >= 0; zi--) {
                if (zombies[zi].row === m.row && Math.abs(zombies[zi].x - m.x) < 42) {
                    handleZombieDeath(zi);
                }
            }
            if (m.x > canvas.width + 60) m.active = false;
        }
    });

    // Частицы и всплывающий текст
    for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y -= 35 * dt;
        ft.life -= dt;
        if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
}

function handleZombieDeath(index) {
    const z = zombies[index];
    if (!z) return;
    addParticles(z.x, z.y, '#9ccc65', 16);

    if (z.type === 'boss') {
        score += 300;
        bossActive = false;
        bossBanner.classList.add('hidden');
        spawnSun(z.x, z.y, z.y + 15, 0, true); // Дроп Мем-Тако с босса!
    } else {
        score += 25;
        if (Math.random() < 0.08) {
            spawnSun(z.x, z.y, z.y + 15, 0, true); // Редкий дроп Мем-Тако
        }
    }

    zombies.splice(index, 1);
    updateUI();
}

function drawLawn() {
    // Дом слева
    ctx.fillStyle = gameMode === 'day' ? '#4e342e' : '#261815';
    ctx.fillRect(0, 0, GRID_LEFT - 10, canvas.height);
    ctx.fillStyle = '#1b100e';
    ctx.fillRect(0, 0, 48, canvas.height);

    // Плитка газона 5x9
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const x = GRID_LEFT + c * CELL_W;
            const y = GRID_TOP + r * CELL_H;
            if (gameMode === 'day') {
                ctx.fillStyle = (r + c) % 2 === 0 ? '#558b2f' : '#689f38';
            } else {
                ctx.fillStyle = (r + c) % 2 === 0 ? '#1b3b2b' : '#234a36';
            }
            ctx.fillRect(x, y, CELL_W, CELL_H);
            ctx.strokeStyle = 'rgba(255,255,255,0.07)';
            ctx.strokeRect(x, y, CELL_W, CELL_H);
        }
    }
}

function drawSquashPvZ1(x, y) {
    // Кабачок из первой PvZ
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 31, 27, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createLinearGradient(0, -32, 0, 30);
    grad.addColorStop(0, '#9ccc65');
    grad.addColorStop(1, '#558b2f');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -31);
    ctx.bezierCurveTo(19, -31, 31, 5, 27, 23);
    ctx.bezierCurveTo(23, 33, -23, 33, -27, 23);
    ctx.bezierCurveTo(-31, 5, -19, -31, 0, -31);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#1b5e20';
    ctx.stroke();

    ctx.strokeStyle = '#33691e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.quadraticCurveTo(6, -39, 13, -36);
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-8, 4, 7, 0, Math.PI * 2);
    ctx.arc(9, 4, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(-6, 4, 3, 0, Math.PI * 2);
    ctx.arc(11, 4, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1b5e20';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-18, -4);
    ctx.lineTo(0, 2);
    ctx.lineTo(19, -4);
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-9, 18);
    ctx.quadraticCurveTo(0, 14, 10, 18);
    ctx.stroke();

    ctx.restore();
}

function drawStarfruitPvZ2(x, y) {
    // Звездофрукт из PvZ 2
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 29, 25, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    const spikes = 5;
    const outerR = 33;
    const innerR = 15;
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, outerR);
    grad.addColorStop(0, '#fff59d');
    grad.addColorStop(0.6, '#fdd835');
    grad.addColorStop(1, '#f57f17');

    ctx.fillStyle = grad;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (i * Math.PI) / spikes - Math.PI / 2;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#e65100';
    ctx.stroke();

    ctx.fillStyle = '#212121';
    ctx.beginPath();
    ctx.arc(-6, -2, 4.5, 0, Math.PI * 2);
    ctx.arc(7, -2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-7, -3.5, 1.8, 0, Math.PI * 2);
    ctx.arc(6, -3.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#bf360c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0.5, 4, 5, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();

    ctx.restore();
}

function drawPlants() {
    plants.forEach(p => {
        const drawY = p.y - (p.jumpOffset || 0);

        if (p.type === 'squash') {
            drawSquashPvZ1(p.x, drawY);
        } else if (p.type === 'starfruit') {
            drawStarfruitPvZ2(p.x, drawY);
        } else {
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.beginPath();
            ctx.ellipse(p.x, drawY + 29, 23, 8, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = '46px serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const emojiMap = {
                sunflower: '🌻',
                shroom: '🍄',
                peashooter: '🌱',
                sigma: '🗿',
                shrek: '👹',
                rickroll: '🕺'
            };
            ctx.fillText(emojiMap[p.type] || '🌿', p.x, drawY);
        }

        if (p.hp < p.maxHp && p.type !== 'squash') {
            const w = 46;
            ctx.fillStyle = '#1b1b1b';
            ctx.fillRect(p.x - w / 2, drawY - 40, w, 6);
            ctx.fillStyle = '#00e676';
            ctx.fillRect(p.x - w / 2, drawY - 40, w * (p.hp / p.maxHp), 6);
        }
    });
}

function drawZombies() {
    zombies.forEach(z => {
        const bob = Math.sin(z.wobble) * (z.stunTimer > 0 ? 7 : 3);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.ellipse(z.x, z.y + 31, z.type === 'boss' ? 32 : 22, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = z.type === 'boss' ? '64px serif' : '46px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        let icon = '🧟';
        if (z.type === 'cone') icon = '🧟‍♂️';
        if (z.type === 'runner') icon = '🏃‍♂️';
        if (z.type === 'boss') icon = '🧌';
        ctx.fillText(icon, z.x, z.y + bob);

        if (z.type === 'cone') {
            ctx.font = '24px serif';
            ctx.fillText('⚠️', z.x, z.y - 29 + bob);
        } else if (z.type === 'boss') {
            ctx.font = '26px serif';
            ctx.fillText('👑', z.x, z.y - 38 + bob);
        }

        if (z.stunTimer > 0) {
            ctx.font = '20px serif';
            ctx.fillText('🎶', z.x + 22, z.y - 25);
        }

        const w = z.type === 'boss' ? 68 : 46;
        ctx.fillStyle = '#1b1b1b';
        ctx.fillRect(z.x - w / 2, z.y - 45, w, 6);
        ctx.fillStyle = z.type === 'boss' ? '#ff9100' : '#ff5252';
        ctx.fillRect(z.x - w / 2, z.y - 45, w * Math.max(0, z.hp / z.maxHp), 6);
    });
}

function drawProjectiles() {
    projectiles.forEach(pr => {
        if (pr.kind === 'pea') {
            ctx.fillStyle = '#76ff03';
            ctx.beginPath();
            ctx.arc(pr.x, pr.y, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#1b5e20';
            ctx.lineWidth = 2;
            ctx.stroke();
        } else if (pr.kind === 'star') {
            ctx.font = '22px serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('⭐', pr.x, pr.y);
        } else if (pr.kind === 'roar') {
            ctx.strokeStyle = '#aeea00';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(pr.x, pr.y, 26, -0.42 * Math.PI, 0.42 * Math.PI);
            ctx.stroke();
        }
    });
}

function drawMowers() {
    mowers.forEach(m => {
        if (m.used && !m.active) return;
        const y = GRID_TOP + m.row * CELL_H + CELL_H / 2;
        ctx.font = '35px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🚜', m.x, y);
    });
}

function drawSuns() {
    suns.forEach(s => {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.fillStyle = s.isTaco ? 'rgba(0, 230, 118, 0.35)' : 'rgba(255, 213, 79, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, s.radius + 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '34px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.isTaco ? '🌮' : '☀️', 0, 0);
        ctx.restore();
    });
}

function drawParticlesAndTexts() {
    particles.forEach(pt => {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, pt.life * 1.5);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    });

    floatingTexts.forEach(ft => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, ft.life);
        ctx.font = '900 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
    });
}

function gameLoop(timestamp) {
    if (!gameRunning) return;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);

    ctx.save();
    if (shakeTimer > 0) {
        const dx = (Math.random() - 0.5) * 10;
        const dy = (Math.random() - 0.5) * 10;
        ctx.translate(dx, dy);
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawLawn();
    drawMowers();
    drawPlants();
    drawZombies();
    drawProjectiles();
    drawSuns();
    drawParticlesAndTexts();
    ctx.restore();

    requestAnimationFrame(gameLoop);
}

function gameOver() {
    gameRunning = false;
    SoundFX.roar();
    overlayTitle.textContent = 'ЗОМБИ СЪЕЛИ ТВОЙ ВАЙБ!';
    overlayDesc.innerHTML = `Режим: <b>${gameMode === 'day' ? 'День' : 'Ночь'}</b> • Волна: <b>${wave}</b> • Счёт: <b>${score}</b>.<br>Попробуй ещё раз!`;
    startBtn.textContent = 'ЕЩЁ РАЗ!';
    overlayScreen.style.display = 'flex';
}

startBtn.addEventListener('click', () => {
    SoundFX.init();
    overlayScreen.style.display = 'none';
    initGame();
    gameRunning = true;
    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
});

buildSeedBank();

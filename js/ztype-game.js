document.addEventListener("DOMContentLoaded", async () => {
    if (window.HaygAPI) await window.HaygAPI.requireAuth();

    // --- DOM Elements ---
    const canvas = document.getElementById("game-canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    const hud = document.getElementById("hud");
    const scoreDisplay = document.getElementById("score-display");
    const comboDisplay = document.getElementById("combo-display");
    const comboMult = document.getElementById("combo-mult");
    const levelDisplay = document.getElementById("level-display");
    const livesDisplay = document.getElementById("lives-display");
    const startMenu = document.getElementById("start-menu");
    const startBtn = document.getElementById("start-btn");
    const gameOver = document.getElementById("game-over");
    const retryBtn = document.getElementById("retry-btn");
    const finalScore = document.getElementById("final-score");
    const finalBestScore = document.getElementById("final-best-score");
    const recordNote = document.getElementById("ztype-record-note");
    const difficultySelect = document.getElementById("ztype-level-select");
    const startBestScore = document.getElementById("ztype-start-best");
    const finalDifficulty = document.getElementById("final-difficulty");
    const finalWords = document.getElementById("final-words");
    const finalAccuracy = document.getElementById("final-accuracy");
    const wordTarget = document.getElementById("word-target");
    const keyboardContainer = document.getElementById("keyboard-container");

    // --- Game State ---
    let width, height;
    let isPlaying = false;
    let lastTime = 0;
    let score = 0;
    let combo = 0;
    let level = 1;
    let lives = 3;
    let wordsCompleted = 0;
    let totalKeystrokes = 0;
    let correctKeystrokes = 0;
    const bestScores = { easy: 0, medium: 0, hard: 0 };
    let currentDifficulty = difficultySelect?.value || "hard";
    let signedInUserId = null;
    let personalBestPromise = Promise.resolve();

    function bestScoreStorageKey(difficulty) {
        return signedInUserId
            ? `ztype_${difficulty}_best_${signedInUserId}`
            : `ztype_${difficulty}_best_guest`;
    }

    function getModeName(difficulty) {
        return `ztype_${difficulty}`;
    }

    function getDifficultyLabel(difficulty) {
        return {
            easy: "Դիւրին",
            medium: "Միջին",
            hard: "Դժուար"
        }[difficulty] || "Դժուար";
    }

    function renderSelectedBest() {
        const difficulty = difficultySelect?.value || "hard";
        startBestScore.textContent = `Լաւագոյն նիշ՝ ${bestScores[difficulty] || 0}`;
    }

    async function loadPersonalBest() {
        const user = await window.HaygAPI?.getCurrentUser();
        signedInUserId = user?.id || null;

        for (const difficulty of Object.keys(bestScores)) {
            const storageKey = bestScoreStorageKey(difficulty);
            let localBest = 0;
            try {
                localBest = Number(localStorage.getItem(storageKey)) || 0;
            } catch (error) {
                console.error("Could not load ZType personal best from local storage:", error);
            }
            bestScores[difficulty] = localBest;

            if (signedInUserId && window.HaygAPI?.getPersonalBest) {
                try {
                    const databaseBest = Number(await window.HaygAPI.getPersonalBest(getModeName(difficulty))) || 0;
                    bestScores[difficulty] = Math.max(localBest, databaseBest);
                    if (bestScores[difficulty] > databaseBest) {
                        await window.HaygAPI.updatePersonalBest(getModeName(difficulty), bestScores[difficulty]);
                    }
                    if (bestScores[difficulty] > localBest) {
                        localStorage.setItem(storageKey, String(bestScores[difficulty]));
                    }
                } catch (error) {
                    console.error(`Could not load ${difficulty} ZType personal best:`, error);
                }
            }
        }
        renderSelectedBest();
        finalBestScore.textContent = String(bestScores[currentDifficulty] || 0);
    }

    async function savePersonalBest(difficulty, score) {
        const previousBest = bestScores[difficulty] || 0;
        if (score <= previousBest) return false;

        bestScores[difficulty] = score;
        finalBestScore.textContent = String(score);
        renderSelectedBest();
        recordNote.textContent = "Նոր անձնական լաւագոյն։";
        const panel = gameOver.querySelector(".overlay-panel");
        panel.classList.remove("new-record");
        void panel.offsetWidth;
        panel.classList.add("new-record");
        playSound("record");
        try {
            localStorage.setItem(bestScoreStorageKey(difficulty), String(score));
        } catch (error) {
            console.error("Could not save ZType personal best locally:", error);
        }

        if (signedInUserId && window.HaygAPI?.updatePersonalBest) {
            try {
                await window.HaygAPI.updatePersonalBest(getModeName(difficulty), score);
            } catch (error) {
                console.error(`Could not save ${difficulty} ZType personal best to the database:`, error);
            }
            try {
                await window.HaygAPI.updatePersonalBest("ztype", score);
            } catch (error) {
                console.error("Could not update overall ZType personal best:", error);
            }
        }
        return true;
    }

    // Entities
    let stars = [];
    let enemies = [];
    let particles = [];
    let projectiles = [];

    // Typing state
    let targetEnemy = null;
    let targetIndex = 0;
    let spawnTimer = 0;
    let levelTimer = 0;

    // --- Audio System ---
    let audioCtx;
    let explodeBuffer = null;
    function initAudio() {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        if (!audioCtx) {
            audioCtx = new AudioContextClass();
            const bufSize = Math.floor(audioCtx.sampleRate * 0.2);
            explodeBuffer = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
            const data = explodeBuffer.getChannelData(0);
            for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(error => console.error('Could not resume ZType audio:', error));
        }
    }

    function playSound(type) {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);

        if (type === 'shoot') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(800, t);
            osc.frequency.exponentialRampToValueAtTime(300, t + 0.1);
            gain.gain.setValueAtTime(0.3, t);
            gain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
            osc.start(t);
            osc.stop(t + 0.1);
        } else if (type === 'error') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(150, t);
            osc.frequency.exponentialRampToValueAtTime(100, t + 0.15);
            gain.gain.setValueAtTime(0.4, t);
            gain.gain.exponentialRampToValueAtTime(0.01, t + 0.15);
            osc.start(t);
            osc.stop(t + 0.15);
        } else if (type === 'explode') {
            if (!explodeBuffer) return;
            const noise = audioCtx.createBufferSource();
            noise.buffer = explodeBuffer;
            const filter = audioCtx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 1000;
            noise.connect(filter);
            filter.connect(gain);
            gain.gain.setValueAtTime(0.5, t);
            gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
            noise.start(t);
        } else if (type === 'record') {
            [660, 880, 1100].forEach((frequency, index) => {
                const noteStart = t + index * 0.1;
                const noteOscillator = audioCtx.createOscillator();
                const noteGain = audioCtx.createGain();
                noteOscillator.type = 'sine';
                noteOscillator.frequency.setValueAtTime(frequency, noteStart);
                noteGain.gain.setValueAtTime(0.0001, noteStart);
                noteGain.gain.linearRampToValueAtTime(0.12, noteStart + 0.015);
                noteGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.24);
                noteOscillator.connect(noteGain);
                noteGain.connect(audioCtx.destination);
                noteOscillator.start(noteStart);
                noteOscillator.stop(noteStart + 0.25);
            });
        }
    }

    // --- Setup ---
    const STAR_ALPHA_LEVELS = [0.3, 0.55, 0.85];
    let starBuckets = [[], [], []];

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = width;
        canvas.height = height;
        initStars();
    }
    window.addEventListener("resize", resize);
    resize();

    // Armenian Keyboard Layout
    const keyButtonMap = new Map();
    function initKeyboard() {
        keyboardContainer.innerHTML = '';
        keyButtonMap.clear();
        window.HaygKeyboard.getRows().forEach(rowLetters => {
            const rEl = document.createElement('div');
            rEl.className = 'keyboard-row';
            const row = [...rowLetters.toLowerCase()];
            row.forEach(key => {
                const btn = document.createElement('button');
                btn.textContent = key;
                btn.dataset.key = key;
                keyButtonMap.set(key, btn);

                btn.addEventListener('touchstart', (e) => {
                    e.preventDefault();
                    handleInput(key);
                    btn.classList.add('pressed');
                });
                btn.addEventListener('touchend', () => btn.classList.remove('pressed'));
                btn.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    handleInput(key);
                    btn.classList.add('pressed');
                });
                btn.addEventListener('mouseup', () => btn.classList.remove('pressed'));
                btn.addEventListener('mouseleave', () => btn.classList.remove('pressed'));

                rEl.appendChild(btn);
            });
            keyboardContainer.appendChild(rEl);
        });
    }

    // --- Starfield ---
    function initStars() {
        stars = [];
        starBuckets = [[], [], []];
        const starCount = Math.min(70, Math.max(30, Math.floor((width * height) / 18000)));
        for (let i = 0; i < starCount; i++) {
            const bucketIdx = i % 3;
            const star = {
                x: Math.random() * width,
                y: Math.random() * height,
                size: Math.random() * 1.8 + 0.8,
                speed: Math.random() * 0.5 + 0.1
            };
            stars.push(star);
            starBuckets[bucketIdx].push(star);
        }
    }

    function drawBackground(dt) {
        ctx.fillStyle = "#050a18";
        ctx.fillRect(0, 0, width, height);

        const dtScale = dt / 16;
        for (let b = 0; b < 3; b++) {
            const bucket = starBuckets[b];
            ctx.fillStyle = `rgba(255, 255, 255, ${STAR_ALPHA_LEVELS[b]})`;
            for (let i = 0; i < bucket.length; i++) {
                const s = bucket[i];
                s.y += s.speed * dtScale;
                if (s.y > height) {
                    s.y = 0;
                    s.x = Math.random() * width;
                }
                ctx.fillRect(s.x, s.y, s.size, s.size);
            }
        }
    }

    // --- Ship (pre-rendered sprite) ---
    const ship = {
        x: 0,
        y: 0,
        size: 20,
        sprite: null,
        halfSprite: 0,
        initSprite() {
            const pad = 18;
            const dim = (this.size + pad) * 2;
            const off = document.createElement("canvas");
            off.width = dim;
            off.height = dim;
            const octx = off.getContext("2d");
            const half = dim / 2;
            octx.translate(half, half);

            // Soft outer glow without per-frame shadowBlur
            octx.beginPath();
            octx.moveTo(0, -this.size - 4);
            octx.lineTo(this.size + 4, this.size + 4);
            octx.lineTo(0, this.size * 0.5 + 3);
            octx.lineTo(-this.size - 4, this.size + 4);
            octx.closePath();
            octx.fillStyle = "rgba(0, 229, 255, 0.22)";
            octx.fill();

            octx.beginPath();
            octx.moveTo(0, -this.size);
            octx.lineTo(this.size, this.size);
            octx.lineTo(0, this.size * 0.5);
            octx.lineTo(-this.size, this.size);
            octx.closePath();

            const grad = octx.createLinearGradient(0, -this.size, 0, this.size);
            grad.addColorStop(0, "#ffffff");
            grad.addColorStop(1, "#00e5ff");
            octx.fillStyle = grad;
            octx.fill();

            this.sprite = off;
            this.halfSprite = half;
        },
        draw() {
            if (!this.sprite) this.initSprite();
            ctx.drawImage(this.sprite, (this.x - this.halfSprite) | 0, (this.y - this.halfSprite) | 0);
        }
    };

    // --- Entities ---
    const ENEMY_FONT = "bold 16px Outfit";
    const MAX_PARTICLES = 100;

    function traceHexagon(targetCtx, radius) {
        targetCtx.beginPath();
        for (let i = 0; i < 6; i++) {
            const angle = (Math.PI / 3) * i;
            const px = Math.cos(angle) * radius;
            const py = Math.sin(angle) * radius;
            if (i === 0) targetCtx.moveTo(px, py);
            else targetCtx.lineTo(px, py);
        }
        targetCtx.closePath();
    }

    class Enemy {
        constructor(word, type = "basic") {
            this.word = word;
            this.type = type;
            this.x = Math.random() * Math.max(40, width - 100) + 50;
            this.y = -50;
            this.radius = 25 + word.length * 2;

            // Stats based on level & cached difficulty
            let speedMult = 1;
            if (currentDifficulty === "easy") speedMult = 0.5;
            else if (currentDifficulty === "medium") speedMult = 0.75;

            this.baseSpeed = (0.2 + Math.random() * 0.2) * (1 + level * 0.1) * speedMult;
            if (type === "fast") this.baseSpeed *= 1.8;
            if (type === "tank") this.baseSpeed *= 0.5;

            this.speed = this.baseSpeed;
            this.color = type === "fast" ? "#ff00e5" : type === "tank" ? "#ff8800" : "#ff4455";
            this.glowColor = type === "fast"
                ? "rgba(255, 0, 229, 0.22)"
                : type === "tank"
                    ? "rgba(255, 136, 0, 0.22)"
                    : "rgba(255, 68, 85, 0.22)";

            // Pre-measure character positions once (avoids per-frame measureText)
            ctx.font = ENEMY_FONT;
            const totalW = ctx.measureText(this.word).width;
            let curX = -totalW / 2;
            this.charPositions = new Array(this.word.length);
            for (let i = 0; i < this.word.length; i++) {
                const charW = ctx.measureText(this.word[i]).width;
                this.charPositions[i] = curX + charW / 2;
                curX += charW;
            }

            // Pre-render inactive enemy sprite (hexagon + glow + word)
            this.idleSprite = null;
            this.spriteHalfW = 0;
            this.spriteHalfH = 0;
            this.buildIdleSprite(totalW);
        }

        buildIdleSprite(wordWidth) {
            const pad = 16;
            const halfW = Math.ceil(Math.max(this.radius, wordWidth / 2) + pad);
            const halfH = Math.ceil(this.radius + pad);
            const off = document.createElement("canvas");
            off.width = halfW * 2;
            off.height = halfH * 2;
            const octx = off.getContext("2d");

            octx.translate(halfW, halfH);

            // Outer soft glow ring + hexagon fill/stroke
            traceHexagon(octx, this.radius);
            octx.fillStyle = "rgba(10, 20, 40, 0.82)";
            octx.fill();
            octx.strokeStyle = this.glowColor;
            octx.lineWidth = 7;
            octx.stroke();

            octx.strokeStyle = this.color;
            octx.lineWidth = 2;
            octx.stroke();

            // Single centered text draw
            octx.font = ENEMY_FONT;
            octx.textAlign = "center";
            octx.textBaseline = "middle";
            octx.fillStyle = "#ffffff";
            octx.fillText(this.word, 0, 0);

            this.idleSprite = off;
            this.spriteHalfW = halfW;
            this.spriteHalfH = halfH;
        }

        update(dt) {
            this.y += this.speed * (dt / 16);
        }

        draw(isActive, progress) {
            if (!isActive) {
                ctx.drawImage(
                    this.idleSprite,
                    this.x - this.spriteHalfW,
                    this.y - this.spriteHalfH
                );
                return;
            }

            ctx.save();
            ctx.translate(this.x, this.y);

            // Active hexagon with fast double-stroke cyan glow
            traceHexagon(ctx, this.radius);
            ctx.fillStyle = "rgba(10, 20, 40, 0.88)";
            ctx.fill();
            ctx.strokeStyle = "rgba(0, 229, 255, 0.28)";
            ctx.lineWidth = 8;
            ctx.stroke();

            ctx.strokeStyle = "#00e5ff";
            ctx.lineWidth = 3;
            ctx.stroke();

            // Pre-measured character rendering (no measureText or shadowBlur)
            ctx.font = ENEMY_FONT;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            for (let i = 0; i < this.word.length; i++) {
                if (i < progress) {
                    ctx.fillStyle = "#666";
                } else if (i === progress) {
                    ctx.fillStyle = "#00e5ff";
                } else {
                    ctx.fillStyle = "#fff";
                }
                ctx.fillText(this.word[i], this.charPositions[i], 0);
            }

            ctx.restore();
        }
    }

    class Particle {
        constructor(x, y, color) {
            this.x = x;
            this.y = y;
            const angle = Math.random() * Math.PI * 2;
            const speed = Math.random() * 5 + 2;
            this.vx = Math.cos(angle) * speed;
            this.vy = Math.sin(angle) * speed;
            this.life = 1.0;
            this.decay = Math.random() * 0.05 + 0.02;
            this.color = color;
            this.size = Math.random() * 3 + 1.5;
        }
        update(dt) {
            const dtScale = dt / 16;
            this.x += this.vx * dtScale;
            this.y += this.vy * dtScale;
            this.life -= this.decay * dtScale;
        }
        draw() {
            ctx.globalAlpha = this.life > 0 ? this.life : 0;
            ctx.fillStyle = this.color;
            const half = this.size * 0.5;
            ctx.fillRect((this.x - half) | 0, (this.y - half) | 0, this.size, this.size);
        }
    }

    class Projectile {
        constructor(x, y, tx, ty) {
            this.x = x;
            this.y = y;
            this.tx = tx;
            this.ty = ty;
            const dx = tx - x;
            const dy = ty - y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            this.vx = (dx / dist) * 20;
            this.vy = (dy / dist) * 20;
            this.life = 1;
        }
        update(dt) {
            const dtScale = dt / 16;
            this.x += this.vx * dtScale;
            this.y += this.vy * dtScale;

            // Check hit (squared distance avoids sqrt)
            const dx = this.tx - this.x;
            const dy = this.ty - this.y;
            if (dx * dx + dy * dy < 400) {
                this.life = 0;
                createExplosion(this.tx, this.ty, "#00e5ff", 5);
            }
        }
        draw() {
            const ix = this.x | 0;
            const iy = this.y | 0;
            ctx.fillStyle = "rgba(0, 229, 255, 0.35)";
            ctx.fillRect(ix - 6, iy - 6, 12, 12);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(ix - 3, iy - 3, 6, 6);
        }
    }

    function createExplosion(x, y, color, count = 15) {
        const available = MAX_PARTICLES - particles.length;
        const spawnCount = Math.min(count, available);
        for (let i = 0; i < spawnCount; i++) {
            particles.push(new Particle(x, y, color));
        }
    }

    // --- Game Logic ---
    function spawnEnemy() {
        if (!ztypeWords) return;

        let pool = ztypeWords.easy;
        let type = "basic";

        // Difficulty scaling
        const rand = Math.random();
        if (level >= 2 && rand > 0.6) {
            pool = ztypeWords.medium;
            type = "fast";
        }
        if (level >= 3 && rand > 0.8) {
            pool = ztypeWords.hard;
            type = "tank";
        }

        const poolName = pool === ztypeWords.hard ? "hard" : pool === ztypeWords.medium ? "medium" : "easy";
        const word = window.HaygContentCycle.next(`ztype-${poolName}`, pool);
        enemies.push(new Enemy(word, type));
    }

    function getRandomWord() {
        const pool = ztypeWords.easy;
        return pool[Math.floor(Math.random() * pool.length)];
    }

    let lastHudScore = -1;
    let lastHudCombo = -1;
    let lastHudMult = -1;
    let lastHudLevel = -1;
    let lastHudLives = -1;

    function updateHUD() {
        if (score !== lastHudScore) {
            lastHudScore = score;
            scoreDisplay.textContent = score;
        }
        if (combo !== lastHudCombo) {
            lastHudCombo = combo;
            comboDisplay.textContent = combo;
            let mult = 1;
            if (combo >= 5) mult = 2;
            if (combo >= 10) mult = 3;
            if (combo >= 20) mult = 4;
            if (combo >= 30) mult = 5;
            if (mult !== lastHudMult) {
                lastHudMult = mult;
                comboMult.textContent = `x${mult}`;
            }
        }
        if (level !== lastHudLevel) {
            lastHudLevel = level;
            levelDisplay.textContent = level;
        }
        if (lives !== lastHudLives) {
            lastHudLives = lives;
            const heartSvg = '<svg class="ztype-heart-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
            livesDisplay.innerHTML = heartSvg.repeat(Math.max(0, lives));
        }
    }

    let renderedTargetEnemy = null;
    function updateWordTarget() {
        if (!targetEnemy) {
            renderedTargetEnemy = null;
            wordTarget.classList.add('hidden');
            return;
        }

        wordTarget.classList.remove('hidden');

        if (renderedTargetEnemy !== targetEnemy) {
            renderedTargetEnemy = targetEnemy;
            wordTarget.innerHTML = '';
            const frag = document.createDocumentFragment();
            for (let i = 0; i < targetEnemy.word.length; i++) {
                const span = document.createElement('span');
                span.className = 'letter';
                span.textContent = targetEnemy.word[i];
                frag.appendChild(span);
            }
            wordTarget.appendChild(frag);
        }

        const spans = wordTarget.children;
        for (let i = 0; i < spans.length; i++) {
            if (i < targetIndex) {
                spans[i].className = 'letter typed';
            } else if (i === targetIndex) {
                spans[i].className = 'letter current';
            } else {
                spans[i].className = 'letter';
            }
        }
    }

    function getComboMultiplier() {
        if (combo >= 30) return 5;
        if (combo >= 20) return 4;
        if (combo >= 10) return 3;
        if (combo >= 5) return 2;
        return 1;
    }

    function handleInput(key) {
        if (!isPlaying) return;
        if (!audioCtx || audioCtx.state === 'suspended') initAudio();

        const k = key.toLowerCase();

        if (k === '⌫') {
            if (targetEnemy && targetIndex > 0) {
                targetIndex--;
                score--;
                combo--;
                totalKeystrokes--;
                correctKeystrokes--;
                updateHUD();
                updateWordTarget();
            }
            return;
        }

        // Find target
        if (!targetEnemy) {
            // Find lowest enemy starting with this letter
            let bestEnemy = null;
            let lowestY = -1000;

            for (let e of enemies) {
                if (e.word[0].toLowerCase() === k && e.y > lowestY) {
                    bestEnemy = e;
                    lowestY = e.y;
                }
            }

            if (bestEnemy) {
                targetEnemy = bestEnemy;
                targetIndex = 0;
            } else {
                combo = 0;
                playSound('error');
                updateHUD();
                return;
            }
        }

        // Check letter
        if (targetEnemy.word[targetIndex].toLowerCase() === k) {
            // Correct
            totalKeystrokes++;
            correctKeystrokes++;
            combo++;
            score += 1; // 1 XP per correct character
            targetIndex++;

            playSound('shoot');
            projectiles.push(new Projectile(ship.x, ship.y, targetEnemy.x, targetEnemy.y));

            if (targetIndex >= targetEnemy.word.length) {
                // Word complete
                wordsCompleted++;
                score += targetEnemy.word.length * 2; // Extra 2 XP per character on word completion
                createExplosion(targetEnemy.x, targetEnemy.y, targetEnemy.color, 30);
                playSound('explode');

                const idx = enemies.indexOf(targetEnemy);
                if (idx !== -1) enemies.splice(idx, 1);
                targetEnemy = null;
                targetIndex = 0;
            }
        } else {
            // Wrong
            totalKeystrokes++;
            combo = 0;
            playSound('error');

            if (targetEnemy.type === 'tank') {
                targetIndex = 0; // Punish tank mistakes
            }
        }

        updateHUD();
        updateWordTarget();
    }

    // --- Main Loop ---
    function update(dt) {
        // Timers
        spawnTimer += dt;
        let spawnMult = 1;
        if (currentDifficulty === "easy") spawnMult = 1.5;
        else if (currentDifficulty === "medium") spawnMult = 1.25;

        const spawnRate = Math.max(800, 2000 - level * 100) * spawnMult;
        if (spawnTimer > spawnRate) {
            spawnTimer = 0;
            spawnEnemy();
        }

        levelTimer += dt;
        if (levelTimer > 30000) { // Level up every 30s
            levelTimer = 0;
            level++;
            updateHUD();
        }

        // Entities
        ship.x = width / 2;
        ship.y = height - 250; // Above keyboard

        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            e.update(dt);

            // Reached bottom
            if (e.y > height - 200) {
                createExplosion(e.x, e.y, e.color, 20);
                playSound('explode');
                enemies.splice(i, 1);
                lives--;

                if (e === targetEnemy) {
                    targetEnemy = null;
                    targetIndex = 0;
                    updateWordTarget();
                }

                updateHUD();

                if (lives <= 0) {
                    endGame();
                }
            }
        }

        for (let i = projectiles.length - 1; i >= 0; i--) {
            const p = projectiles[i];
            p.update(dt);
            if (p.life <= 0) {
                projectiles[i] = projectiles[projectiles.length - 1];
                projectiles.pop();
            }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.update(dt);
            if (p.life <= 0) {
                particles[i] = particles[particles.length - 1];
                particles.pop();
            }
        }
    }

    function render(dt) {
        drawBackground(dt);

        if (particles.length > 0) {
            for (let i = 0; i < particles.length; i++) {
                particles[i].draw();
            }
            ctx.globalAlpha = 1.0;
        }

        for (let i = 0; i < projectiles.length; i++) {
            projectiles[i].draw();
        }

        for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (e !== targetEnemy) {
                e.draw(false, 0);
            }
        }
        if (targetEnemy) {
            targetEnemy.draw(true, targetIndex);
        }

        ship.draw();
    }

    function loop(timestamp) {
        if (!isPlaying) return;

        const dt = Math.max(0, Math.min(timestamp - lastTime, 50));
        lastTime = timestamp;

        update(dt);
        render(dt);

        requestAnimationFrame(loop);
    }

    // --- Game Flow ---
    function startGame() {
        initAudio();
        currentDifficulty = difficultySelect?.value || "hard";
        startMenu.classList.add("hidden");
        gameOver.classList.add("hidden");
        recordNote.textContent = "";
        gameOver.querySelector(".overlay-panel").classList.remove("new-record");
        hud.classList.remove("hidden");

        score = 0;
        combo = 0;
        level = 1;
        lives = 3;
        wordsCompleted = 0;
        totalKeystrokes = 0;
        correctKeystrokes = 0;

        enemies = [];
        particles = [];
        projectiles = [];
        targetEnemy = null;
        targetIndex = 0;

        spawnTimer = 0;
        levelTimer = 0;

        isPlaying = true;
        lastTime = performance.now();
        updateHUD();
        updateWordTarget();

        // Initial spawn
        spawnEnemy();

        requestAnimationFrame(loop);
    }

    async function endGame() {
        if (!isPlaying) return;
        isPlaying = false;
        hud.classList.add("hidden");
        wordTarget.classList.add("hidden");
        gameOver.classList.remove("hidden");

        finalScore.textContent = score;
        finalWords.textContent = wordsCompleted;

        const acc = totalKeystrokes > 0 ? Math.round((correctKeystrokes / totalKeystrokes) * 100) : 0;
        finalAccuracy.textContent = acc + "%";
        finalDifficulty.textContent = getDifficultyLabel(currentDifficulty);
        recordNote.textContent = "";
        finalBestScore.textContent = String(bestScores[currentDifficulty] || 0);

        await personalBestPromise;
        const bestSave = savePersonalBest(currentDifficulty, score);
        if (window.HaygAPI) {
            try {
                await window.HaygAPI.updateScore('ztype', score);
            } catch (error) {
                console.error("Could not save ZType score:", error);
            }
        }
        await bestSave;
    }

    // --- Event Listeners ---
    document.getElementById("hud-back").addEventListener("click", () => {
        isPlaying = false;
        hud.classList.add("hidden");
        wordTarget.classList.add("hidden");
        startMenu.classList.remove("hidden");
    });

    startBtn.addEventListener("click", startGame);
    retryBtn.addEventListener("click", startGame);
    difficultySelect.addEventListener("change", renderSelectedBest);

    document.addEventListener("keydown", (e) => {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (isPlaying) {
            let k = e.key;
            if (k === "Backspace") {
                e.preventDefault();
            }
            if ((k.length === 1 && k !== " ") || k === "Backspace") {
                if (k === "Backspace") k = "⌫";
                handleInput(k);

                // Visual feedback on virtual keyboard
                const btn = keyButtonMap.get(k);
                if (btn) {
                    btn.classList.add('pressed');
                    setTimeout(() => btn.classList.remove('pressed'), 100);
                }
            }
        }
    });

    initKeyboard();
    window.HaygKeyboard.onLayoutChange(initKeyboard);
    initStars();
    drawBackground(0); // Initial draw behind menu
    personalBestPromise = loadPersonalBest();
});

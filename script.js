// Kid Car Racer - plain JavaScript, no libraries.
// Runs well on GitHub Pages.

(() => {
  'use strict';

  // ----- DOM -----
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const speedEl = document.getElementById('speed');

  const carColorInput = document.getElementById('carColor');
  const difficultySelect = document.getElementById('difficulty');
  const startBtn = document.getElementById('startBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const resetBtn = document.getElementById('resetBtn');

  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayText = document.getElementById('overlayText');
  const overlayResume = document.getElementById('overlayResume');
  const overlayRestart = document.getElementById('overlayRestart');

  const soundToggle = document.getElementById('soundToggle');
  const touchToggle = document.getElementById('touchToggle');
  const touchControls = document.getElementById('touchControls');

  // ----- Utilities -----
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => Math.random() * (max - min) + min;
  const chance = (p) => Math.random() < p;

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w/2, h/2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // ----- Simple sounds (WebAudio) -----
  let audioCtx = null;
  function getAudioCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx;
  }
  function beep(freq = 440, dur = 0.06, type = 'sine', gain = 0.05) {
    if (!soundToggle.checked) return;
    const ac = getAudioCtx();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = gain;
    o.connect(g);
    g.connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + dur);
  }
  function noisePop(dur = 0.10, gain = 0.05) {
    if (!soundToggle.checked) return;
    const ac = getAudioCtx();
    const bufferSize = ac.sampleRate * dur;
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const g = ac.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(ac.destination);
    src.start();
  }

  // ----- Game config -----
  const W = canvas.width;
  const H = canvas.height;

  const road = {
    x: W * 0.18,
    y: 0,
    w: W * 0.64,
    h: H,
    laneCount: 3,
  };

  const player = {
    x: W * 0.5,
    y: H * 0.78,
    w: 46,
    h: 82,
    color: carColorInput.value,
    vx: 0,
    targetX: W * 0.5,
    maxSpeedX: 560, // px/s
    steer: 0, // -1..1
    boostReady: true,
    boostCooldown: 0,
  };

  const state = {
    running: false,
    paused: false,
    gameOver: false,
    tPrev: 0,
    score: 0,
    best: Number(localStorage.getItem('kid_car_racer_best') || 0),
    speed: 0,     // road speed
    baseSpeed: 230,
    maxSpeed: 560,
    accel: 360,
    decel: 520,
    spawnTimer: 0,
    stripeOffset: 0,
    vignette: 0,
    oilSlip: 0,
  };

  bestEl.textContent = String(state.best);

  function difficultySettings() {
    const d = difficultySelect.value;
    if (d === 'easy') {
      return { spawnEvery: [0.80, 1.10], hazardChance: 0.80, starChance: 0.25, speedMult: 0.92 };
    }
    if (d === 'hard') {
      return { spawnEvery: [0.45, 0.70], hazardChance: 0.92, starChance: 0.15, speedMult: 1.07 };
    }
    return { spawnEvery: [0.60, 0.90], hazardChance: 0.88, starChance: 0.20, speedMult: 1.00 };
  }

  // ----- Entities -----
  const obstacles = []; // cones + oil
  const pickups = [];   // stars

  function resetGame(keepBest = true) {
    obstacles.length = 0;
    pickups.length = 0;

    state.running = false;
    state.paused = false;
    state.gameOver = false;
    state.tPrev = 0;
    state.score = 0;
    state.speed = state.baseSpeed * difficultySettings().speedMult;
    state.spawnTimer = 0;
    state.stripeOffset = 0;
    state.vignette = 0;
    state.oilSlip = 0;

    player.color = carColorInput.value;
    player.x = W * 0.5;
    player.targetX = player.x;
    player.vx = 0;
    player.steer = 0;
    player.boostReady = true;
    player.boostCooldown = 0;

    if (!keepBest) {
      state.best = 0;
      localStorage.setItem('kid_car_racer_best', '0');
      bestEl.textContent = '0';
    }

    scoreEl.textContent = '0';
    speedEl.textContent = '0';
    hideOverlay();
    draw(0);
  }

  // ----- Spawning -----
  function laneX(laneIndex) {
    const laneW = road.w / road.laneCount;
    return road.x + laneW * (laneIndex + 0.5);
  }

  function spawnSomething() {
    const { hazardChance, starChance } = difficultySettings();
    const lane = Math.floor(rand(0, road.laneCount));
    const x = laneX(lane);
    const y = -60;

    // Stars are separate from hazards
    if (chance(starChance)) {
      pickups.push({
        type: 'star',
        x,
        y,
        r: 18,
        vy: state.speed + 60,
        wobble: rand(0, Math.PI * 2),
      });
      return;
    }

    // Hazards: cones or oil
    if (chance(hazardChance)) {
      if (chance(0.72)) {
        obstacles.push({
          type: 'cone',
          x,
          y,
          w: 34,
          h: 44,
          vy: state.speed + rand(40, 120),
        });
      } else {
        obstacles.push({
          type: 'oil',
          x,
          y,
          r: 22,
          vy: state.speed + rand(20, 80),
        });
      }
    }
  }

  // ----- Input -----
  const keys = new Set();
  let pointerDown = false;

  function setPaused(p) {
    if (!state.running) return;
    state.paused = p;
    if (state.paused) {
      showOverlay('Paused', 'Press Space (or Resume) to continue.');
    } else {
      hideOverlay();
      // resume timing
      state.tPrev = performance.now();
      requestAnimationFrame(loop);
    }
  }

  function togglePause() {
    if (!state.running) return;
    setPaused(!state.paused);
  }

  function startGame() {
    if (state.running && !state.gameOver) return;
    // resume audio on user gesture
    if (soundToggle.checked) { try { getAudioCtx().resume(); } catch {} }

    resetGame(true);
    state.running = true;
    state.paused = false;
    state.gameOver = false;
    state.tPrev = performance.now();
    beep(660, 0.07, 'square', 0.05);
    requestAnimationFrame(loop);
  }

  function gameOver(reason = 'Oops!') {
    state.gameOver = true;
    state.running = false;
    state.paused = false;

    if (state.score > state.best) {
      state.best = state.score;
      localStorage.setItem('kid_car_racer_best', String(state.best));
      bestEl.textContent = String(state.best);
    }

    noisePop(0.12, 0.06);
    showOverlay('Game Over', `${reason} Press Restart (or Start) to play again.`);
  }

  function doBoost() {
    if (!state.running || state.paused || state.gameOver) return;
    if (!player.boostReady) return;
    player.boostReady = false;
    player.boostCooldown = 2.2; // seconds
    state.speed = clamp(state.speed + 180, state.baseSpeed, state.maxSpeed);
    beep(880, 0.06, 'sawtooth', 0.05);
    // little sparkle score
    state.score += 15;
  }

  // Keyboard
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' ','a','d','w','s','A','D','W','S','b','B','m','M'].includes(e.key)) {
      e.preventDefault();
    }
    keys.add(e.key);

    if (e.key === ' ') togglePause();
    if (e.key === 'b' || e.key === 'B') doBoost();
    if (e.key === 'm' || e.key === 'M') {
      soundToggle.checked = !soundToggle.checked;
      beep(520, 0.04, 'triangle', 0.04);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key));

  // Pointer steering (drag left/right)
  canvas.addEventListener('pointerdown', (e) => {
    pointerDown = true;
    canvas.setPointerCapture(e.pointerId);
    handlePointer(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (pointerDown) handlePointer(e); });
  canvas.addEventListener('pointerup', () => { pointerDown = false; });

  function handlePointer(e) {
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (canvas.width / rect.width);
    player.targetX = clamp(px, road.x + 30, road.x + road.w - 30);
  }

  // Touch button controls
  function bindTouchButtons() {
    const map = {
      left: () => keys.add('ArrowLeft'),
      right: () => keys.add('ArrowRight'),
      gas: () => keys.add('ArrowUp'),
      brake: () => keys.add('ArrowDown'),
      boost: () => doBoost(),
    };
    const release = {
      left: () => keys.delete('ArrowLeft'),
      right: () => keys.delete('ArrowRight'),
      gas: () => keys.delete('ArrowUp'),
      brake: () => keys.delete('ArrowDown'),
    };

    touchControls.querySelectorAll('button').forEach(btn => {
      const a = btn.getAttribute('data-action');
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (a === 'boost') return map.boost();
        map[a]?.();
      });
      btn.addEventListener('pointerup', (e) => {
        e.preventDefault();
        release[a]?.();
      });
      btn.addEventListener('pointercancel', () => release[a]?.());
      btn.addEventListener('pointerleave', () => release[a]?.());
    });
  }
  bindTouchButtons();

  // UI buttons
  startBtn.addEventListener('click', startGame);
  pauseBtn.addEventListener('click', () => togglePause());
  resetBtn.addEventListener('click', () => resetGame(true));

  overlayResume.addEventListener('click', () => {
    if (state.gameOver) startGame();
    else setPaused(false);
  });
  overlayRestart.addEventListener('click', startGame);

  carColorInput.addEventListener('input', () => { player.color = carColorInput.value; });
  difficultySelect.addEventListener('change', () => {
    // Apply new difficulty immediately if not running, otherwise gently adjust.
    const mult = difficultySettings().speedMult;
    state.speed = clamp(state.speed * mult, 150, state.maxSpeed);
    beep(560, 0.04, 'triangle', 0.04);
  });

  touchToggle.addEventListener('change', () => {
    touchControls.style.display = touchToggle.checked ? 'grid' : 'none';
  });
  touchControls.style.display = touchToggle.checked ? 'grid' : 'none';

  // ----- Collision -----
  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }
  function circleRectOverlap(cx, cy, r, rx, ry, rw, rh) {
    const x = clamp(cx, rx, rx + rw);
    const y = clamp(cy, ry, ry + rh);
    const dx = cx - x, dy = cy - y;
    return dx*dx + dy*dy <= r*r;
  }

  // ----- Loop -----
  function loop(t) {
    if (!state.running || state.paused) return;

    const dt = Math.min(0.032, (t - state.tPrev) / 1000);
    state.tPrev = t;

    update(dt);
    draw(dt);

    requestAnimationFrame(loop);
  }

  function update(dt) {
    // Cooldowns
    if (!player.boostReady) {
      player.boostCooldown -= dt;
      if (player.boostCooldown <= 0) {
        player.boostReady = true;
        beep(700, 0.04, 'square', 0.035);
      }
    }

    // Steering input
    let steer = 0;
    if (keys.has('ArrowLeft') || keys.has('a') || keys.has('A')) steer -= 1;
    if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) steer += 1;
    player.steer = steer;

    const wantsGas = keys.has('ArrowUp') || keys.has('w') || keys.has('W');
    const wantsBrake = keys.has('ArrowDown') || keys.has('s') || keys.has('S');

    // Speed changes
    const mult = difficultySettings().speedMult;
    const targetBase = state.baseSpeed * mult;
    if (wantsGas) state.speed += state.accel * dt;
    else state.speed -= state.decel * dt * 0.35;
    if (wantsBrake) state.speed -= state.decel * dt;

    state.speed = clamp(state.speed, targetBase * 0.75, state.maxSpeed * mult);

    // Oil slip makes steering harder briefly
    const slip = state.oilSlip > 0 ? 0.40 : 1.0;
    if (state.oilSlip > 0) state.oilSlip = Math.max(0, state.oilSlip - dt);

    // Player movement
    const laneLimitL = road.x + 26;
    const laneLimitR = road.x + road.w - 26;

    // Steering adds to target position; pointer sets targetX directly
    if (Math.abs(player.steer) > 0) {
      player.targetX += player.steer * player.maxSpeedX * dt * slip;
    }
    player.targetX = clamp(player.targetX, laneLimitL, laneLimitR);

    // Smooth movement to targetX
    player.x = lerp(player.x, player.targetX, clamp(10 * dt, 0, 1));

    // Spawn
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      const [a, b] = difficultySettings().spawnEvery;
      state.spawnTimer = rand(a, b);
      spawnSomething();
    }

    // Move obstacles and pickups
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.y += (o.vy + state.speed * 0.1) * dt;
      if (o.y > H + 80) obstacles.splice(i, 1);
    }

    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.wobble += dt * 5;
      p.y += p.vy * dt;
      p.x += Math.sin(p.wobble) * 18 * dt;
      if (p.y > H + 80) pickups.splice(i, 1);
    }

    // Stripes
    state.stripeOffset = (state.stripeOffset + state.speed * dt) % 60;

    // Scoring increases with speed and survival
    state.score += Math.floor((state.speed / 55) * dt * 60);
    scoreEl.textContent = String(state.score);
    speedEl.textContent = String(Math.round(state.speed));

    // Collisions
    const px = player.x - player.w / 2;
    const py = player.y - player.h / 2;

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      if (o.type === 'cone') {
        const ox = o.x - o.w / 2, oy = o.y - o.h / 2;
        if (rectsOverlap(px, py, player.w, player.h, ox, oy, o.w, o.h)) {
          gameOver('You hit a cone!');
          return;
        }
      } else if (o.type === 'oil') {
        if (circleRectOverlap(o.x, o.y, o.r, px, py, player.w, player.h)) {
          obstacles.splice(i, 1);
          state.oilSlip = 1.2; // seconds
          beep(220, 0.08, 'sine', 0.04);
          state.score = Math.max(0, state.score - 20);
        }
      }
    }

    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      if (circleRectOverlap(p.x, p.y, p.r, px, py, player.w, player.h)) {
        pickups.splice(i, 1);
        state.score += 120;
        beep(880, 0.07, 'triangle', 0.05);
      }
    }
  }

  // ----- Drawing -----
  function draw(dt) {
    // Background sky gradient
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#071026');
    g.addColorStop(1, '#05081a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    drawHills();
    drawRoad();
    drawObjects();
    drawPlayer();
    drawHUD();

    // tiny vignette when slipping
    if (state.oilSlip > 0) {
      const a = clamp(state.oilSlip / 1.2, 0, 1) * 0.35;
      ctx.fillStyle = `rgba(0,0,0,${a})`;
      ctx.fillRect(0,0,W,H);
      ctx.fillStyle = `rgba(255,255,255,${a*0.25})`;
      ctx.fillRect(0,0,W,H);
    }
  }

  function drawHills() {
    ctx.save();
    ctx.globalAlpha = 0.9;

    // distant hills
    ctx.fillStyle = '#0a1a3e';
    ctx.beginPath();
    ctx.moveTo(0, H*0.45);
    for (let x = 0; x <= W; x += 90) {
      const y = H*0.43 + Math.sin(x/120) * 18;
      ctx.quadraticCurveTo(x + 45, y - 24, x + 90, H*0.45);
    }
    ctx.lineTo(W, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // stars
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    for (let i = 0; i < 60; i++) {
      const x = (i*97) % W;
      const y = ((i*53) % Math.floor(H*0.33)) + 10;
      ctx.fillRect(x, y, 2, 2);
    }

    ctx.restore();
  }

  function drawRoad() {
    // Road body
    ctx.fillStyle = '#2a2f3f';
    ctx.fillRect(road.x, road.y, road.w, road.h);

    // Road edges
    ctx.fillStyle = '#c56d2a';
    ctx.fillRect(road.x - 14, 0, 14, H);
    ctx.fillRect(road.x + road.w, 0, 14, H);

    // Lane lines
    const laneW = road.w / road.laneCount;
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 20]);

    for (let i = 1; i < road.laneCount; i++) {
      ctx.beginPath();
      const x = road.x + laneW * i;
      ctx.moveTo(x, -40 - state.stripeOffset);
      ctx.lineTo(x, H + 40);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Center stripes (motion)
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 6;
    for (let y = -80; y < H + 80; y += 70) {
      const yy = y + state.stripeOffset;
      ctx.beginPath();
      ctx.moveTo(W*0.5, yy);
      ctx.lineTo(W*0.5, yy + 30);
      ctx.stroke();
    }
  }

  function drawObjects() {
    // Obstacles
    for (const o of obstacles) {
      if (o.type === 'cone') drawCone(o.x, o.y, o.w, o.h);
      else drawOil(o.x, o.y, o.r);
    }

    // Pickups
    for (const p of pickups) {
      drawStar(p.x, p.y, p.r, 5);
    }
  }

  function drawCone(x, y, w, h) {
    ctx.save();
    ctx.translate(x, y);

    // base shadow
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath();
    ctx.ellipse(0, h*0.35, w*0.55, h*0.18, 0, 0, Math.PI*2);
    ctx.fill();

    // cone
    ctx.fillStyle = '#ff8a00';
    ctx.beginPath();
    ctx.moveTo(-w/2, h/2);
    ctx.lineTo(0, -h/2);
    ctx.lineTo(w/2, h/2);
    ctx.closePath();
    ctx.fill();

    // stripe
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath();
    ctx.moveTo(-w*0.35, h*0.12);
    ctx.lineTo(w*0.35, h*0.12);
    ctx.lineTo(w*0.22, h*0.28);
    ctx.lineTo(-w*0.22, h*0.28);
    ctx.closePath();
    ctx.fill();

    // outline
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  function drawOil(x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    // blob
    ctx.fillStyle = 'rgba(15,15,20,.9)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r*1.2, r*0.9, 0.4, 0, Math.PI*2);
    ctx.fill();

    // highlight
    ctx.fillStyle = 'rgba(120,140,255,.18)';
    ctx.beginPath();
    ctx.ellipse(-r*0.25, -r*0.10, r*0.55, r*0.35, 0.5, 0, Math.PI*2);
    ctx.fill();

    ctx.restore();
  }

  function drawStar(x, y, r, points) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(performance.now()/600);

    ctx.fillStyle = '#ffd400';
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.lineWidth = 2;

    const step = Math.PI / points;
    ctx.beginPath();
    for (let i = 0; i < 2 * points; i++) {
      const rr = (i % 2 === 0) ? r : r * 0.48;
      const a = i * step - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawPlayer() {
    const x = player.x - player.w/2;
    const y = player.y - player.h/2;

    // car shadow
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + player.h*0.35, player.w*0.7, player.h*0.22, 0, 0, Math.PI*2);
    ctx.fill();

    // body
    ctx.fillStyle = player.color;
    roundRect(x, y, player.w, player.h, 14);
    ctx.fill();

    // windshield
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    roundRect(x + 8, y + 12, player.w - 16, player.h * 0.26, 10);
    ctx.fill();

    // hood stripe
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    roundRect(x + player.w*0.42, y + 8, player.w*0.16, player.h - 16, 8);
    ctx.fill();

    // wheels
    ctx.fillStyle = '#10121a';
    roundRect(x - 8, y + 12, 12, 22, 6); ctx.fill();
    roundRect(x - 8, y + player.h - 34, 12, 22, 6); ctx.fill();
    roundRect(x + player.w - 4, y + 12, 12, 22, 6); ctx.fill();
    roundRect(x + player.w - 4, y + player.h - 34, 12, 22, 6); ctx.fill();

    // headlights
    ctx.fillStyle = 'rgba(255,255,200,.65)';
    roundRect(x + 6, y + 6, 10, 10, 4); ctx.fill();
    roundRect(x + player.w - 16, y + 6, 10, 10, 4); ctx.fill();

    // boost indicator
    const barW = 70, barH = 10;
    const bx = 14, by = 14;
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    roundRect(bx, by, barW, barH, 6); ctx.fill();

    const ready = player.boostReady ? 1 : clamp(1 - (player.boostCooldown / 2.2), 0, 1);
    ctx.fillStyle = player.boostReady ? 'rgba(140,255,170,.85)' : 'rgba(255,215,90,.75)';
    roundRect(bx + 2, by + 2, (barW - 4) * ready, barH - 4, 5); ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('BOOST', bx + 78, by + 9);
  }

  function drawHUD() {
    // small instructions on canvas
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('←/→ steer   ↑ speed up   ↓ slow down   Space pause   B boost', 18, H - 16);
  }

  // ----- Overlay helpers -----
  function showOverlay(title, text) {
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    overlay.classList.remove('hidden');
  }
  function hideOverlay() {
    overlay.classList.add('hidden');
  }

  // ----- Initial render -----
  resetGame(true);

  // Pause when tab is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.running && !state.paused) setPaused(true);
  });
})();

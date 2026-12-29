const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const valResistance = document.getElementById('val-resistance');
const valGate = document.getElementById('val-gate');
const valFlow = document.getElementById('val-flow');
const valConveyor = document.getElementById('val-conveyor');
const gateStatus = document.getElementById('gate-status');
const btnRain = document.getElementById('btn-rain');
const tutorialStep = document.getElementById('tutorial-step');
const tutorialText = document.getElementById('tutorial-text');
const btnTutorialReset = document.getElementById('btn-tutorial-reset');

const track = document.getElementById('rheostat-track');
const wiper = document.getElementById('rheostat-wiper');
const coilActive = document.getElementById('coil-active');

const btnOpen = document.getElementById('btn-open');
const btnClose = document.getElementById('btn-close');
const btnShutoff = document.getElementById('btn-shutoff');
const btnM1 = document.getElementById('btn-m1');
const btnM2 = document.getElementById('btn-m2');
const btnM3 = document.getElementById('btn-m3');
const valM1 = document.getElementById('val-m1');
const valM2 = document.getElementById('val-m2');
const valM3 = document.getElementById('val-m3');

const RAIN_MODES = [
  { name: 'Light', rate: 0.015, drops: 45 },
  { name: 'Moderate', rate: 0.032, drops: 110 },
  { name: 'Monsoon Storm', rate: 0.058, drops: 220 },
];

const state = {
  resistance: 50, // 0 Ω (fully open) to 100 Ω (fully closed)
  rainIndex: 1,
  terraces: [0.45, 0.42, 0.38, 0.35], // normalized water level 0..1
  time: 0,
  keys: new Set(),
  dragging: false,
  raindrops: [],
  ripples: [],
  conveyorOffset: 0,
  conveyorBOffset: 0,
  conveyorCOffset: 0,
  crates: [
    { x: 40, caught: false, falling: false, fallY: 0, path: 'main' },
    { x: 160, caught: false, falling: false, fallY: 0, path: 'main' },
    { x: 280, caught: false, falling: false, fallY: 0, path: 'main' },
  ],
  cratesB: [
    { y: 0 },
    { y: 90 },
  ],
  cratesC: [
    { y: 40 },
    { y: 120 },
  ],
  collisions: 0,
  safePasses: 0,
  deliveryGoal: 8,
  puzzleTimer: 60.0,
  challengeComplete: false,
  overflowed: false,
  collisionFlash: 0,
  switchTimer: 4.0,
  switchPhase: 0, // 0: B active, 1: C active, 2: Both active
  mirrors: [0, 0, 0], // Independent 45° mirror panels
  tutorialStage: 1,
};

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = rect.width * window.devicePixelRatio;
  canvas.height = rect.height * window.devicePixelRatio;
  ctx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
  initRain();
}

function initRain() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  state.raindrops = [];
  for (let i = 0; i < 240; i++) {
    state.raindrops.push({
      x: Math.random() * w,
      y: Math.random() * h,
      len: 10 + Math.random() * 14,
      speed: 380 + Math.random() * 220,
    });
  }
}

function setResistance(val) {
  state.resistance = Math.max(0, Math.min(100, val));
  updateHUD();
}

function getGateOpening() {
  return (100 - state.resistance) / 100; // 0..1
}

function getConveyorSpeed() {
  // Higher coil resistance = lower conveyor speed; rising water pressure adds up to +25% surge
  const maxWater = Math.max(...state.terraces);
  const pressureBoost = 1 + maxWater * 0.25;
  return Math.round(getGateOpening() * 175 * pressureBoost);
}

function getMirrorDirection() {
  const a = state.mirrors[1] % 180;
  if (a === 0) return { dir: 1, label: 'Forward (→)' };
  if (a === 90) return { dir: -1, label: 'Reverse (←)' };
  return { dir: 0.5, label: 'Deflected (45°)' };
}

function toggleMirror(index) {
  state.mirrors[index] = (state.mirrors[index] + 45) % 360;
  valM1.textContent = `${state.mirrors[0]}°`;
  valM2.textContent = `${state.mirrors[1]}°`;
  valM3.textContent = `${state.mirrors[2]}°`;
}

function updateTutorial() {
  if (state.tutorialStage === 1 && state.resistance >= 65) {
    state.tutorialStage = 2;
    tutorialStep.textContent = 'Lesson 2 of 4';
    tutorialText.innerHTML =
      'Nice! Notice how <strong>conveyor speed</strong> dropped. Keep it slow (70–90 Ω) so the moving rice crates land in the <strong>Target Zone</strong>.';
  } else if (state.tutorialStage === 2 && state.crates.some((c) => c.caught)) {
    state.tutorialStage = 3;
    tutorialStep.textContent = 'Lesson 3 of 4';
    tutorialText.innerHTML =
      'Great catch! Now <strong>decrease coil resistance</strong> (≤ 30 Ω, drag left or press <kbd>W</kbd> / <kbd>↑</kbd>) to <strong>increase conveyor speed</strong> for efficient transport.';
  } else if (state.tutorialStage === 3 && state.resistance <= 30 && getConveyorSpeed() >= 95) {
    state.tutorialStage = 4;
    tutorialStep.textContent = `Challenge — Deliver ${state.deliveryGoal} Paddy Containers`;
    tutorialText.innerHTML =
      `Two crossing conveyors carry <strong>paddy containers</strong>! Adjust <strong>coil resistance</strong> to prevent collisions and deliver <strong>${state.deliveryGoal}</strong> containers safely.`;
  } else if (!state.challengeComplete && state.puzzleTimer <= 0) {
    state.challengeComplete = true;
    tutorialStep.textContent = "Time's Up!";
    tutorialText.innerHTML =
      `Delivered <strong>${state.safePasses}/${state.deliveryGoal}</strong> before time ran out. Click <strong>Replay</strong> to try again!`;
  } else if (!state.challengeComplete && state.safePasses >= state.deliveryGoal) {
    state.challengeComplete = true;
    const perfect = state.collisions === 0 && !state.overflowed;
    tutorialStep.textContent = perfect
      ? 'Advanced Monsoon Challenge Complete!'
      : 'Challenge Complete (With Warnings)';
    tutorialText.innerHTML = perfect
      ? `You prevented water overflow and safely transported all <strong>${state.deliveryGoal}</strong> objects with <strong>0 hits</strong>!`
      : `Transported <strong>${state.deliveryGoal}</strong> objects (Hits: <strong>${state.collisions}</strong>, Overflow: <strong>${state.overflowed ? 'Yes' : 'No'}</strong>). Click <strong>Replay</strong> for a clean run!`;
  }
}

function updateHUD() {
  const gate = getGateOpening();
  const flow = gate * 25.0; // max 25 L/s
  const speed = getConveyorSpeed();

  valResistance.textContent = `${Math.round(state.resistance)} Ω`;
  valGate.textContent = `${Math.round(gate * 100)}%`;
  valFlow.textContent = `${flow.toFixed(1)} L/s`;
  valConveyor.textContent = `${speed} px/s`;

  const pct = state.resistance;
  wiper.style.left = `calc(${pct}% * 0.92 + 4%)`;
  coilActive.style.width = `calc(${pct}% * 0.92)`;

  if (gate <= 0.02) {
    gateStatus.textContent = 'CLOSED';
    gateStatus.classList.add('closed');
  } else {
    gateStatus.textContent = 'FLOWING';
    gateStatus.classList.remove('closed');
  }

  btnRain.textContent = RAIN_MODES[state.rainIndex].name;
}

// Mouse drag on rheostat
function updateFromPointer(clientX) {
  const rect = track.getBoundingClientRect();
  const rel = (clientX - rect.left - 10) / (rect.width - 20);
  setResistance(rel * 100);
}

track.addEventListener('pointerdown', (e) => {
  state.dragging = true;
  track.setPointerCapture(e.pointerId);
  track.focus();
  updateFromPointer(e.clientX);
});

track.addEventListener('pointermove', (e) => {
  if (state.dragging) updateFromPointer(e.clientX);
});

track.addEventListener('pointerup', () => {
  state.dragging = false;
});

track.addEventListener('wheel', (e) => {
  e.preventDefault();
  setResistance(state.resistance + (e.deltaY > 0 ? 4 : -4));
}, { passive: false });

// Buttons
btnOpen.addEventListener('click', () => setResistance(state.resistance - 10));
btnClose.addEventListener('click', () => setResistance(state.resistance + 10));
btnShutoff.addEventListener('click', () => setResistance(100));
btnM1.addEventListener('click', () => toggleMirror(0));
btnM2.addEventListener('click', () => toggleMirror(1));
btnM3.addEventListener('click', () => toggleMirror(2));
btnRain.addEventListener('click', () => {
  state.rainIndex = (state.rainIndex + 1) % RAIN_MODES.length;
  updateHUD();
});

btnTutorialReset.addEventListener('click', () => {
  state.tutorialStage = 1;
  state.safePasses = 0;
  state.collisions = 0;
  state.puzzleTimer = 60.0;
  state.challengeComplete = false;
  state.overflowed = false;
  state.mirrors = [0, 0, 0];
  valM1.textContent = '0°';
  valM2.textContent = '0°';
  valM3.textContent = '0°';
  state.crates.forEach((c, idx) => {
    c.x = 60 + idx * 150;
    c.caught = false;
  });
  setResistance(35);
  tutorialStep.textContent = 'Lesson 1 of 4';
  tutorialText.innerHTML =
    'Increase <strong>coil resistance</strong> (drag wiper right or press <kbd>S</kbd> / <kbd>↓</kbd>) to slow down the conveyor.';
});

// Keyboard controls
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
    e.preventDefault();
  }
  state.keys.add(k);

  if (k === ' ') {
    setResistance(state.resistance >= 98 ? 50 : 100);
  } else if (k === 'm') {
    state.rainIndex = (state.rainIndex + 1) % RAIN_MODES.length;
    updateHUD();
  } else if (k === 't') {
    toggleMirror(0);
  } else if (k === 'y') {
    toggleMirror(1);
  } else if (k === 'u') {
    toggleMirror(2);
  } else if (k === 'r') {
    state.terraces = [0.45, 0.42, 0.38, 0.35];
    setResistance(50);
  }
});

window.addEventListener('keyup', (e) => {
  state.keys.delete(e.key.toLowerCase());
});

function updateSimulation(dt) {
  state.time += dt;
  if (!state.challengeComplete && state.puzzleTimer > 0) {
    state.puzzleTimer = Math.max(0, state.puzzleTimer - dt);
  }

  // Continuous keyboard adjustment
  const step = 48 * dt;
  if (state.keys.has('w') || state.keys.has('arrowup') || state.keys.has('d') || state.keys.has('arrowright')) {
    setResistance(state.resistance - step);
  }
  if (state.keys.has('s') || state.keys.has('arrowdown') || state.keys.has('a') || state.keys.has('arrowleft')) {
    setResistance(state.resistance + step);
  }

  // Water simulation across 4 hillside terraces
  const gate = getGateOpening();
  const rain = RAIN_MODES[state.rainIndex].rate;
  let incoming = gate * 0.22;

  for (let i = 0; i < state.terraces.length; i++) {
    let level = state.terraces[i];
    level += (incoming + rain - 0.04) * dt; // inflow + rain - soil absorption/evap

    let overflow = 0;
    if (level > 0.75) {
      overflow = (level - 0.75) * 1.4;
      level -= overflow * dt * 2.5;
    }
    state.terraces[i] = Math.max(0.05, Math.min(1.0, level));
    incoming = overflow * 0.35 + gate * 0.06;
  }

  // Raindrop positions
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const activeDrops = RAIN_MODES[state.rainIndex].drops;
  for (let i = 0; i < activeDrops; i++) {
    const d = state.raindrops[i];
    d.x -= d.speed * 0.18 * dt;
    d.y += d.speed * dt;
    if (d.y > h) {
      d.y = -20;
      d.x = Math.random() * (w + 150);
    }
  }

  // Timed switch (cycles every 6s; ticks 1.5x faster during rising water surge > 75%)
  const maxWater = Math.max(...state.terraces);
  if (maxWater >= 0.98) state.overflowed = true;
  const switchRate = maxWater > 0.75 ? 1.5 : 1.0;
  state.switchTimer -= dt * switchRate;
  if (state.switchTimer <= 0) {
    state.switchTimer = 4.0;
    state.switchPhase = (state.switchPhase + 1) % 3;
  }
  const bActive = state.switchPhase === 0 || state.switchPhase === 2;
  const cActive = state.switchPhase === 1 || state.switchPhase === 2;

  // Conveyor A (horizontal, rheostat-controlled), Conveyor B (85 px/s), Conveyor C (120 px/s)
  const convSpeed = getConveyorSpeed();
  const convBSpeed = bActive ? 85 : 0;
  const convCSpeed = cActive ? 120 : 0;
  state.conveyorOffset = (state.conveyorOffset + convSpeed * dt) % 24;
  state.conveyorBOffset = (state.conveyorBOffset + convBSpeed * dt) % 24;
  state.conveyorCOffset = (state.conveyorCOffset + convCSpeed * dt) % 24;
  if (state.collisionFlash > 0) state.collisionFlash = Math.max(0, state.collisionFlash - dt * 2.5);

  const beltWidth = Math.min(440, w * 0.45);
  const narrowStart = 115;
  const narrowEnd = 195;
  const targetStart = beltWidth - 85;
  const targetEnd = beltWidth - 20;
  const junction1X = beltWidth - 135;
  const junction2X = beltWidth - 35;

  for (const crate of state.crates) {
    if (crate.falling) {
      crate.fallY += 180 * dt;
      if (crate.fallY > 70) {
        crate.x = 20;
        crate.caught = false;
        crate.falling = false;
        crate.fallY = 0;
      }
      continue;
    }

    const prevX = crate.x;
    const { dir } = getMirrorDirection();
    crate.x += convSpeed * dir * dt;

    // Branch routing at x = 220 based on Mirror 1 angle (45°/135° -> upper path, 0°/180° -> main path)
    if (prevX < 220 && crate.x >= 220) {
      crate.path = state.mirrors[0] % 90 === 45 ? 'upper' : 'main';
    }

    // Narrow path check: going too fast (> 95 px/s) causes container to fall off
    if (crate.x >= narrowStart && crate.x <= narrowEnd && convSpeed > 95) {
      crate.falling = true;
      state.collisions += 1;
      state.collisionFlash = 1;
      continue;
    }

    if (crate.x >= targetStart && crate.x <= targetEnd && convSpeed <= 45) {
      crate.caught = true;
    }
    if (prevX < junction2X && crate.x >= junction2X) {
      state.safePasses += 1;
      // Delivering a water-control object drains 15% excess water from terraces
      state.terraces = state.terraces.map((lvl) => Math.max(0.15, lvl - 0.15));
    }
    if (crate.x > beltWidth + 20) {
      crate.x = 20;
      crate.caught = false;
    } else if (crate.x < 15) {
      crate.x = beltWidth + 10;
      crate.caught = false;
    }
  }

  for (const crateB of state.cratesB) {
    crateB.y += convBSpeed * dt;
    if (crateB.y > 160) crateB.y = -20;
  }

  for (const crateC of state.cratesC) {
    crateC.y += convCSpeed * dt;
    if (crateC.y > 160) crateC.y = -20;
  }

  // Check collisions at Junction 1 (Conveyor B) and Junction 2 (Conveyor C)
  for (const crate of state.crates) {
    for (const crateB of state.cratesB) {
      if (Math.abs(crate.x - junction1X) < 18 && Math.abs(crateB.y - 80) < 18) {
        state.collisions += 1;
        state.collisionFlash = 1;
        crate.x = 20;
        crate.caught = false;
        crateB.y = -20;
      }
    }
    for (const crateC of state.cratesC) {
      if (Math.abs(crate.x - junction2X) < 18 && Math.abs(crateC.y - 80) < 18) {
        state.collisions += 1;
        state.collisionFlash = 1;
        crate.x = 20;
        crate.caught = false;
        crateC.y = -20;
      }
    }
  }

  updateTutorial();
}

function drawScene() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.clearRect(0, 0, w, h);

  // Monsoon sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#16282e');
  sky.addColorStop(0.55, '#223d42');
  sky.addColorStop(1, '#101d20');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Distant misty hills
  ctx.fillStyle = '#1b3136';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.45);
  ctx.quadraticCurveTo(w * 0.25, h * 0.22, w * 0.55, h * 0.38);
  ctx.quadraticCurveTo(w * 0.8, h * 0.5, w, h * 0.3);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Upper reservoir & hillside slope
  const slopeTopY = h * 0.24;
  const terraceCount = state.terraces.length;
  const gate = getGateOpening();

  // Draw upper reservoir water behind sluice
  ctx.fillStyle = '#2a6f7d';
  ctx.fillRect(0, slopeTopY, w * 0.18, h * 0.14);

  // Sluice Gate structure (stone pillars + wooden/iron gate)
  const sluiceX = w * 0.17;
  const sluiceY = slopeTopY - 18;
  const gateMaxLift = 48;
  const gateLift = gate * gateMaxLift;

  // Stone housing
  ctx.fillStyle = '#4a5559';
  ctx.fillRect(sluiceX - 10, sluiceY - 20, 26, 95);
  ctx.fillStyle = '#364044';
  ctx.fillRect(sluiceX - 6, sluiceY - 24, 18, 10);

  // Movable sluice gate
  ctx.fillStyle = '#8d5b3c';
  ctx.fillRect(sluiceX - 4, sluiceY + 12 - gateLift, 14, 52);

  // Water jet from sluice
  if (gate > 0.02) {
    ctx.fillStyle = 'rgba(92, 184, 204, 0.75)';
    const jetH = 6 + gate * 22;
    ctx.beginPath();
    ctx.moveTo(sluiceX + 10, sluiceY + 62 - jetH);
    ctx.lineTo(sluiceX + 55, sluiceY + 70);
    ctx.lineTo(sluiceX + 55, sluiceY + 75);
    ctx.lineTo(sluiceX + 10, sluiceY + 65);
    ctx.closePath();
    ctx.fill();
  }

  // Draw 4 stepped paddy terraces
  for (let i = 0; i < terraceCount; i++) {
    const tx = w * (0.19 + i * 0.19);
    const ty = slopeTopY + 55 + i * (h * 0.14);
    const tw = w * 0.22;
    const th = h * 0.14;
    const waterLevel = state.terraces[i];

    // Earth & stone retaining wall
    ctx.fillStyle = '#2d3a33';
    ctx.fillRect(tx, ty, tw, h - ty);

    ctx.fillStyle = '#525e57';
    ctx.fillRect(tx + tw - 12, ty, 12, th + 14);

    // Water in paddy
    const waterH = 8 + waterLevel * 28;
    ctx.fillStyle = waterLevel > 0.8 ? 'rgba(72, 169, 197, 0.85)' : 'rgba(64, 145, 166, 0.75)';
    ctx.fillRect(tx, ty - waterH + 14, tw - 12, waterH);

    // Swaying rice stalks
    ctx.strokeStyle = waterLevel < 0.15 ? '#a39e54' : '#52b788';
    ctx.lineWidth = 2;
    for (let sx = tx + 14; sx < tx + tw - 22; sx += 14) {
      const sway = Math.sin(state.time * 2.5 + sx * 0.05) * 4;
      ctx.beginPath();
      ctx.moveTo(sx, ty + 10);
      ctx.quadraticCurveTo(sx + sway * 0.5, ty - 12, sx + sway, ty - 26);
      ctx.stroke();
    }

    // Spillway waterfall & flowing sluice channel to next terrace
    if (waterLevel > 0.35 || gate > 0.1) {
      ctx.fillStyle = `rgba(116, 204, 224, ${0.35 + waterLevel * 0.45})`;
      ctx.fillRect(tx + tw - 10, ty - 4, 8, h * 0.14 + 10);
      // Animated flowing water streaks in the channel
      const streakY = ((state.time * (60 + gate * 90)) % (h * 0.14));
      ctx.fillStyle = 'rgba(210, 245, 255, 0.65)';
      ctx.fillRect(tx + tw - 8, ty + streakY, 4, 10);
    }
  }

  // Overflow warning banner if any terrace channel > 90%
  const maxWater = Math.max(...state.terraces);
  if (maxWater >= 0.9) {
    ctx.fillStyle = 'rgba(231, 111, 81, 0.9)';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('⚠ CHANNEL OVERFLOWING! Deliver objects or close sluice!', 24, h * 0.18);
  }

  // Draw 3 Independent Mirror Panels (each rotates 45° via its own switch)
  const mirrorPositions = [
    { x: w * 0.42, y: h * 0.16, angle: state.mirrors[0] },
    { x: w * 0.58, y: h * 0.16, angle: state.mirrors[1] },
    { x: w * 0.74, y: h * 0.16, angle: state.mirrors[2] },
  ];
  for (const mp of mirrorPositions) {
    const rad = (mp.angle * Math.PI) / 180;
    ctx.save();
    ctx.translate(mp.x, mp.y);
    // Support post
    ctx.strokeStyle = '#6c757d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 22);
    ctx.stroke();

    // Rotating mirror panel
    ctx.rotate(rad);
    ctx.fillStyle = '#a8dadc';
    ctx.fillRect(-20, -4, 40, 8);
    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 2;
    ctx.strokeRect(-20, -4, 40, 8);
    ctx.restore();
  }

  // Monsoon rain
  const activeDrops = RAIN_MODES[state.rainIndex].drops;
  ctx.strokeStyle = 'rgba(180, 225, 235, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < activeDrops; i++) {
    const d = state.raindrops[i];
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - d.len * 0.18, d.y + d.len);
  }
  ctx.stroke();

  // Bamboo Conveyor A (Horizontal, Rheostat) + Conveyor B (62 px/s) + Conveyor C (92 px/s)
  const beltX = 24;
  const beltY = h - 54;
  const beltW = Math.min(440, w * 0.45);
  const beltH = 16;
  const junction1X = beltX + beltW - 135;
  const junction2X = beltX + beltW - 35;

  // Conveyor B & C (vertical cross-feeds at different speeds)
  const beltBY = beltY - 100;
  const beltBH = 160;
  for (const [jx, offset] of [[junction1X, state.conveyorBOffset], [junction2X, state.conveyorCOffset]]) {
    ctx.fillStyle = '#34271c';
    ctx.fillRect(jx - 8, beltBY, 16, beltBH);
    ctx.fillStyle = '#7a5c3e';
    for (let sy = beltBY + offset; sy < beltBY + beltBH - 6; sy += 24) {
      ctx.fillRect(jx - 5, sy, 10, 10);
    }
  }

  // Target & Junction zone
  ctx.fillStyle = state.collisionFlash > 0
    ? `rgba(231, 111, 81, ${0.35 + state.collisionFlash * 0.45})`
    : 'rgba(82, 183, 136, 0.25)';
  ctx.strokeStyle = state.collisionFlash > 0 ? '#e76f51' : '#52b788';
  ctx.lineWidth = 1.5;
  ctx.fillRect(beltX + beltW - 85, beltY - 26, 65, 26);
  ctx.strokeRect(beltX + beltW - 85, beltY - 26, 65, 26);
  ctx.fillStyle = state.collisionFlash > 0 ? '#f4a261' : '#95d5b2';
  ctx.font = '10px system-ui, sans-serif';
  const phaseLabel = state.switchPhase === 0 ? 'B ACTIVE' : state.switchPhase === 1 ? 'C ACTIVE' : 'BOTH ACTIVE';
  const surgeTag = Math.max(...state.terraces) > 0.75 ? ' ⚡SURGE' : '';
  ctx.fillText(
    `JUNCTION | Safe: ${state.safePasses}/${state.deliveryGoal}  Hits: ${state.collisions}  Time: ${state.puzzleTimer.toFixed(1)}s  [${phaseLabel} ${state.switchTimer.toFixed(1)}s${surgeTag}]`,
    beltX,
    beltY - 31
  );

  // Conveyor A base (with narrow path section from x=115..195)
  ctx.fillStyle = '#3b2d20';
  ctx.fillRect(beltX, beltY, 115, beltH);
  ctx.fillRect(beltX + 195, beltY, beltW - 195, beltH);
  // Narrow path bridge
  ctx.fillStyle = '#5c4028';
  ctx.fillRect(beltX + 115, beltY + 4, 80, beltH - 8);
  ctx.fillStyle = '#e76f51';
  ctx.font = '9px system-ui, sans-serif';
  ctx.fillText('NARROW (<95 px/s)', beltX + 116, beltY + beltH + 11);

  // Upper branch path (from x=220 to beltW)
  ctx.fillStyle = '#2d4a3e';
  ctx.fillRect(beltX + 220, beltY - 34, beltW - 220, 10);
  ctx.fillStyle = '#95d5b2';
  ctx.font = '9px system-ui, sans-serif';
  ctx.fillText('UPPER PATH (45°)', beltX + 224, beltY - 38);

  // Moving slats on Conveyor A
  ctx.fillStyle = '#8c6b48';
  for (let sx = beltX + state.conveyorOffset; sx < beltX + beltW - 6; sx += 24) {
    ctx.fillRect(sx, beltY + 3, 10, beltH - 6);
  }

  // Moving paddy containers on Conveyor A
  for (const crate of state.crates) {
    const cx = beltX + crate.x;
    const branchOffset = crate.path === 'upper' && crate.x >= 220 ? -34 : 0;
    const cy = beltY - 20 + branchOffset + (crate.falling ? crate.fallY : 0);
    ctx.fillStyle = crate.falling ? '#e76f51' : crate.caught ? '#52b788' : '#d4a373';
    ctx.fillRect(cx - 11, cy, 22, 20);
    ctx.strokeStyle = '#2b1d0e';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 11, cy, 22, 20);
    // Paddy grain emblem on container
    ctx.fillStyle = '#e9c46a';
    ctx.fillRect(cx - 6, cy + 4, 12, 4);
  }

  // Moving paddy containers on Conveyor B & C
  for (const crateB of state.cratesB) {
    const cy = beltBY + crateB.y;
    ctx.fillStyle = '#e9c46a';
    ctx.fillRect(junction1X - 9, cy - 9, 18, 18);
    ctx.strokeStyle = '#2b1d0e';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(junction1X - 9, cy - 9, 18, 18);
    ctx.fillStyle = '#52b788';
    ctx.fillRect(junction1X - 5, cy - 5, 10, 4);
  }
  for (const crateC of state.cratesC) {
    const cy = beltBY + crateC.y;
    ctx.fillStyle = '#f4a261';
    ctx.fillRect(junction2X - 9, cy - 9, 18, 18);
    ctx.strokeStyle = '#2b1d0e';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(junction2X - 9, cy - 9, 18, 18);
    ctx.fillStyle = '#52b788';
    ctx.fillRect(junction2X - 5, cy - 5, 10, 4);
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  updateSimulation(dt);
  drawScene();
  requestAnimationFrame(loop);
}

window.addEventListener('resize', resize);
resize();
updateHUD();
requestAnimationFrame(loop);

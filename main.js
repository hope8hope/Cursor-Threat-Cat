(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const STATES = {
    IDLE: "IDLE",
    SUSPICIOUS: "SUSPICIOUS",
    AFRAID: "AFRAID",
    PANIC: "PANIC",
    HIDDEN: "HIDDEN"
  };

  const config = {
    threatRadius: 240,
    contactRadius: 72,
    fearCap: 100,
    suspiciousFear: 24,
    afraidFear: 56,
    panicFear: 82
  };

  const world = {
    width: 1280,
    height: 720,
    covers: []
  };

  const mouse = {
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    active: false
  };

  const npc = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 14,
    state: STATES.IDLE,
    stateTime: 0,
    fear: 18,
    memory: 0.18,
    comfort: 0.45,
    calmTimer: 0,
    wanderTimer: 0,
    target: { x: 0, y: 0 },
    hideSpot: null,
    panicDir: { x: 1, y: 0 },
    panicTimer: 0
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function length(x, y) {
    return Math.hypot(x, y);
  }

  function norm(x, y) {
    const d = Math.hypot(x, y);
    if (d < 1e-6) {
      return { x: 0, y: 0 };
    }
    return { x: x / d, y: y / d };
  }

  function pointInRect(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }

  function setState(next) {
    if (npc.state === next) {
      return;
    }

    npc.state = next;
    npc.stateTime = 0;

    if (next !== STATES.HIDDEN) {
      npc.hideSpot = null;
    }

    if (next === STATES.PANIC) {
      npc.panicTimer = 0;
    }
  }

  function layoutCovers() {
    const w = world.width;
    const h = world.height;
    const s = Math.min(w, h);

    world.covers = [
      { kind: "sofa", x: w * 0.15, y: h * 0.2, w: s * 0.23, h: s * 0.14 },
      { kind: "cabinet", x: w * 0.58, y: h * 0.23, w: s * 0.16, h: s * 0.21 },
      { kind: "table", x: w * 0.33, y: h * 0.62, w: s * 0.24, h: s * 0.13 },
      { kind: "armchair", x: w * 0.72, y: h * 0.67, w: s * 0.17, h: s * 0.14 }
    ];
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(window.innerWidth, 720);
    const h = Math.max(window.innerHeight, 420);

    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);

    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    world.width = w;
    world.height = h;
    layoutCovers();

    if (npc.x === 0 && npc.y === 0) {
      npc.x = w * 0.5;
      npc.y = h * 0.55;
      mouse.x = w * 0.5;
      mouse.y = h * 0.5;
      mouse.px = mouse.x;
      mouse.py = mouse.y;
      chooseWanderTarget(false);
    } else {
      npc.x = clamp(npc.x, npc.r + 4, world.width - npc.r - 4);
      npc.y = clamp(npc.y, npc.r + 4, world.height - npc.r - 4);
    }
  }

  function randomFreePoint() {
    const margin = 32;
    for (let i = 0; i < 40; i += 1) {
      const x = rand(margin, world.width - margin);
      const y = rand(margin, world.height - margin);
      let blocked = false;

      for (const c of world.covers) {
        if (
          x > c.x - 18 &&
          x < c.x + c.w + 18 &&
          y > c.y - 18 &&
          y < c.y + c.h + 18
        ) {
          blocked = true;
          break;
        }
      }

      if (!blocked) {
        return { x, y };
      }
    }

    return { x: world.width * 0.5, y: world.height * 0.5 };
  }

  function chooseWanderTarget(nearMouse) {
    let p;

    if (nearMouse && mouse.active) {
      let found = null;
      for (let i = 0; i < 32; i += 1) {
        const a = rand(0, Math.PI * 2);
        const d = rand(120, 200);
        const x = clamp(mouse.x + Math.cos(a) * d, npc.r + 10, world.width - npc.r - 10);
        const y = clamp(mouse.y + Math.sin(a) * d, npc.r + 10, world.height - npc.r - 10);

        let blocked = false;
        for (const c of world.covers) {
          if (pointInRect(x, y, c)) {
            blocked = true;
            break;
          }
        }

        if (!blocked) {
          found = { x, y };
          break;
        }
      }

      p = found || randomFreePoint();
    } else {
      p = randomFreePoint();
    }

    npc.target.x = p.x;
    npc.target.y = p.y;
    npc.wanderTimer = rand(1.2, 2.8);
  }

  function segmentIntersect(a, b, c, d) {
    const den = (d.y - c.y) * (b.x - a.x) - (d.x - c.x) * (b.y - a.y);
    if (Math.abs(den) < 1e-9) {
      return false;
    }

    const ua = ((d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x)) / den;
    const ub = ((b.x - a.x) * (a.y - c.y) - (b.y - a.y) * (a.x - c.x)) / den;
    return ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1;
  }

  function segmentIntersectsRect(x1, y1, x2, y2, r) {
    if (pointInRect(x1, y1, r) || pointInRect(x2, y2, r)) {
      return true;
    }

    const p1 = { x: r.x, y: r.y };
    const p2 = { x: r.x + r.w, y: r.y };
    const p3 = { x: r.x + r.w, y: r.y + r.h };
    const p4 = { x: r.x, y: r.y + r.h };

    return (
      segmentIntersect({ x: x1, y: y1 }, { x: x2, y: y2 }, p1, p2) ||
      segmentIntersect({ x: x1, y: y1 }, { x: x2, y: y2 }, p2, p3) ||
      segmentIntersect({ x: x1, y: y1 }, { x: x2, y: y2 }, p3, p4) ||
      segmentIntersect({ x: x1, y: y1 }, { x: x2, y: y2 }, p4, p1)
    );
  }

  function isOccludedByCover(tx, ty) {
    if (!mouse.active) {
      return false;
    }

    for (const c of world.covers) {
      if (segmentIntersectsRect(mouse.x, mouse.y, tx, ty, c)) {
        return true;
      }
    }
    return false;
  }

  function findHideSpot() {
    if (!mouse.active) {
      return null;
    }

    let best = null;

    for (const c of world.covers) {
      const cx = c.x + c.w * 0.5;
      const cy = c.y + c.h * 0.5;

      let dx = cx - mouse.x;
      let dy = cy - mouse.y;
      if (Math.abs(dx) + Math.abs(dy) < 1e-5) {
        dx = rand(-1, 1);
        dy = rand(-1, 1);
      }

      const away = norm(dx, dy);
      const insideOffset = Math.min(c.w, c.h) * 0.22;
      const sx = clamp(cx + away.x * insideOffset, c.x + npc.r * 0.25, c.x + c.w - npc.r * 0.25);
      const sy = clamp(cy + away.y * insideOffset, c.y + npc.r * 0.25, c.y + c.h - npc.r * 0.25);

      const d = length(sx - npc.x, sy - npc.y);
      const protect = segmentIntersectsRect(mouse.x, mouse.y, sx, sy, c) ? 0 : 140;
      const score = d + protect;

      if (!best || score < best.score) {
        best = { x: sx, y: sy, score, cover: c };
      }
    }

    return best;
  }

  function resolveCircleRectCollision(rect) {
    const cx = clamp(npc.x, rect.x, rect.x + rect.w);
    const cy = clamp(npc.y, rect.y, rect.y + rect.h);

    let dx = npc.x - cx;
    let dy = npc.y - cy;
    let d2 = dx * dx + dy * dy;

    if (d2 >= npc.r * npc.r) {
      return;
    }

    let dist = Math.sqrt(d2);

    if (dist < 1e-6) {
      const left = Math.abs(npc.x - rect.x);
      const right = Math.abs(rect.x + rect.w - npc.x);
      const top = Math.abs(npc.y - rect.y);
      const bottom = Math.abs(rect.y + rect.h - npc.y);
      const m = Math.min(left, right, top, bottom);

      if (m === left) {
        dx = -1;
        dy = 0;
      } else if (m === right) {
        dx = 1;
        dy = 0;
      } else if (m === top) {
        dx = 0;
        dy = -1;
      } else {
        dx = 0;
        dy = 1;
      }
      dist = 1;
    }

    const nx = dx / dist;
    const ny = dy / dist;
    const push = npc.r - dist + 0.01;

    npc.x += nx * push;
    npc.y += ny * push;

    const vn = npc.vx * nx + npc.vy * ny;
    if (vn < 0) {
      npc.vx -= vn * nx * 1.15;
      npc.vy -= vn * ny * 1.15;
    }
  }

  function resolveCollisions() {
    npc.x = clamp(npc.x, npc.r + 3, world.width - npc.r - 3);
    npc.y = clamp(npc.y, npc.r + 3, world.height - npc.r - 3);

    for (const c of world.covers) {
      if (npc.state === STATES.HIDDEN && npc.hideSpot && c === npc.hideSpot.cover) {
        continue;
      }
      resolveCircleRectCollision(c);
    }
  }

  function applyDesiredVelocity(dx, dy, speed, agility, dt) {
    const desiredX = dx * speed;
    const desiredY = dy * speed;
    const t = clamp(agility * dt, 0, 1);

    npc.vx = lerp(npc.vx, desiredX, t);
    npc.vy = lerp(npc.vy, desiredY, t);
  }

  function updateMouseVelocity(dt) {
    if (!mouse.active) {
      mouse.vx = 0;
      mouse.vy = 0;
      mouse.speed = 0;
      return;
    }

    const inv = 1 / Math.max(dt, 1e-6);
    mouse.vx = (mouse.x - mouse.px) * inv;
    mouse.vy = (mouse.y - mouse.py) * inv;
    mouse.speed = Math.hypot(mouse.vx, mouse.vy);
    mouse.px = mouse.x;
    mouse.py = mouse.y;
  }

  function cornerPressure(dist) {
    const margin = 90;
    const nearX = npc.x < margin || npc.x > world.width - margin;
    const nearY = npc.y < margin || npc.y > world.height - margin;
    if (!(nearX && nearY)) {
      return 0;
    }
    return clamp((260 - dist) / 260, 0, 1);
  }

  function updateFear(dt) {
    if (!mouse.active) {
      npc.fear = clamp(npc.fear - 14 * dt, 0, config.fearCap);
      npc.memory = clamp(npc.memory - 0.035 * dt, 0, 1);
      npc.comfort = clamp(npc.comfort + 0.08 * dt, 0, 1);
      npc.calmTimer = clamp(npc.calmTimer + dt, 0, 10);
      return {
        dist: 9999,
        sudden: 0,
        near: 0
      };
    }

    const dx = npc.x - mouse.x;
    const dy = npc.y - mouse.y;
    const dist = length(dx, dy);
    const toNpc = norm(dx, dy);

    const closingSpeed = Math.max(0, mouse.vx * toNpc.x + mouse.vy * toNpc.y);
    const sudden = clamp((closingSpeed - 260) / 900, 0, 1);
    let near = clamp((config.threatRadius - dist) / config.threatRadius, 0, 1);

    if (isOccludedByCover(npc.x, npc.y)) {
      near *= 0.45;
    }

    if (npc.state === STATES.HIDDEN) {
      near *= 0.22;
    }

    const contact = clamp((config.contactRadius - dist) / config.contactRadius, 0, 1);

    npc.fear += near * 30 * dt;
    npc.fear += contact * 38 * dt;
    npc.fear += sudden * 82 * dt;

    npc.memory += sudden * 0.85 * dt + near * 0.12 * dt;
    npc.comfort -= (near * 0.36 + sudden * 0.95) * dt;

    const calm = dist > config.threatRadius + 45 && mouse.speed < 80;
    if (calm) {
      npc.calmTimer += dt;
      npc.comfort += 0.15 * dt;
      if (npc.calmTimer > 2.25) {
        npc.fear -= 12 * dt;
      }
    } else {
      npc.calmTimer = Math.max(0, npc.calmTimer - dt * 2.2);
    }

    const decay = lerp(17, 6, npc.memory);
    npc.fear -= decay * dt;

    npc.memory -= (calm ? 0.065 : 0.02) * dt;
    npc.comfort += 0.02 * dt;

    npc.fear = clamp(npc.fear, 0, config.fearCap);
    npc.memory = clamp(npc.memory, 0, 1);
    npc.comfort = clamp(npc.comfort, 0, 1);

    return { dist, sudden, near };
  }

  function updateState(metrics) {
    npc.stateTime += metrics.dt;

    const panicThreshold = config.panicFear - npc.memory * 12;
    const afraidThreshold = config.afraidFear - npc.memory * 8;
    const suspiciousThreshold = config.suspiciousFear - npc.memory * 4;

    if (npc.state === STATES.HIDDEN) {
      if (!npc.hideSpot) {
        setState(STATES.AFRAID);
        return;
      }

      if (npc.fear < suspiciousThreshold * 0.8 && npc.stateTime > 2.8) {
        setState(STATES.IDLE);
        chooseWanderTarget(true);
        return;
      }

      if (metrics.dist < 120 && !isOccludedByCover(npc.x, npc.y)) {
        setState(STATES.PANIC);
      }
      return;
    }

    const corner = cornerPressure(metrics.dist);

    if (npc.fear >= panicThreshold || (npc.fear > afraidThreshold && corner > 0.55)) {
      setState(STATES.PANIC);
      return;
    }

    if (npc.fear >= afraidThreshold) {
      const hs = findHideSpot();
      if (hs && hs.score < 340 && metrics.dist < 250 && npc.stateTime > 0.35) {
        npc.hideSpot = hs;
        setState(STATES.HIDDEN);
      } else {
        setState(STATES.AFRAID);
      }
      return;
    }

    if (npc.fear >= suspiciousThreshold) {
      setState(STATES.SUSPICIOUS);
      return;
    }

    setState(STATES.IDLE);
  }

  function updateMovement(dt, timeSec) {
    const away = norm(npc.x - mouse.x, npc.y - mouse.y);

    if (npc.state === STATES.IDLE) {
      npc.wanderTimer -= dt;
      const toTarget = { x: npc.target.x - npc.x, y: npc.target.y - npc.y };
      const targetDist = length(toTarget.x, toTarget.y);

      const nearMouseFriendly = npc.comfort > 0.62 && npc.fear < 18 && mouse.active;
      if (npc.wanderTimer <= 0 || targetDist < 16) {
        chooseWanderTarget(nearMouseFriendly);
      }

      const d = norm(npc.target.x - npc.x, npc.target.y - npc.y);
      const walkSpeed = lerp(50, 74, npc.comfort);
      applyDesiredVelocity(d.x, d.y, walkSpeed, 4.2, dt);
      return;
    }

    if (npc.state === STATES.SUSPICIOUS) {
      const strafe = { x: -away.y, y: away.x };
      const wobble = Math.sin(timeSec * 7.6) * 0.38;
      const d = norm(away.x + strafe.x * wobble, away.y + strafe.y * wobble);
      applyDesiredVelocity(d.x, d.y, 112, 8.2, dt);
      return;
    }

    if (npc.state === STATES.AFRAID) {
      let dx = away.x * 0.85;
      let dy = away.y * 0.85;

      const hs = findHideSpot();
      if (hs) {
        const toHide = norm(hs.x - npc.x, hs.y - npc.y);
        dx += toHide.x * 0.72;
        dy += toHide.y * 0.72;
      }

      const d = norm(dx, dy);
      applyDesiredVelocity(d.x, d.y, 172, 10.5, dt);
      return;
    }

    if (npc.state === STATES.PANIC) {
      npc.panicTimer -= dt;

      if (npc.panicTimer <= 0) {
        const ang = Math.atan2(away.y, away.x) + rand(-0.95, 0.95);
        npc.panicDir.x = Math.cos(ang);
        npc.panicDir.y = Math.sin(ang);
        npc.panicTimer = rand(0.12, 0.3);
      }

      let dx = npc.panicDir.x + away.x * 0.65;
      let dy = npc.panicDir.y + away.y * 0.65;

      const hs = findHideSpot();
      if (hs) {
        npc.hideSpot = hs;
        const toHide = norm(hs.x - npc.x, hs.y - npc.y);
        dx += toHide.x * 0.82;
        dy += toHide.y * 0.82;
      }

      const d = norm(dx, dy);
      applyDesiredVelocity(d.x, d.y, 226, 18, dt);
      return;
    }

    if (npc.state === STATES.HIDDEN) {
      if (!npc.hideSpot) {
        setState(STATES.AFRAID);
        return;
      }

      const hx = npc.hideSpot.x - npc.x;
      const hy = npc.hideSpot.y - npc.y;
      const dist = length(hx, hy);

      if (dist > 5) {
        const d = norm(hx, hy);
        applyDesiredVelocity(d.x, d.y, 150, 13, dt);
      } else {
        npc.vx = lerp(npc.vx, 0, clamp(9 * dt, 0, 1));
        npc.vy = lerp(npc.vy, 0, clamp(9 * dt, 0, 1));

        if (npc.fear < 36) {
          const peek = norm(mouse.x - npc.x, mouse.y - npc.y);
          npc.vx += peek.x * 12 * dt;
          npc.vy += peek.y * 12 * dt;
        }
      }
    }
  }

  function update(dt, timeSec) {
    updateMouseVelocity(dt);

    const metrics = updateFear(dt);
    metrics.dt = dt;

    updateState(metrics);
    updateMovement(dt, timeSec);

    npc.x += npc.vx * dt;
    npc.y += npc.vy * dt;

    resolveCollisions();
  }

  function colorByFear() {
    const t = clamp(npc.fear / config.fearCap, 0, 1);
    const calm = { r: 126, g: 208, b: 171 };
    const panic = { r: 236, g: 86, b: 92 };

    const r = Math.round(lerp(calm.r, panic.r, t));
    const g = Math.round(lerp(calm.g, panic.g, t));
    const b = Math.round(lerp(calm.b, panic.b, t));

    return `rgb(${r} ${g} ${b})`;
  }

  function drawBackground() {
    const w = world.width;
    const h = world.height;
    const floorTop = h * 0.38;

    const wall = ctx.createLinearGradient(0, 0, 0, floorTop);
    wall.addColorStop(0, "#30434f");
    wall.addColorStop(1, "#21313c");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, floorTop);

    ctx.save();
    ctx.globalAlpha = 0.17;
    ctx.strokeStyle = "#7ea1b5";
    ctx.lineWidth = 1;
    for (let x = 22; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, floorTop);
      ctx.stroke();
    }
    ctx.restore();

    const winW = Math.max(150, w * 0.2);
    const winH = Math.max(95, h * 0.19);
    const winX = w * 0.06;
    const winY = h * 0.075;

    ctx.save();
    pathRoundedRect(winX, winY, winW, winH, 10);
    const glass = ctx.createLinearGradient(winX, winY, winX, winY + winH);
    glass.addColorStop(0, "#9ab9ca");
    glass.addColorStop(1, "#4b6474");
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.strokeStyle = "rgba(233, 245, 255, 0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = "rgba(220, 235, 246, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(winX + winW * 0.5, winY + 4);
    ctx.lineTo(winX + winW * 0.5, winY + winH - 4);
    ctx.moveTo(winX + 4, winY + winH * 0.5);
    ctx.lineTo(winX + winW - 4, winY + winH * 0.5);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    const moonlight = ctx.createRadialGradient(
      winX + winW * 0.55,
      winY + winH * 0.25,
      16,
      winX + winW * 0.55,
      winY + winH * 0.25,
      Math.max(w, h) * 0.8
    );
    moonlight.addColorStop(0, "rgba(176, 208, 228, 0.24)");
    moonlight.addColorStop(1, "rgba(176, 208, 228, 0)");
    ctx.fillStyle = moonlight;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    const floor = ctx.createLinearGradient(0, floorTop, 0, h);
    floor.addColorStop(0, "#614b3f");
    floor.addColorStop(1, "#2f241f");
    ctx.fillStyle = floor;
    ctx.fillRect(0, floorTop, w, h - floorTop);

    ctx.save();
    ctx.strokeStyle = "rgba(227, 202, 180, 0.12)";
    ctx.lineWidth = 1.2;
    for (let y = floorTop + 16; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = "#8e7565";
    ctx.fillRect(0, floorTop - 5, w, 6);
    ctx.fillStyle = "rgba(206, 224, 235, 0.15)";
    ctx.fillRect(0, floorTop - 1, w, 1);

    const rugX = w * 0.2;
    const rugY = h * 0.55;
    const rugW = w * 0.57;
    const rugH = h * 0.31;
    ctx.save();
    pathRoundedRect(rugX, rugY, rugW, rugH, 20);
    const rug = ctx.createLinearGradient(rugX, rugY, rugX + rugW, rugY + rugH);
    rug.addColorStop(0, "#5d716f");
    rug.addColorStop(1, "#3f5455");
    ctx.fillStyle = rug;
    ctx.fill();
    ctx.strokeStyle = "rgba(196, 220, 212, 0.33)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = "rgba(205, 228, 221, 0.12)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 7; i += 1) {
      const py = rugY + (rugH * i) / 7;
      ctx.beginPath();
      ctx.moveTo(rugX + 16, py);
      ctx.lineTo(rugX + rugW - 16, py);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    const lampX = w * 0.84;
    const lampY = h * 0.08;
    ctx.strokeStyle = "rgba(38, 45, 50, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lampX, 0);
    ctx.lineTo(lampX, lampY);
    ctx.stroke();

    pathRoundedRect(lampX - 28, lampY, 56, 22, 8);
    const shade = ctx.createLinearGradient(lampX - 28, lampY, lampX + 28, lampY + 22);
    shade.addColorStop(0, "#d5b188");
    shade.addColorStop(1, "#9d7954");
    ctx.fillStyle = shade;
    ctx.fill();

    const cone = ctx.createRadialGradient(lampX, lampY + 14, 2, lampX, lampY + 14, h * 0.42);
    cone.addColorStop(0, "rgba(255, 214, 158, 0.28)");
    cone.addColorStop(1, "rgba(255, 214, 158, 0)");
    ctx.fillStyle = cone;
    ctx.fillRect(lampX - h * 0.42, lampY + 12, h * 0.84, h * 0.8);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "#495562";
    pathRoundedRect(w * 0.43, h * 0.11, w * 0.11, h * 0.11, 8);
    ctx.fill();
    ctx.fillStyle = "#6f8493";
    pathRoundedRect(w * 0.45, h * 0.13, w * 0.07, h * 0.07, 6);
    ctx.fill();
    ctx.restore();

    ctx.save();
    const vignette = ctx.createRadialGradient(
      w * 0.5,
      h * 0.52,
      Math.min(w, h) * 0.18,
      w * 0.5,
      h * 0.52,
      Math.max(w, h) * 0.75
    );
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(0, 0, 0, 0.36)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function drawCover(c) {
    const x = c.x;
    const y = c.y;
    const w = c.w;
    const h = c.h;

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(x + w * 0.5, y + h + 8, w * 0.56, h * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (c.kind === "sofa") {
      ctx.save();
      pathRoundedRect(x + w * 0.05, y + h * 0.22, w * 0.9, h * 0.72, 14);
      ctx.fillStyle = "#667988";
      ctx.fill();

      pathRoundedRect(x, y + h * 0.02, w, h * 0.44, 16);
      ctx.fillStyle = "#586978";
      ctx.fill();

      pathRoundedRect(x + w * 0.11, y + h * 0.38, w * 0.78, h * 0.26, 10);
      ctx.fillStyle = "#74899b";
      ctx.fill();

      pathRoundedRect(x - w * 0.03, y + h * 0.26, w * 0.16, h * 0.52, 12);
      pathRoundedRect(x + w * 0.87, y + h * 0.26, w * 0.16, h * 0.52, 12);
      ctx.fillStyle = "#526270";
      ctx.fill();

      ctx.strokeStyle = "rgba(214, 230, 240, 0.35)";
      ctx.lineWidth = 1.6;
      pathRoundedRect(x + w * 0.05, y + h * 0.22, w * 0.9, h * 0.72, 14);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (c.kind === "cabinet") {
      ctx.save();
      pathRoundedRect(x, y, w, h, 8);
      const wood = ctx.createLinearGradient(x, y, x + w, y + h);
      wood.addColorStop(0, "#806652");
      wood.addColorStop(1, "#5f4a3b");
      ctx.fillStyle = wood;
      ctx.fill();

      for (let i = 1; i < 4; i += 1) {
        const sy = y + (h * i) / 4;
        ctx.fillStyle = "rgba(35, 24, 18, 0.58)";
        ctx.fillRect(x + 6, sy - 2, w - 12, 4);

        let bx = x + 10;
        const by = sy - 6;
        for (let j = 0; j < 10; j += 1) {
          const bw = 7 + ((i * 17 + j * 11) % 8);
          const bh = 14 + ((i * 13 + j * 5) % 20);
          if (bx + bw > x + w - 8) {
            break;
          }
          const palette = ["#7a8ca0", "#c9b07e", "#789a84", "#a77773", "#8e78a8"];
          ctx.fillStyle = palette[(i + j) % palette.length];
          ctx.fillRect(bx, by - bh, bw, bh);
          bx += bw + 2;
        }
      }

      ctx.strokeStyle = "rgba(238, 218, 194, 0.24)";
      ctx.lineWidth = 1.4;
      pathRoundedRect(x, y, w, h, 8);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (c.kind === "table") {
      ctx.save();
      pathRoundedRect(x, y + h * 0.04, w, h * 0.28, 10);
      const topGrad = ctx.createLinearGradient(x, y, x + w, y + h);
      topGrad.addColorStop(0, "#9a7a5f");
      topGrad.addColorStop(1, "#6e5442");
      ctx.fillStyle = topGrad;
      ctx.fill();

      ctx.fillStyle = "#5a4638";
      const legW = w * 0.12;
      const legH = h * 0.6;
      ctx.fillRect(x + w * 0.1, y + h * 0.28, legW, legH);
      ctx.fillRect(x + w * 0.78, y + h * 0.28, legW, legH);
      ctx.fillRect(x + w * 0.23, y + h * 0.28, legW, legH);
      ctx.fillRect(x + w * 0.65, y + h * 0.28, legW, legH);

      pathRoundedRect(x + w * 0.14, y + h * 0.52, w * 0.72, h * 0.13, 6);
      ctx.fillStyle = "#705848";
      ctx.fill();

      ctx.strokeStyle = "rgba(238, 216, 188, 0.27)";
      ctx.lineWidth = 1.4;
      pathRoundedRect(x, y + h * 0.04, w, h * 0.28, 10);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (c.kind === "armchair") {
      ctx.save();
      pathRoundedRect(x + w * 0.1, y + h * 0.25, w * 0.8, h * 0.7, 12);
      ctx.fillStyle = "#8a6f63";
      ctx.fill();

      pathRoundedRect(x + w * 0.04, y, w * 0.92, h * 0.52, 15);
      ctx.fillStyle = "#7a6258";
      ctx.fill();

      pathRoundedRect(x - w * 0.02, y + h * 0.26, w * 0.2, h * 0.52, 12);
      pathRoundedRect(x + w * 0.82, y + h * 0.26, w * 0.2, h * 0.52, 12);
      ctx.fillStyle = "#6f594f";
      ctx.fill();

      pathRoundedRect(x + w * 0.16, y + h * 0.36, w * 0.68, h * 0.26, 10);
      ctx.fillStyle = "#9f8274";
      ctx.fill();

      ctx.strokeStyle = "rgba(245, 224, 205, 0.28)";
      ctx.lineWidth = 1.5;
      pathRoundedRect(x + w * 0.1, y + h * 0.25, w * 0.8, h * 0.7, 12);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.fillStyle = "rgba(39, 45, 52, 0.95)";
    ctx.fillRect(x, y, w, h);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, "rgba(152, 177, 190, 0.20)");
    grad.addColorStop(1, "rgba(53, 66, 74, 0.15)");
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "rgba(210, 226, 235, 0.32)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.restore();
  }

  function getCatEmotion(timeSec) {
    const base = {
      eyeOpen: 1,
      eyeWidth: 1,
      pupil: 1,
      earBack: 0.08,
      mouth: "smile",
      whiskerTilt: 0,
      tailUp: 0.6,
      shake: 0,
      brow: 0
    };

    if (npc.state === STATES.SUSPICIOUS) {
      base.eyeOpen = 0.62;
      base.eyeWidth = 1.1;
      base.earBack = 0.2;
      base.mouth = "flat";
      base.whiskerTilt = -0.2;
      base.tailUp = 0.42;
      base.brow = 0.28;
    } else if (npc.state === STATES.AFRAID) {
      base.eyeOpen = 1.2;
      base.eyeWidth = 1.15;
      base.pupil = 0.7;
      base.earBack = 0.55;
      base.mouth = "frown";
      base.whiskerTilt = -0.45;
      base.tailUp = 0.2;
      base.brow = 0.38;
    } else if (npc.state === STATES.PANIC) {
      base.eyeOpen = 1.4;
      base.eyeWidth = 1.25;
      base.pupil = 0.55;
      base.earBack = 0.82;
      base.mouth = "open";
      base.whiskerTilt = -0.7;
      base.tailUp = 0.1;
      base.brow = 0.54;
      base.shake = Math.sin(timeSec * 42) * 1.2;
    } else if (npc.state === STATES.HIDDEN) {
      base.eyeOpen = 0.76;
      base.eyeWidth = 0.95;
      base.pupil = 0.85;
      base.earBack = 0.38;
      base.mouth = "tiny";
      base.whiskerTilt = -0.25;
      base.tailUp = 0.34;
      base.brow = 0.24;
    }

    const blink = Math.sin(timeSec * 5.8 + npc.fear * 0.08) > 0.97 ? 0.1 : 1;
    base.eyeOpen *= blink;
    return base;
  }

  function drawNpc(timeSec) {
    const body = colorByFear();
    const em = getCatEmotion(timeSec);

    let look;
    if (mouse.active) {
      look = norm(mouse.x - npc.x, mouse.y - npc.y);
    } else {
      look = norm(npc.vx, npc.vy);
    }
    if (look.x === 0 && look.y === 0) {
      look = { x: 1, y: 0 };
    }

    const x = npc.x + em.shake;
    const y = npc.y - 1;
    const r = npc.r;

    const earLift = 1 - em.earBack;
    const earTwitch = Math.sin(timeSec * 9.5) * 0.8 * (0.1 + em.earBack);
    const eyeSpread = r * 0.44;
    const eyeY = y - r * 0.15;
    const pupilOffset = r * 0.14;

    ctx.save();
    if (npc.state === STATES.HIDDEN) {
      ctx.globalAlpha = 0.9;
    }

    ctx.strokeStyle = "rgba(20, 24, 27, 0.62)";
    ctx.lineWidth = 3.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - r * 0.85, y + r * 0.9);
    ctx.bezierCurveTo(
      x - r * 1.7,
      y + r * (0.9 - em.tailUp * 1.2),
      x - r * 1.35,
      y - r * (0.15 + em.tailUp * 0.95),
      x - r * (0.78 + em.tailUp * 0.26),
      y + r * 0.26
    );
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.54, r * 0.98, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = "rgba(18, 23, 28, 0.45)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const leftEarBase = { x: x - r * 0.62, y: y - r * 0.52 };
    const rightEarBase = { x: x + r * 0.62, y: y - r * 0.52 };
    const earTipY = y - r * (1.38 * earLift + 0.34);

    ctx.beginPath();
    ctx.moveTo(leftEarBase.x, leftEarBase.y);
    ctx.lineTo(x - r * (1.02 - em.earBack * 0.52), earTipY + earTwitch);
    ctx.lineTo(x - r * 0.2, y - r * 0.75);
    ctx.closePath();
    ctx.moveTo(rightEarBase.x, rightEarBase.y);
    ctx.lineTo(x + r * (1.02 - em.earBack * 0.52), earTipY - earTwitch);
    ctx.lineTo(x + r * 0.2, y - r * 0.75);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = "rgba(18, 23, 28, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(leftEarBase.x - r * 0.02, leftEarBase.y - r * 0.01);
    ctx.lineTo(x - r * 0.82, earTipY + earTwitch + r * 0.2);
    ctx.lineTo(x - r * 0.3, y - r * 0.79);
    ctx.closePath();
    ctx.moveTo(rightEarBase.x + r * 0.02, rightEarBase.y - r * 0.01);
    ctx.lineTo(x + r * 0.82, earTipY - earTwitch + r * 0.2);
    ctx.lineTo(x + r * 0.3, y - r * 0.79);
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 194, 193, 0.62)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, r * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = "rgba(18, 23, 28, 0.5)";
    ctx.lineWidth = 1.9;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.2, r * 0.44, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(246, 241, 233, 0.28)";
    ctx.fill();

    const eyeRx = r * 0.23 * em.eyeWidth;
    const eyeRy = r * 0.2 * em.eyeOpen;

    ctx.fillStyle = "#f7fbfd";
    ctx.beginPath();
    ctx.ellipse(x - eyeSpread, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
    ctx.ellipse(x + eyeSpread, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
    ctx.fill();

    if (eyeRy > r * 0.06) {
      ctx.fillStyle = "#11161b";
      ctx.beginPath();
      ctx.ellipse(
        x - eyeSpread + look.x * pupilOffset,
        eyeY + look.y * pupilOffset * 0.7,
        r * 0.072 * em.pupil,
        r * 0.103 * em.pupil,
        0,
        0,
        Math.PI * 2
      );
      ctx.ellipse(
        x + eyeSpread + look.x * pupilOffset,
        eyeY + look.y * pupilOffset * 0.7,
        r * 0.072 * em.pupil,
        r * 0.103 * em.pupil,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    if (em.brow > 0.15) {
      ctx.strokeStyle = "rgba(39, 46, 52, 0.9)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x - eyeSpread - r * 0.2, eyeY - r * (0.25 + em.brow * 0.2));
      ctx.lineTo(x - eyeSpread + r * 0.16, eyeY - r * (0.33 + em.brow * 0.34));
      ctx.moveTo(x + eyeSpread - r * 0.16, eyeY - r * (0.33 + em.brow * 0.34));
      ctx.lineTo(x + eyeSpread + r * 0.2, eyeY - r * (0.25 + em.brow * 0.2));
      ctx.stroke();
    }

    ctx.fillStyle = "#e38f95";
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.03);
    ctx.lineTo(x - r * 0.12, y + r * 0.18);
    ctx.lineTo(x + r * 0.12, y + r * 0.18);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(237, 246, 250, 0.7)";
    ctx.lineWidth = 1.2;
    const wTilt = em.whiskerTilt;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.2, y + r * 0.18);
    ctx.lineTo(x - r * 0.95, y + r * (0.09 + wTilt * 0.2));
    ctx.moveTo(x - r * 0.22, y + r * 0.26);
    ctx.lineTo(x - r * 0.98, y + r * (0.31 + wTilt * 0.2));
    ctx.moveTo(x + r * 0.2, y + r * 0.18);
    ctx.lineTo(x + r * 0.95, y + r * (0.09 + wTilt * 0.2));
    ctx.moveTo(x + r * 0.22, y + r * 0.26);
    ctx.lineTo(x + r * 0.98, y + r * (0.31 + wTilt * 0.2));
    ctx.stroke();

    ctx.strokeStyle = "rgba(43, 51, 57, 0.95)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (em.mouth === "smile") {
      ctx.arc(x - r * 0.08, y + r * 0.24, r * 0.15, 0.1, 1.35);
      ctx.moveTo(x + r * 0.08, y + r * 0.24);
      ctx.arc(x + r * 0.08, y + r * 0.24, r * 0.15, 1.79, 3.05);
    } else if (em.mouth === "flat") {
      ctx.moveTo(x - r * 0.16, y + r * 0.32);
      ctx.lineTo(x + r * 0.16, y + r * 0.32);
    } else if (em.mouth === "frown") {
      ctx.arc(x, y + r * 0.42, r * 0.18, 3.45, 5.98);
    } else if (em.mouth === "open") {
      ctx.ellipse(x, y + r * 0.32, r * 0.14, r * 0.2, 0, 0, Math.PI * 2);
    } else {
      ctx.moveTo(x - r * 0.08, y + r * 0.31);
      ctx.lineTo(x + r * 0.08, y + r * 0.31);
    }
    ctx.stroke();

    ctx.restore();
  }

  function drawMouseThreat() {
    if (!mouse.active) {
      return;
    }

    const pulse = 18 + Math.sin(performance.now() * 0.01) * 3;
    const speedBoost = clamp(mouse.speed / 900, 0, 1) * 24;
    const radius = pulse + speedBoost;

    const g = ctx.createRadialGradient(mouse.x, mouse.y, 2, mouse.x, mouse.y, radius);
    g.addColorStop(0, "rgba(255, 118, 106, 0.34)");
    g.addColorStop(1, "rgba(255, 118, 106, 0)");

    ctx.save();
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 154, 140, 0.95)";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 8 + speedBoost * 0.25, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 198, 192, 0.92)";
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function pathRoundedRect(x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawHud() {
    const pad = 14;
    const boxW = 278;
    const boxH = 140;

    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 16, 0.72)";
    ctx.strokeStyle = "rgba(198, 220, 230, 0.26)";
    ctx.lineWidth = 1.5;

    pathRoundedRect(pad, pad, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e7f0f4";
    ctx.font = "600 15px 'Trebuchet MS', sans-serif";
    ctx.fillText(`State: ${npc.state}`, pad + 12, pad + 28);
    ctx.fillText(`Fear: ${npc.fear.toFixed(0)}`, pad + 12, pad + 50);
    ctx.fillText(`Memory: ${(npc.memory * 100).toFixed(0)}%`, pad + 12, pad + 72);
    ctx.fillText(`Comfort: ${(npc.comfort * 100).toFixed(0)}%`, pad + 12, pad + 94);

    const barX = pad + 12;
    const barY = pad + 106;
    const barW = boxW - 24;
    const barH = 16;

    ctx.fillStyle = "rgba(112, 137, 150, 0.3)";
    ctx.fillRect(barX, barY, barW, barH);

    const t = clamp(npc.fear / config.fearCap, 0, 1);
    const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
    grad.addColorStop(0, "#7ee2b9");
    grad.addColorStop(0.5, "#ffd28a");
    grad.addColorStop(1, "#ff7f7f");
    ctx.fillStyle = grad;
    ctx.fillRect(barX, barY, barW * t, barH);

    ctx.fillStyle = "rgba(228, 238, 244, 0.86)";
    ctx.font = "500 13px 'Trebuchet MS', sans-serif";
    ctx.fillText("Move gently: NPC may approach you", pad + 12, pad + 132);

    ctx.restore();
  }

  function render(timeSec) {
    drawBackground();
    drawMouseThreat();
    drawNpc(timeSec);

    for (const c of world.covers) {
      drawCover(c);
    }

    drawHud();
  }

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (!mouse.active) {
      mouse.px = x;
      mouse.py = y;
    }

    mouse.x = x;
    mouse.y = y;
    mouse.active = true;
  });

  canvas.addEventListener("mouseenter", () => {
    mouse.active = true;
    mouse.px = mouse.x;
    mouse.py = mouse.y;
  });

  canvas.addEventListener("mouseleave", () => {
    mouse.active = false;
  });

  window.addEventListener("resize", resize);
  resize();

  let last = performance.now();

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    update(dt, now / 1000);
    render(now / 1000);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();

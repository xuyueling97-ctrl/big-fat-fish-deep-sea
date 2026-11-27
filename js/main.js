/* 入口：DOM 绑定、输入、主循环、HUD 同步 */
(() => {
  const canvas = document.getElementById('game');
  const dom = {
    hud: document.getElementById('hud'),
    score: document.getElementById('scoreValue'),
    best: document.getElementById('bestValue'),
    hearts: document.getElementById('hearts'),
    stage: document.getElementById('stageName'),
    growth: document.getElementById('growthFill'),
    dash: document.getElementById('dashFill'),
    combo: document.getElementById('comboTag'),
    powers: document.getElementById('powerTags'),
    dashBtn: document.getElementById('dashBtn'),
    stick: document.getElementById('stick'),
    stickKnob: document.getElementById('stickKnob'),
    screens: {
      start: document.getElementById('screenStart'),
      pause: document.getElementById('screenPause'),
      over: document.getElementById('screenOver'),
    },
    btnStart: document.getElementById('btnStart'),
    btnPause: document.getElementById('btnPause'),
    btnSound: document.getElementById('btnSound'),
    btnResume: document.getElementById('btnResume'),
    btnRestart: document.getElementById('btnRestart'),
    btnRestartPause: document.getElementById('btnRestartPause'),
    btnSoundPause: document.getElementById('btnSoundPause'),
    overTitle: document.getElementById('overTitle'),
    overText: document.getElementById('overText'),
    finalScore: document.getElementById('finalScore'),
    finalSize: document.getElementById('finalSize'),
    finalEats: document.getElementById('finalEats'),
    newRecord: document.getElementById('newRecord'),
    eggSecret: document.getElementById('eggSecret'),
    eggTitle: document.querySelector('#screenStart .title'),
    errorBanner: document.getElementById('errorBanner'),
  };

  const game = new BigFatFish(canvas, dom);
  window.__game = game; // 便于自动化测试

  let lastHud = 0;

  /* ---------- 彩蛋：连点标题 7 下 ----------
     触屏与鼠标都用 pointerdown，所以在手机和桌面都能触发。
     解锁后本局起每局开局多一条「金鳞锦鲤」，并记住到 localStorage。 */
  const EGG_KEY = 'bigfatfish.egg';
  const EGG_TAPS = 7;
  const EGG_WINDOW = 2400; // 毫秒内连点才算
  let eggTaps = 0;
  let eggLastTap = 0;

  function applyEggUnlocked(on) {
    game.eggUnlocked = on;
    if (dom.eggSecret) dom.eggSecret.classList.toggle('is-hidden', !on);
  }

  function loadEgg() {
    try {
      return localStorage.getItem(EGG_KEY) === '1';
    } catch (e) { return false; }
  }

  function persistEgg() {
    try { localStorage.setItem(EGG_KEY, '1'); } catch (e) { /* 忽略 */ }
  }

  function unlockEgg() {
    if (game.eggUnlocked) return;
    applyEggUnlocked(true);
    persistEgg();
    Sfx.unlock();
    Sfx.secret();
  }

  applyEggUnlocked(loadEgg());

  if (dom.eggTitle) {
    dom.eggTitle.addEventListener('pointerdown', () => {
      // 只在开始界面计数，进入游戏后点画布不算。
      // 不拦截冒泡：真实的触摸/鼠标事件仍需流到全局的触屏检测逻辑。
      if (game.state !== 'menu') return;
      const now = performance.now();
      eggTaps = now - eggLastTap > EGG_WINDOW ? 1 : eggTaps + 1;
      eggLastTap = now;
      if (eggTaps >= EGG_TAPS) {
        eggTaps = 0;
        unlockEgg();
      }
    });
  }

  /* ---------- 界面切换 ---------- */
  function showScreen(name) {
    for (const key of Object.keys(dom.screens)) {
      const el = dom.screens[key];
      if (!el) continue;
      el.classList.toggle('is-hidden', key !== name);
    }
    // 暂停时保留 HUD，让玩家能看到当前状态
    const hideHud = name === 'start' || name === 'over';
    dom.hud.classList.toggle('is-hidden', hideHud);
    dom.dashBtn.classList.toggle('is-hidden', hideHud);
    // 摇杆只在真正游玩时出现，菜单/结算页不占视野
    if (dom.stick) dom.stick.classList.toggle('is-hidden', hideHud);
  }

  game.onState = (s) => {
    // 状态名与 DOM 面板名不完全一致：paused -> pause
    if (s === 'playing') showScreen(null);
    else if (s === 'paused') showScreen('pause');
    else if (s === 'over') showScreen('over');
  };

  game.onOver = (r) => {
    dom.finalScore.textContent = Utils.formatNumber(r.score);
    dom.finalSize.textContent = r.stage;
    dom.finalEats.textContent = String(r.eats);
    const isNew = r.score > 0 && r.score >= r.best;
    dom.overTitle.textContent = isNew ? '游到最深' : '被吞掉了';
    dom.overText.textContent = isNew
      ? `这一局你吃成了「${r.stage}」，深海记住了你。`
      : `你停在了「${r.stage}」。再吃一口，就能游得更深。`;
    dom.newRecord.hidden = !isNew;
  };

  function startGame() {
    Sfx.unlock();
    Sfx.start();
    tryLockLandscape();
    game.start();
  }

  function togglePause() {
    if (game.state === 'playing') game.pause();
    else if (game.state === 'paused') game.resume();
  }

  /* ---------- 声音 ---------- */
  function syncSoundUI() {
    const on = Sfx.enabled;
    dom.btnSound.classList.toggle('is-off', !on);
    dom.btnSoundPause.classList.toggle('is-off', !on);
    dom.btnSoundPause.textContent = on ? '声音：开' : '声音：关';
  }
  dom.btnSound.addEventListener('click', () => {
    Sfx.unlock();
    Sfx.toggle();
    Sfx.ui();
    syncSoundUI();
  });
  dom.btnSoundPause.addEventListener('click', () => {
    Sfx.toggle();
    Sfx.ui();
    syncSoundUI();
  });
  syncSoundUI();

  /* ---------- 按钮 ---------- */
  dom.btnStart.addEventListener('click', startGame);
  dom.btnRestart.addEventListener('click', startGame);
  dom.btnRestartPause.addEventListener('click', startGame);
  dom.btnResume.addEventListener('click', () => { Sfx.ui(); game.resume(); });
  dom.btnPause.addEventListener('click', () => { Sfx.ui(); togglePause(); });

  /* ---------- 键盘 ---------- */
  const DASH_KEYS = new Set(['Space', 'ShiftLeft', 'ShiftRight']);
  const BLOCK = new Set([
    'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
  ]);

  window.addEventListener('keydown', (e) => {
    if (BLOCK.has(e.code)) e.preventDefault();

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (game.state === 'playing' || game.state === 'paused') togglePause();
      return;
    }
    if (e.code === 'Enter') {
      if (game.state === 'menu' || game.state === 'over') startGame();
      return;
    }
    if (DASH_KEYS.has(e.code)) {
      Sfx.unlock();
      if (game.state === 'menu' || game.state === 'over') return;
      game.dash();
      return;
    }
    game.setKey(e.code, true);
  });

  window.addEventListener('keyup', (e) => {
    game.setKey(e.code, false);
  });

  window.addEventListener('blur', () => {
    game.keys.clear();
    if (game.state === 'playing') game.pause();
  });

  /* ---------- 指针 ----------
     鼠标：绝对定位（指哪游哪，PC 原有手感不变）
     触摸：相对拖拽（手指不遮鱼身，单手可玩）
     竖屏手机：舞台整体旋转 90°，坐标需反解 */
  let dragging = false;

  /* 舞台是否处于旋转状态（竖屏触屏强制横屏） */
  function isStageRotated() {
    return document.body.classList.contains('is-rotated');
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    if (isStageRotated()) {
      // 顺时针旋转 90° 后：屏幕 x 轴对应画布的 y 轴，屏幕 y 轴对应画布的 -x 轴
      return {
        x: e.clientY - rect.top,
        y: rect.width - (e.clientX - rect.left),
      };
    }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    Sfx.unlock();
    // 逐事件按指针类型分流：混合设备（触屏笔记本）用鼠标时仍是绝对跟随
    const isMouse = e.pointerType === 'mouse';
    if (!isMouse) confirmTouch();

    if (game.state !== 'playing') return;
    dragging = true;
    canvas.setPointerCapture?.(e.pointerId);
    const p = pointerPos(e);

    if (isMouse) game.setPointer(p.x, p.y);
    else game.beginDrag(p.x, p.y);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (game.state !== 'playing') return;
    const p = pointerPos(e);

    if (e.pointerType === 'mouse') game.setPointer(p.x, p.y);
    else if (dragging) game.moveDrag(p.x, p.y);
  });

  const endDrag = () => {
    dragging = false;
    game.endDrag();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // 触屏冲刺按钮
  dom.dashBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    Sfx.unlock();
    game.dash();
  });

  /* ---------- 摇杆 ----------
     固定位置摇杆：按住底盘内任意点即可推动，摇杆头跟随手指但限制在底盘内。
     事件全部 stopPropagation，避免顺带触发画布上的相对拖拽。 */
  const stickEl = dom.stick;
  const knobEl = dom.stickKnob;
  let stickPointerId = null;
  let stickRadius = 1;

  function stickCenter() {
    const r = stickEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width / 2 };
  }

  function updateStick(e) {
    const c = stickCenter();
    stickRadius = c.radius || 1;
    let dx = e.clientX - c.x;
    let dy = e.clientY - c.y;
    // 舞台顺时针旋转 90° 后：屏幕向下 = 画布向右，屏幕向右 = 画布向上。
    // 摇杆头也是旋转体，所以视觉位移同样要换算到画布局部坐标。
    if (isStageRotated()) {
      const rx = dy;
      const ry = -dx;
      dx = rx;
      dy = ry;
    }
    game.setStick(dx, dy, stickRadius);

    // 摇杆头视觉位移：限制在底盘内
    const d = Math.hypot(dx, dy);
    const max = stickRadius - 20;
    const k = d > max ? max / d : 1;
    if (knobEl) knobEl.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }

  function resetStickVisual() {
    game.releaseStick();
    if (knobEl) knobEl.style.transform = '';
    stickEl.classList.remove('is-active');
    stickPointerId = null;
  }

  if (stickEl) {
    stickEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      Sfx.unlock();
      if (!game.isTouch) confirmTouch();
      stickPointerId = e.pointerId;
      stickEl.setPointerCapture?.(e.pointerId);
      stickEl.classList.add('is-active');
      updateStick(e);
    });

    stickEl.addEventListener('pointermove', (e) => {
      if (stickPointerId !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      updateStick(e);
    });

    const endStick = (e) => {
      if (stickPointerId !== null && e.pointerId !== stickPointerId) return;
      e.stopPropagation();
      resetStickVisual();
    };
    stickEl.addEventListener('pointerup', endStick);
    stickEl.addEventListener('pointercancel', endStick);
    stickEl.addEventListener('lostpointercapture', endStick);
  }

  /* ---------- HUD ---------- */
  const HEART_COUNT = 3;
  for (let i = 0; i < HEART_COUNT; i++) {
    const h = document.createElement('i');
    h.className = 'heart';
    dom.hearts.appendChild(h);
  }

  let lastLives = -1;
  let lastPowerKey = '';

  function updateHud() {
    const s = game.hudSnapshot();

    dom.score.textContent = Utils.formatNumber(s.score);
    dom.best.textContent = Utils.formatNumber(Math.max(s.best, s.score));
    dom.stage.textContent = s.stage;
    dom.growth.style.width = `${(s.progress * 100).toFixed(1)}%`;

    const dashReady = 1 - Utils.clamp(s.dashReady / s.dashMax, 0, 1);
    dom.dash.style.width = `${(dashReady * 100).toFixed(1)}%`;
    dom.dashBtn.classList.toggle('is-empty', dashReady < 0.999);

    if (s.lives !== lastLives) {
      lastLives = s.lives;
      [...dom.hearts.children].forEach((el, i) => {
        el.classList.toggle('is-lost', i >= s.lives);
      });
    }

    if (s.combo > 1) {
      dom.combo.textContent = `连击 ×${s.combo}`;
      dom.combo.classList.add('is-on');
    } else {
      dom.combo.classList.remove('is-on');
    }

    const key = `${s.magnet > 0 ? 'm' : ''}${s.shield > 0 ? 's' : ''}`;
    if (key !== lastPowerKey) {
      lastPowerKey = key;
      dom.powers.innerHTML = '';
      if (s.magnet > 0) {
        dom.powers.insertAdjacentHTML('beforeend',
          `<div class="power-tag">磁力 <em>${s.magnet.toFixed(1)}s</em></div>`);
      }
      if (s.shield > 0) {
        dom.powers.insertAdjacentHTML('beforeend',
          `<div class="power-tag">无敌 <em>${s.shield.toFixed(1)}s</em></div>`);
      }
    } else if (s.magnet > 0 || s.shield > 0) {
      const ems = dom.powers.querySelectorAll('.power-tag em');
      let i = 0;
      if (s.magnet > 0 && ems[i]) ems[i++].textContent = `${s.magnet.toFixed(1)}s`;
      if (s.shield > 0 && ems[i]) ems[i++].textContent = `${s.shield.toFixed(1)}s`;
    }
  }

  /* ---------- 尺寸 ---------- */
  function onResize() {
    syncOrientation();
    game.resize();
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
  if (window.ResizeObserver) {
    new ResizeObserver(onResize).observe(canvas);
  }

  /* ---------- 主循环 ---------- */
  let last = performance.now();
  let acc = 0;

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;

    // 切标签页回来时避免大步长瞬移
    if (dt > 0.1) dt = 0.1;

    game.update(dt);
    game.draw();

    acc += dt;
    if (acc > 0.06) {
      acc = 0;
      updateHud();
    }

    requestAnimationFrame(frame);
  }

  // 全局兜底错误提示，避免白屏无声
  window.addEventListener('error', (e) => {
    console.error(e.error || e.message);
    if (dom.errorBanner) {
      dom.errorBanner.textContent = `运行出错：${e.message}`;
      dom.errorBanner.classList.remove('is-hidden');
    }
  });

  /* ---------- 移动端细节 ---------- */

  // 切到后台（来电、切 App、锁屏）时自动暂停，避免玩家回来发现已被吃掉
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'playing') game.pause();
  });

  // 连点画布时阻止双击缩放，菜单和 HUD 按钮保留正常点击。
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    if (e.target !== canvas) return;
    const now = Date.now();
    if (now - lastTouchEnd <= 320) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });

  document.addEventListener('gesturestart', (e) => e.preventDefault());

  // 触摸设备的屏幕方向变化后重算布局
  const onOrientation = () => {
    setTimeout(() => {
      game.resize();
      game.endDrag();
      confirmTouch();
    }, 180);
  };
  window.addEventListener('orientationchange', onOrientation);
  if (window.screen && window.screen.orientation) {
    window.screen.orientation.addEventListener?.('change', onOrientation);
  }

  // 触摸能力检测。判据要足够保守，避免触屏笔记本（鼠标为主）误显示触屏 UI：
  // 1) 主指针粗糙且不能悬停 —— 手机/平板的典型特征，最可靠
  // 2) 存在粗糙指针且整体不具备悬停能力 —— 覆盖部分安卓浏览器
  // 3) 真实收到过触摸事件 —— 最终证据，混合设备一旦真的触摸就补上
  // 注意：不能单看 navigator.maxTouchPoints，桌面 Chrome 与触屏笔记本都会报 >0。
  let touchObserved = false;

  function detectTouch() {
    const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
    if (mq('(pointer: coarse)') && mq('(hover: none)')) return true;
    if (mq('(any-pointer: coarse)') && !mq('(any-hover: hover)')) return true;
    return touchObserved;
  }

  function enableTouchUI() {
    game.isTouch = true;
    document.body.classList.add('is-touch');
  }

  // 设备能力会在运行中变化（外接鼠标、模拟器后开触摸模拟），
  // 所以判定不能只在加载时跑一次
  function confirmTouch() {
    if (!detectTouch()) return false;
    enableTouchUI();
    return true;
  }

  // 真实触摸是最强证据：即使媒体查询不可靠也能补上触屏 UI
  function noteTouchInput() {
    touchObserved = true;
    enableTouchUI();
    syncOrientation();
  }

  /* ---------- 强制横屏 ----------
     手机竖持时把整个舞台顺时针旋转 90°，玩家看到的仍是横屏画面。
     Android 上再尝试锁方向；iOS Safari 不支持锁定，靠 CSS 旋转兜底。 */
  const stage = document.getElementById('app');

  function syncOrientation() {
    if (!stage) return;
    const portrait = window.innerHeight > window.innerWidth;
    const rotate = game.isTouch && portrait;
    document.body.classList.toggle('is-rotated', rotate);

    // 旋转后画布的布局尺寸由 CSS 决定（宽高互换），必须让游戏重算
    requestAnimationFrame(() => game.resize());
  }

  function tryLockLandscape() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        screen.orientation.lock('landscape').catch(() => { /* 桌面/iOS 会拒绝，忽略 */ });
      }
    } catch (e) { /* 忽略 */ }
  }

  confirmTouch();
  syncOrientation();

  window.addEventListener('touchstart', noteTouchInput, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') noteTouchInput();
  }, { passive: true });

  // 供测试与调试查询
  window.__fishDetectTouch = detectTouch;
  window.__fishConfirmTouch = confirmTouch;
  window.__fishNoteTouchInput = noteTouchInput;

  showScreen('start');
  updateHud();
  requestAnimationFrame(frame);

  // 供无头测试查询的关键接口
  window.__fishTest = {
    start: startGame,
    get state() { return game.state; },
    snapshot() { return game.hudSnapshot(); },
    enemyCount() { return game.enemies.length; },
    playerR() { return game.player ? game.player.r : 0; },
    // 模拟自动游玩：优先躲避致命威胁，否则追最近的可食猎物
    autopilot(steps = 120) {
      for (let i = 0; i < steps; i++) {
        const p = game.player;
        let prey = null;
        let pd = Infinity;
        let threat = null;
        let td = Infinity;
        for (const e of game.enemies) {
          const d = game.ringDist(e.x, e.y, p.x, p.y);
          if (e.r <= p.r * 1.08) {
            if (d < pd) { pd = d; prey = e; }
          } else if (e.r >= p.r * 1.18 && d < 170) {
            if (d < td) { td = d; threat = e; }
          }
        }
        let tx = p.x;
        let ty = p.y;
        if (threat) {
          // 沿最短路径的反方向躲开
          tx = p.x - game.wrapDelta(threat.x - p.x, game.worldW) * 1.6;
          ty = p.y - game.wrapDelta(threat.y - p.y, game.worldH) * 1.6;
        } else if (prey) {
          tx = p.x + game.wrapDelta(prey.x - p.x, game.worldW);
          ty = p.y + game.wrapDelta(prey.y - p.y, game.worldH);
        }
        // 目标点需要转成屏幕坐标再交给 setPointer
        game.setPointer(game.toScreenX(tx) * game.S, game.toScreenY(ty) * game.S);
        game.update(1 / 60);
      }
      return this.snapshot();
    },
  };
})();

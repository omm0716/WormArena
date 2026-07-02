/**
 * Worm Arena — Phase 5 + Mobile
 * Features: unified collision rules, AI item buffs, camera shake,
 *           kill flash, speed afterimage, Web Audio battle score,
 *           responsive canvas resize, swipe & D-pad joystick.
 */

// ================================================================
// CANVAS & DOM
// ================================================================
const canvas  = document.getElementById('gameCanvas');
const ctx     = canvas.getContext('2d');
const startOverlay   = document.getElementById('startOverlay');
const gameOverOverlay= document.getElementById('gameOverOverlay');
const startBtn       = document.getElementById('startBtn');
const restartBtn     = document.getElementById('restartBtn');
const scoreValEl     = document.getElementById('currentScore');
const highScoreValEl = document.getElementById('highScore');
const finalScoreValEl= document.getElementById('finalScoreVal');
const muteBtn        = document.getElementById('muteBtn');

// ================================================================
// CONSTANTS
// ================================================================
const TILE_SIZE    = 20;
const GRID_WIDTH   = 100;
const GRID_HEIGHT  = 100;
const GAME_SPEED   = 90;          // ms per logic tick
const MAP_WIDTH_PX = GRID_WIDTH  * TILE_SIZE;  // 2 000 px
const MAP_HEIGHT_PX= GRID_HEIGHT * TILE_SIZE;  // 2 000 px

const ITEM_TYPES = {
  GOLDEN_APPLE: { color:'#fbbf24', glow:'rgba(251,191,36,.8)'  },
  POISON_APPLE: { color:'#a855f7', glow:'rgba(168, 85,247,.8)' },
  SWIFT_BOOTS:  { color:'#f59e0b', glow:'rgba(245,158, 11,.8)' },
  TURTLE_SHELL: { color:'#10b981', glow:'rgba( 16,185,129,.8)' }
};

// ================================================================
// WEB AUDIO — BATTLE MUSIC
// ================================================================
class BattleMusic {
  constructor () {
    this.ctx = null; this.master = null; this.reverb = null;
    this.isPlaying = false; this.isMuted = false;
    this.bpm = 130;
    this.bi  = 60 / this.bpm;          // beat interval ≈ 0.4615 s
    this.scheduledTime = 0; this.beat = 0; this.mIdx = 0; this.bIdx = 0;
    this.tid = null;
    // A-minor pentatonic melody (E4 D4 E4 A4 G4 E4 D4 C4 …)
    this.MELODY = [329.63,293.66,329.63,440,392,329.63,293.66,261.63,
                   329.63,440,  392,   329.63,261.63,293.66,329.63,392];
    // Driving bass (A1 A1 E2 A1 G1 A1 E2 D2)
    this.BASS   = [55,55,164.81,55,49,55,164.81,146.83];
  }

  _init () {
    if (this.ctx) return;
    this.ctx    = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.isMuted ? 0 : 0.42;
    this.master.connect(this.ctx.destination);
    this.reverb = this._mkReverb();
    this.reverb.connect(this.master);
  }

  _mkReverb () {
    const cv  = this.ctx.createConvolver();
    const len = Math.floor(this.ctx.sampleRate * 1.6);
    const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random()*2-1)*Math.pow(1-i/len,3);
    }
    cv.buffer = buf; return cv;
  }

  _kick (t) {
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(85, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.14);
    g.gain.setValueAtTime(1.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + 0.22);
  }

  _snare (t, vol = 0.55) {
    const len  = Math.floor(this.ctx.sampleRate * 0.13);
    const buf  = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random()*2-1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const bp  = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 0.13);
  }

  _hat (t, vol = 0.10) {
    const len  = Math.floor(this.ctx.sampleRate * 0.045);
    const buf  = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random()*2-1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const hp  = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 7500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(hp); hp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 0.04);
  }

  _melody (t, freq, dur) {
    const osc = this.ctx.createOscillator();
    const lp  = this.ctx.createBiquadFilter();
    const g   = this.ctx.createGain();
    osc.type = 'sawtooth'; osc.frequency.value = freq;
    lp.type  = 'lowpass';  lp.frequency.value  = 1900; lp.Q.value = 3;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.17, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.88);
    osc.connect(lp); lp.connect(g);
    g.connect(this.reverb); g.connect(this.master);
    osc.start(t); osc.stop(t + dur);
  }

  _pad (t, dur) {
    [110, 130.81, 164.81, 220].forEach(freq => {
      const osc = this.ctx.createOscillator();
      osc.type  = 'sawtooth'; osc.frequency.value = freq;
      osc.detune.value = (Math.random()-0.5)*18;
      const lp  = this.ctx.createBiquadFilter();
      lp.type   = 'lowpass'; lp.frequency.value = 480;
      const g   = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.55);
      g.gain.setValueAtTime(0.065, t + dur - 0.5);
      g.gain.linearRampToValueAtTime(0, t + dur);
      osc.connect(lp); lp.connect(g);
      g.connect(this.reverb);
      osc.start(t); osc.stop(t + dur);
    });
  }

  _schedule () {
    while (this.scheduledTime < this.ctx.currentTime + 0.28) {
      const b = this.beat % 8, t = this.scheduledTime, bi = this.bi;

      // Kick
      if (b === 0 || b === 4) this._kick(t);
      if (b === 2 || b === 6) { this._kick(t); this._kick(t); } // double hit
      // Sub bass note on beat 0 & 4
      if (b === 0 || b === 4) {
        const f = this.BASS[this.bIdx++ % this.BASS.length];
        this._melody(t, f * 0.5, bi * 0.9);
      }
      // Snare
      if (b === 2 || b === 6) this._snare(t, 0.55);
      if (b === 3 || b === 7) this._snare(t + bi * 0.75, 0.12);
      // Hi-hats (every 8th note)
      this._hat(t, b % 2 === 0 ? 0.17 : 0.10);
      this._hat(t + bi * 0.5, 0.07);
      // Melody every beat
      this._melody(t, this.MELODY[this.mIdx++ % this.MELODY.length], bi * 0.82);
      // Pad chord every bar (8 beats)
      if (b === 0) this._pad(t, bi * 8);

      this.scheduledTime += bi;
      this.beat++;
    }
  }

  start () {
    this._init();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.isPlaying = true;
    this.beat = 0; this.mIdx = 0; this.bIdx = 0;
    this.scheduledTime = this.ctx.currentTime + 0.1;
    this._schedule();
    if (this.tid) clearInterval(this.tid);
    this.tid = setInterval(() => { if (this.isPlaying) this._schedule(); }, 50);
  }

  stop () {
    this.isPlaying = false;
    if (this.tid) { clearInterval(this.tid); this.tid = null; }
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
  }

  toggleMute () {
    this.isMuted = !this.isMuted;
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(this.isMuted ? 0 : 0.42, this.ctx.currentTime, 0.1);
    return this.isMuted;
  }
}

const battleMusic = new BattleMusic();

// ================================================================
// GAME STATE
// ================================================================
let worm = [], direction = 'RIGHT', directionQueue = [];
let food = { x:0, y:0 };
let extraFoods = [];   // Dead-worm food drops
let items  = [];
let bots   = [];
let score  = 0;
let highScore = parseInt(localStorage.getItem('wormArena_highScore')) || 0;
let isGameActive = false, isGameOver = false, lastTickTime = 0;

// Player buffs
let swiftEndTime = 0, hasShield = false;
let playerTrail  = [];     // last 5 head positions for afterimage

// Doppelganger
let playerHistory = [];
const DOPPEL_DELAY = 15;

// Camera
let camera = {
  x: MAP_WIDTH_PX  / 2 - canvas.width  / 2,
  y: MAP_HEIGHT_PX / 2 - canvas.height / 2
};

// Juice state
let cameraShake = { intensity:0, endTime:0 };
let killFlash   = { endTime:0 };
let particles   = [];

// ================================================================
// UI SYNC
// ================================================================
highScoreValEl.textContent = formatScore(highScore);
startBtn .addEventListener('click', startGame);
restartBtn.addEventListener('click', resetGame);
window.addEventListener('keydown', handleKeyDown);
if (muteBtn) muteBtn.addEventListener('click', doToggleMute);

function doToggleMute () {
  const m = battleMusic.toggleMute();
  if (muteBtn) muteBtn.textContent = m ? '🔇' : '🔊';
}

// ================================================================
// INPUT
// ================================================================
function handleKeyDown (e) {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.key))
    e.preventDefault();

  if (!isGameActive) {
    if (e.key === 'Enter' || e.key === ' ')
      isGameOver ? resetGame() : startGame();
    return;
  }

  if (e.key.toLowerCase() === 'm') { doToggleMute(); return; }

  let nd = null;
  switch (e.key.toLowerCase()) {
    case 'w': case 'arrowup':    nd = 'UP';    break;
    case 's': case 'arrowdown':  nd = 'DOWN';  break;
    case 'a': case 'arrowleft':  nd = 'LEFT';  break;
    case 'd': case 'arrowright': nd = 'RIGHT'; break;
  }
  if (!nd) return;

  const last = directionQueue.length ? directionQueue[directionQueue.length-1] : direction;
  const opp  = { UP:'DOWN',DOWN:'UP',LEFT:'RIGHT',RIGHT:'LEFT' };
  if (nd !== opp[last] && nd !== last && directionQueue.length < 2)
    directionQueue.push(nd);
}

// ================================================================
// GAME FLOW
// ================================================================
function startGame () {
  startOverlay.classList.add('hidden');
  isGameActive = true; isGameOver = false;
  initGame(); battleMusic.start();
  requestAnimationFrame(gameLoop);
}

function resetGame () {
  gameOverOverlay.classList.add('hidden');
  isGameActive = true; isGameOver = false;
  initGame(); battleMusic.start();
}

function initGame () {
  const cx = Math.floor(GRID_WIDTH/2), cy = Math.floor(GRID_HEIGHT/2);
  worm = [];
  for (let i = 0; i < 5; i++) worm.push({ x:cx-i, y:cy });

  direction = 'RIGHT'; directionQueue = []; score = 0;
  particles = []; items = []; extraFoods = [];
  playerHistory = []; playerTrail = [];
  swiftEndTime = 0; hasShield = false;
  cameraShake = { intensity:0, endTime:0 };
  killFlash   = { endTime:0 };
  scoreValEl.textContent = formatScore(score);

  bots = [
    mkBot('joker',       'Joker',       'JOKER',       'RIGHT','#e879f9','#4c1d95'),
    mkBot('pacemaker',   'Pacemaker',   'PACEMAKER',   'LEFT', '#34d399','#064e3b'),
    mkBot('assassin',    'Assassin',    'ASSASSIN',    'LEFT', '#f87171','#7f1d1d'),
    mkBot('doppelganger','Doppelganger','DOPPELGANGER','RIGHT','#a78bfa','#2e1065')
  ];

  const spawnPts = [{x:15,y:15,d:'RIGHT'},{x:85,y:15,d:'LEFT'},
                    {x:85,y:85,d:'LEFT' },{x:15,y:85,d:'RIGHT'}];
  bots.forEach((bot, i) => {
    const sp = spawnPts[i]; bot.direction = sp.d;
    bot.worm = [];
    for (let j = 0; j < 5; j++) {
      bot.worm.push(sp.d === 'RIGHT' ? {x:sp.x-j,y:sp.y} : {x:sp.x+j,y:sp.y});
    }
  });

  spawnFood(); spawnItems(); updateCamera();
}

function mkBot (id, name, type, dir, color, eyeColor) {
  return { id, name, type, direction:dir, color, eyeColor,
           worm:[], isAlive:true, swiftEndTime:0, hasShield:false, trail:[] };
}

function gameOver () {
  isGameActive = false; isGameOver = true;
  battleMusic.stop();
  if (score > highScore) {
    highScore = score;
    localStorage.setItem('wormArena_highScore', highScore);
    highScoreValEl.textContent = formatScore(highScore);
  }
  finalScoreValEl.textContent = score;
  gameOverOverlay.classList.remove('hidden');
}

// ================================================================
// CAMERA
// ================================================================
function updateCamera () {
  if (!worm.length) return;
  const hx = worm[0].x * TILE_SIZE + TILE_SIZE/2;
  const hy = worm[0].y * TILE_SIZE + TILE_SIZE/2;
  camera.x = clamp(hx - canvas.width /2, 0, MAP_WIDTH_PX  - canvas.width);
  camera.y = clamp(hy - canvas.height/2, 0, MAP_HEIGHT_PX - canvas.height);
}

function triggerShake (intensity, ms) {
  cameraShake.intensity = intensity;
  cameraShake.endTime   = Date.now() + ms;
}
function triggerKillFlash () { killFlash.endTime = Date.now() + 180; }

// ================================================================
// SPAWN
// ================================================================
function spawnFood () {
  for (let a = 0; a < 1000; a++) {
    const rx = rndInt(GRID_WIDTH), ry = rndInt(GRID_HEIGHT);
    if (!anyCellOccupied(rx,ry) && !extraFoods.some(f=>f.x===rx&&f.y===ry)) {
      food = {x:rx,y:ry}; return;
    }
  }
  food = {x:-1,y:-1};
}

function spawnItems () {
  const types = Object.keys(ITEM_TYPES);
  let guard = 0;
  while (items.length < 4 && guard++ < 20) {
    const type = types[rndInt(types.length)];
    for (let a = 0; a < 120; a++) {
      const rx = rndInt(GRID_WIDTH), ry = rndInt(GRID_HEIGHT);
      const bad = anyCellOccupied(rx,ry)
               || (food.x===rx&&food.y===ry)
               || items.some(it=>it.x===rx&&it.y===ry)
               || extraFoods.some(ef=>ef.x===rx&&ef.y===ry);
      if (!bad) { items.push({x:rx,y:ry,type}); break; }
    }
  }
}

// ================================================================
// HELPERS
// ================================================================
function formatScore (n)  { return n.toString().padStart(4,'0'); }
function rndInt (n)       { return Math.floor(Math.random()*n); }
function clamp  (v,lo,hi) { return Math.max(lo, Math.min(hi,v)); }

const OPP = {UP:'DOWN',DOWN:'UP',LEFT:'RIGHT',RIGHT:'LEFT'};
function opp (d) { return OPP[d]||''; }

function step (pos, dir) {
  if (dir==='UP')    return {x:pos.x,  y:pos.y-1};
  if (dir==='DOWN')  return {x:pos.x,  y:pos.y+1};
  if (dir==='LEFT')  return {x:pos.x-1,y:pos.y};
  if (dir==='RIGHT') return {x:pos.x+1,y:pos.y};
  return {x:pos.x,y:pos.y};
}

function vec (dir) {
  if (dir==='UP')    return {x: 0,y:-1};
  if (dir==='DOWN')  return {x: 0,y: 1};
  if (dir==='LEFT')  return {x:-1,y: 0};
  if (dir==='RIGHT') return {x: 1,y: 0};
  return {x:0,y:0};
}

function anyCellOccupied (x, y) {
  if (x<0||x>=GRID_WIDTH||y<0||y>=GRID_HEIGHT) return true;
  if (worm.some(s=>s.x===x&&s.y===y)) return true;
  for (const bot of bots)
    if (bot.isAlive && bot.worm.some(s=>s.x===x&&s.y===y)) return true;
  return false;
}

// ================================================================
// PARTICLES
// ================================================================
function burst (x, y, color, count=15, speed=5) {
  const px = x*TILE_SIZE+TILE_SIZE/2, py = y*TILE_SIZE+TILE_SIZE/2;
  const cols = color ? [color] : ['#ec4899','#06b6d4','#8b5cf6'];
  for (let i=0;i<count;i++) {
    particles.push({
      x:px,y:py,
      vx:(Math.random()-.5)*speed, vy:(Math.random()-.5)*speed,
      radius:Math.random()*3+1.2,
      color:cols[rndInt(cols.length)],
      alpha:1, decay:Math.random()*.04+.02
    });
  }
}

function deathBurst (x, y, color) {
  const px = x*TILE_SIZE+TILE_SIZE/2, py = y*TILE_SIZE+TILE_SIZE/2;
  for (let i=0;i<8;i++) {
    const a = (Math.PI*2/8)*i, spd = 2.5+Math.random()*3;
    particles.push({
      x:px,y:py,
      vx:Math.cos(a)*spd, vy:Math.sin(a)*spd,
      radius:Math.random()*4+2, color,
      alpha:1, decay:.022
    });
  }
}

function tickParticles () {
  for (let i=particles.length-1;i>=0;i--) {
    const p=particles[i]; p.x+=p.vx; p.y+=p.vy; p.alpha-=p.decay;
    if (p.alpha<=0) particles.splice(i,1);
  }
}

// ================================================================
// ITEM EFFECTS  (null botEntity = player)
// ================================================================
function applyItemEffect (type, botEntity) {
  const tw = botEntity ? botEntity.worm : worm;

  switch (type) {
    case 'GOLDEN_APPLE': {
      const tail = tw[tw.length-1], len = tw.length;
      for (let i=0;i<len;i++) tw.push({x:tail.x,y:tail.y});
      if (!botEntity) { score+=50; scoreValEl.textContent=formatScore(score); }
      break;
    }
    case 'POISON_APPLE': {
      const tgt = Math.max(2, Math.floor(tw.length/2));
      tw.splice(tgt);
      if (!botEntity) { score=Math.max(0,score-20); scoreValEl.textContent=formatScore(score); }
      break;
    }
    case 'SWIFT_BOOTS':
      if (botEntity) botEntity.swiftEndTime = Date.now()+5000;
      else           swiftEndTime           = Date.now()+5000;
      break;
    case 'TURTLE_SHELL':
      if (botEntity) botEntity.hasShield = true;
      else           hasShield           = true;
      break;
  }
}

// ================================================================
// A* PATHFINDING
// ================================================================
function astar (start, target) {
  const key = p => `${p.x},${p.y}`;
  const closed = new Set(), open = [];
  open.push({x:start.x,y:start.y,g:0,
             h:Math.abs(start.x-target.x)+Math.abs(start.y-target.y),
             f:Math.abs(start.x-target.x)+Math.abs(start.y-target.y),
             parent:null});
  let nc = 0;
  while (open.length && nc<400) {
    open.sort((a,b)=>a.f-b.f);
    const cur = open.shift(); nc++;
    if (cur.x===target.x && cur.y===target.y) {
      const path=[]; let c=cur;
      while (c.parent) { path.push({x:c.x,y:c.y}); c=c.parent; }
      return path.reverse();
    }
    closed.add(key(cur));
    for (const nb of [{x:cur.x,y:cur.y-1},{x:cur.x,y:cur.y+1},
                      {x:cur.x-1,y:cur.y},{x:cur.x+1,y:cur.y}]) {
      const isTgt = nb.x===target.x&&nb.y===target.y;
      if (anyCellOccupied(nb.x,nb.y)&&!isTgt) continue;
      if (closed.has(key(nb))) continue;
      const g=cur.g+1, h=Math.abs(nb.x-target.x)+Math.abs(nb.y-target.y);
      const ex = open.find(n=>n.x===nb.x&&n.y===nb.y);
      if (ex) { if (g<ex.g){ex.g=g;ex.f=g+h;ex.parent=cur;} }
      else open.push({x:nb.x,y:nb.y,g,h,f:g+h,parent:cur});
    }
  }
  return null;
}

// ================================================================
// BOT AI BRAINS
// ================================================================
function botDecide (bot) {
  const head = bot.worm[0];
  const dirs = ['UP','DOWN','LEFT','RIGHT'];
  const safe = d => { const n=step(head,d); return !anyCellOccupied(n.x,n.y); };
  const fallback = () => {
    const choices = dirs.filter(d=>d!==opp(bot.direction)&&safe(d));
    return choices.length ? choices[rndInt(choices.length)] : bot.direction;
  };

  if (bot.type === 'JOKER') {
    if (Math.random()<.15) {
      const ch=dirs.filter(d=>d!==opp(bot.direction));
      bot.direction = ch[rndInt(ch.length)];
    }
    if (!safe(bot.direction)) bot.direction = fallback();

  } else if (bot.type === 'PACEMAKER') {
    const targets = [food,...items,...extraFoods].filter(t=>t.x!==-1);
    if (!targets.length) { if (!safe(bot.direction)) bot.direction=fallback(); return; }
    const closest = targets.reduce((best,t)=>{
      const d=Math.abs(t.x-head.x)+Math.abs(t.y-head.y);
      return d<best.d ? {t,d} : best;
    },{t:null,d:Infinity}).t;
    if (closest) {
      const dx=closest.x-head.x, dy=closest.y-head.y;
      const pref=[];
      if (dx>0&&bot.direction!=='LEFT')  pref.push('RIGHT');
      else if (dx<0&&bot.direction!=='RIGHT') pref.push('LEFT');
      if (dy>0&&bot.direction!=='UP')   pref.push('DOWN');
      else if (dy<0&&bot.direction!=='DOWN')  pref.push('UP');
      let chosen=null;
      for (const d of pref) if (safe(d)){chosen=d;break;}
      bot.direction = chosen||fallback();
    }

  } else if (bot.type === 'ASSASSIN') {
    const path=astar(head,worm[0]);
    let chosen=null;
    if (path&&path.length) {
      const nx=path[0];
      if (nx.x>head.x)      chosen='RIGHT';
      else if (nx.x<head.x) chosen='LEFT';
      else if (nx.y>head.y) chosen='DOWN';
      else if (nx.y<head.y) chosen='UP';
    }
    if (!chosen||!safe(chosen)) {
      const dx=worm[0].x-head.x, dy=worm[0].y-head.y;
      const pref = Math.abs(dx)>Math.abs(dy)
        ? (dx>0?['RIGHT','DOWN','UP','LEFT']:['LEFT','DOWN','UP','RIGHT'])
        : (dy>0?['DOWN','RIGHT','LEFT','UP']:['UP','RIGHT','LEFT','DOWN']);
      for (const d of pref) if (d!==opp(bot.direction)&&safe(d)){chosen=d;break;}
    }
    bot.direction = chosen||fallback();
  }
  // DOPPELGANGER decided in update()
}

// ================================================================
// BOT DEATH — ALL body → extraFoods
// ================================================================
function killBot (bot, killerWorm) {
  bot.isAlive = false;
  bot.worm.forEach(seg => {
    if (!extraFoods.some(f=>f.x===seg.x&&f.y===seg.y))
      extraFoods.push({x:seg.x,y:seg.y});
    deathBurst(seg.x, seg.y, bot.color);
  });
  triggerShake(7, 300);
  triggerKillFlash();
  // Kill bonus if player's body killed this bot
  if (killerWorm === worm) {
    score += 100;
    scoreValEl.textContent = formatScore(score);
  }
}

// ================================================================
// UPDATE (LOGIC TICK)
// ================================================================
function update () {
  if (!isGameActive||isGameOver) return;

  // --- AI decisions ---
  bots.forEach(bot=>{ if(bot.isAlive&&bot.type!=='DOPPELGANGER') botDecide(bot); });

  // --- Record player head history (Doppelganger) ---
  playerHistory.push({x:worm[0].x,y:worm[0].y});
  if (playerHistory.length>400) playerHistory.shift();

  // --- Player trail (afterimage) ---
  playerTrail.push({x:worm[0].x,y:worm[0].y});
  if (playerTrail.length>5) playerTrail.shift();

  // --- Bot trails ---
  bots.forEach(bot=>{
    if (!bot.isAlive) return;
    bot.trail.push({x:bot.worm[0].x,y:bot.worm[0].y});
    if (bot.trail.length>5) bot.trail.shift();
  });

  // --- Process player direction queue ---
  if (directionQueue.length) direction = directionQueue.shift();

  // --- Compute all next heads ---
  let newPHead = step(worm[0], direction);

  const botNextHeads = {};
  bots.forEach(bot=>{
    if (!bot.isAlive) return;
    if (bot.type==='DOPPELGANGER') {
      if (playerHistory.length>DOPPEL_DELAY) {
        const coord = playerHistory[playerHistory.length-1-DOPPEL_DELAY];
        botNextHeads[bot.id] = {x:coord.x,y:coord.y};
        const bh=bot.worm[0];
        if      (coord.x>bh.x) bot.direction='RIGHT';
        else if (coord.x<bh.x) bot.direction='LEFT';
        else if (coord.y>bh.y) bot.direction='DOWN';
        else if (coord.y<bh.y) bot.direction='UP';
      } else { botNextHeads[bot.id]=null; }
    } else {
      botNextHeads[bot.id]=step(bot.worm[0], bot.direction);
    }
  });

  // --- Player collision ---
  let playerDead=false;
  const pWall = (newPHead.x<0||newPHead.x>=GRID_WIDTH||newPHead.y<0||newPHead.y>=GRID_HEIGHT);
  if (pWall) {
    if (hasShield) {
      hasShield=false;
      newPHead={x:(newPHead.x+GRID_WIDTH)%GRID_WIDTH,y:(newPHead.y+GRID_HEIGHT)%GRID_HEIGHT};
      burst(worm[0].x,worm[0].y,'#10b981',10,4);
      triggerShake(4,200);
    } else { playerDead=true; }
  }
  if (!playerDead) {
    const selfHit = worm.some(s=>s.x===newPHead.x&&s.y===newPHead.y);
    let botHit=false;
    for (const bot of bots) {
      if (!bot.isAlive) continue;
      if (bot.worm.some(s=>s.x===newPHead.x&&s.y===newPHead.y)){botHit=true;break;}
    }
    if (selfHit||botHit) {
      if (hasShield) {
        hasShield=false;
        burst(newPHead.x,newPHead.y,'#10b981',10,4);
        triggerShake(4,200);
      } else { playerDead=true; }
    }
  }
  if (playerDead) { gameOver(); return; }

  // --- Bot collision & death ---
  const deadBots=[];
  bots.forEach(bot=>{
    if (!bot.isAlive) return;
    let nh=botNextHeads[bot.id];
    if (!nh) return;

    let dead=false;

    // Wall
    if (nh.x<0||nh.x>=GRID_WIDTH||nh.y<0||nh.y>=GRID_HEIGHT) {
      if (bot.hasShield) {
        bot.hasShield=false;
        botNextHeads[bot.id]={x:(nh.x+GRID_WIDTH)%GRID_WIDTH,y:(nh.y+GRID_HEIGHT)%GRID_HEIGHT};
        nh=botNextHeads[bot.id];
        triggerShake(2,100);
      } else dead=true;
    }
    if (!dead) {
      // Self
      if (bot.worm.some(s=>s.x===nh.x&&s.y===nh.y)) {
        if (bot.hasShield){bot.hasShield=false;} else dead=true;
      }
    }
    // Player body — player scores kill bonus
    let killedByPlayer=false;
    if (!dead && worm.some(s=>s.x===nh.x&&s.y===nh.y)) {
      if (bot.hasShield){bot.hasShield=false;}
      else { dead=true; killedByPlayer=true; }
    }
    // Other bots bodies
    if (!dead) {
      for (const o of bots) {
        if (o.id===bot.id||!o.isAlive) continue;
        if (o.worm.some(s=>s.x===nh.x&&s.y===nh.y)) {
          if (bot.hasShield){bot.hasShield=false;break;}
          else {dead=true;break;}
        }
      }
    }
    if (dead) deadBots.push({bot, killedByPlayer});
  });

  deadBots.forEach(({bot,killedByPlayer})=>killBot(bot, killedByPlayer?worm:null));

  // --- Move player ---
  worm.unshift(newPHead);
  let grew=false;

  // extraFood
  for (let i=extraFoods.length-1;i>=0;i--) {
    const ef=extraFoods[i];
    if (newPHead.x===ef.x&&newPHead.y===ef.y) {
      score+=5; scoreValEl.textContent=formatScore(score);
      burst(ef.x,ef.y,'#fbbf24',8,3);
      extraFoods.splice(i,1);
      grew=true; triggerShake(2,60); break;
    }
  }
  if (!grew) {
    // main food
    if (newPHead.x===food.x&&newPHead.y===food.y) {
      score+=10; scoreValEl.textContent=formatScore(score);
      burst(food.x,food.y,null); triggerShake(2,80);
      spawnFood(); grew=true;
    } else {
      // item
      for (let i=items.length-1;i>=0;i--) {
        if (newPHead.x===items[i].x&&newPHead.y===items[i].y) {
          applyItemEffect(items[i].type,null);
          burst(items[i].x,items[i].y,ITEM_TYPES[items[i].type].color);
          items.splice(i,1); spawnItems();
          grew=true; break;
        }
      }
    }
    if (!grew) worm.pop();
  }

  // Speed spark trail
  if (Date.now()<swiftEndTime && Math.random()<.45) {
    const v=vec(direction);
    const hpx=worm[0].x*TILE_SIZE+TILE_SIZE/2, hpy=worm[0].y*TILE_SIZE+TILE_SIZE/2;
    particles.push({
      x:hpx-v.x*(TILE_SIZE/2), y:hpy-v.y*(TILE_SIZE/2),
      vx:-v.x*2.5+(Math.random()-.5)*1.5, vy:-v.y*2.5+(Math.random()-.5)*1.5,
      radius:Math.random()*2+.8, color:'#f59e0b', alpha:.9, decay:.04
    });
  }

  // --- Move bots ---
  bots.forEach(bot=>{
    if (!bot.isAlive) return;
    const nh=botNextHeads[bot.id]; if(!nh) return;
    bot.worm.unshift(nh);

    // Bot eats extraFood
    let botGrew=false;
    for (let i=extraFoods.length-1;i>=0;i--) {
      const ef=extraFoods[i];
      if (nh.x===ef.x&&nh.y===ef.y) { extraFoods.splice(i,1); botGrew=true; break; }
    }
    if (botGrew) return;

    // Bot eats main food
    if (nh.x===food.x&&nh.y===food.y) {
      burst(food.x,food.y,bot.color,6); spawnFood(); return; // grows
    }

    // Bot eats item (unified effect)
    let ateItem=false;
    for (let i=items.length-1;i>=0;i--) {
      const it=items[i];
      if (nh.x===it.x&&nh.y===it.y) {
        applyItemEffect(it.type, bot);             // unified!
        burst(it.x,it.y,ITEM_TYPES[it.type].color,8);
        items.splice(i,1); spawnItems();
        ateItem=true; break;
      }
    }
    if (!ateItem) bot.worm.pop();

    // Bot speed spark
    if (Date.now()<(bot.swiftEndTime||0) && Math.random()<.35) {
      const bv=vec(bot.direction);
      const bpx=bot.worm[0].x*TILE_SIZE+TILE_SIZE/2, bpy=bot.worm[0].y*TILE_SIZE+TILE_SIZE/2;
      particles.push({
        x:bpx-bv.x*(TILE_SIZE/2), y:bpy-bv.y*(TILE_SIZE/2),
        vx:-bv.x*2+(Math.random()-.5)*1.2, vy:-bv.y*2+(Math.random()-.5)*1.2,
        radius:Math.random()*1.8+.6, color:bot.color, alpha:.75, decay:.05
      });
    }
  });
}

// ================================================================
// DRAW
// ================================================================
function draw () {
  ctx.fillStyle='#07050f';
  ctx.fillRect(0,0,canvas.width,canvas.height);

  // Camera shake offset
  let sx=0,sy=0;
  if (Date.now()<cameraShake.endTime) {
    const p=(cameraShake.endTime-Date.now())/300;
    sx=(Math.random()-.5)*cameraShake.intensity*p;
    sy=(Math.random()-.5)*cameraShake.intensity*p;
  }

  ctx.save();
  ctx.translate(-camera.x+sx, -camera.y+sy);

  // Background grid
  ctx.strokeStyle='rgba(139,92,246,.04)'; ctx.lineWidth=1;
  for(let x=0;x<=MAP_WIDTH_PX;x+=TILE_SIZE){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,MAP_HEIGHT_PX);ctx.stroke();}
  for(let y=0;y<=MAP_HEIGHT_PX;y+=TILE_SIZE){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(MAP_WIDTH_PX,y);ctx.stroke();}

  // Arena boundary
  ctx.save();
  ctx.shadowBlur=18; ctx.shadowColor='#ec4899';
  ctx.strokeStyle='#ec4899'; ctx.lineWidth=4;
  ctx.strokeRect(0,0,MAP_WIDTH_PX,MAP_HEIGHT_PX);
  ctx.restore();

  // Particles
  tickParticles();
  particles.forEach(p=>{
    ctx.save(); ctx.globalAlpha=p.alpha; ctx.fillStyle=p.color;
    ctx.beginPath(); ctx.arc(p.x,p.y,p.radius,0,Math.PI*2); ctx.fill();
    ctx.restore();
  });

  // Extra food (golden drops)
  extraFoods.forEach(ef=>{
    const px=ef.x*TILE_SIZE+TILE_SIZE/2, py=ef.y*TILE_SIZE+TILE_SIZE/2;
    const pulse=Math.sin(Date.now()/200+ef.x+ef.y)*.15+.85;
    ctx.save();
    ctx.shadowBlur=8; ctx.shadowColor='#fbbf24';
    ctx.fillStyle='#fbbf24';
    ctx.beginPath(); ctx.arc(px,py,(TILE_SIZE/2.8)*pulse,0,Math.PI*2); ctx.fill();
    ctx.restore();
  });

  // Main food
  if (food.x!==-1) {
    const pulse=Math.sin(Date.now()/150)*.15+.85;
    ctx.save();
    ctx.shadowBlur=15; ctx.shadowColor='#ec4899'; ctx.fillStyle='#ec4899';
    ctx.beginPath(); ctx.arc(food.x*TILE_SIZE+TILE_SIZE/2, food.y*TILE_SIZE+TILE_SIZE/2,
                             (TILE_SIZE/2)*pulse,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }

  // Special items
  drawAllItems();

  // Bot speed afterimage trails
  bots.forEach(bot=>{
    if (!bot.isAlive||Date.now()>=(bot.swiftEndTime||0)) return;
    bot.trail.forEach((pos,i)=>{
      ctx.save(); ctx.globalAlpha=(i/bot.trail.length)*.22; ctx.fillStyle=bot.color;
      ctx.beginPath(); ctx.arc(pos.x*TILE_SIZE+TILE_SIZE/2,pos.y*TILE_SIZE+TILE_SIZE/2,TILE_SIZE/2-2,0,Math.PI*2);
      ctx.fill(); ctx.restore();
    });
  });

  // Player speed afterimage trail
  const playerSwift = Date.now()<swiftEndTime;
  if (playerSwift) {
    playerTrail.forEach((pos,i)=>{
      ctx.save(); ctx.globalAlpha=(i/playerTrail.length)*.28;
      ctx.fillStyle='#06b6d4'; ctx.shadowBlur=6; ctx.shadowColor='#f59e0b';
      ctx.beginPath(); ctx.arc(pos.x*TILE_SIZE+TILE_SIZE/2,pos.y*TILE_SIZE+TILE_SIZE/2,TILE_SIZE/2-1,0,Math.PI*2);
      ctx.fill(); ctx.restore();
    });
  }

  // Draw bots
  bots.forEach(bot=>{
    if (!bot.isAlive) return;
    drawWorm(bot.worm, bot.direction, bot.color, bot.eyeColor,
             Date.now()<(bot.swiftEndTime||0), bot.hasShield);
  });

  // Draw player (on top)
  drawWorm(worm, direction, '#06b6d4', '#07050f', playerSwift, hasShield);

  ctx.restore();

  // Kill flash (screen-space)
  if (Date.now()<killFlash.endTime) {
    const p=(killFlash.endTime-Date.now())/180;
    ctx.fillStyle=`rgba(255,60,60,${p*.22})`;
    ctx.fillRect(0,0,canvas.width,canvas.height);
  }

  // HUD
  if (isGameActive&&worm.length) { drawMinimap(); drawBuffHUD(); }
}

// ================================================================
// DRAW HELPERS
// ================================================================
function drawWorm (wormArr, dir, headCol, eyeCol, isSwift, hasShieldOn) {
  if (!wormArr.length) return;
  wormArr.forEach((seg,idx)=>{
    const x=seg.x*TILE_SIZE, y=seg.y*TILE_SIZE;
    ctx.save();
    if (idx===0) {
      ctx.shadowBlur=12; ctx.shadowColor=headCol; ctx.fillStyle=headCol;
      rrect(ctx,x+1,y+1,TILE_SIZE-2,TILE_SIZE-2,6); ctx.fill();
      ctx.shadowBlur=0; ctx.fillStyle=eyeCol;
      let lx,ly,rx2,ry;
      switch(dir){
        case'RIGHT':lx=x+14;ly=y+5; rx2=x+14;ry=y+15;break;
        case'LEFT': lx=x+6; ly=y+5; rx2=x+6; ry=y+15;break;
        case'UP':   lx=x+5; ly=y+6; rx2=x+15;ry=y+6; break;
        default:    lx=x+5; ly=y+14;rx2=x+15;ry=y+14;
      }
      ctx.beginPath();
      ctx.arc(lx,ly,3,0,Math.PI*2); ctx.arc(rx2,ry,3,0,Math.PI*2);
      ctx.fill();
    } else {
      const ratio=idx/wormArr.length;
      ctx.fillStyle=lerpColor(headCol,'#120825',ratio);
      if (isSwift){ctx.shadowBlur=5;ctx.shadowColor='#f59e0b';}
      const pad=Math.min(1+idx*.2, TILE_SIZE/2-2);
      const sz=TILE_SIZE-pad*2;
      if (sz>2){rrect(ctx,x+pad,y+pad,sz,sz,Math.max(2,6-idx*.3));ctx.fill();}
    }
    ctx.restore();
  });
  if (hasShieldOn) {
    const hx=wormArr[0].x*TILE_SIZE+TILE_SIZE/2, hy=wormArr[0].y*TILE_SIZE+TILE_SIZE/2;
    ctx.save();
    ctx.strokeStyle='rgba(16,185,129,.75)'; ctx.lineWidth=2.5;
    ctx.shadowBlur=14; ctx.shadowColor='#10b981';
    const r=TILE_SIZE*1.25+Math.sin(Date.now()/100)*1.5;
    ctx.beginPath(); ctx.arc(hx,hy,r,0,Math.PI*2); ctx.stroke();
    ctx.fillStyle='rgba(16,185,129,.06)'; ctx.fill();
    ctx.restore();
  }
}

function drawAllItems () {
  items.forEach(item=>{
    const ti=ITEM_TYPES[item.type];
    const ix=item.x*TILE_SIZE+TILE_SIZE/2, iy=item.y*TILE_SIZE+TILE_SIZE/2;
    const r=(TILE_SIZE/2.2)*(Math.sin(Date.now()/150)*.15+.85);
    ctx.save();
    ctx.shadowBlur=15; ctx.shadowColor=ti.glow; ctx.fillStyle=ti.color;
    if (item.type==='GOLDEN_APPLE'||item.type==='POISON_APPLE') {
      ctx.beginPath(); ctx.arc(ix,iy,r,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle=item.type==='GOLDEN_APPLE'?'#a16207':'#22c55e'; ctx.lineWidth=1.5;
      ctx.beginPath();
      const sx=item.type==='GOLDEN_APPLE'?3:-3;
      ctx.moveTo(ix,iy-r); ctx.quadraticCurveTo(ix+sx,iy-r-4,ix+sx*1.7,iy-r-2);
      ctx.stroke();
    } else if (item.type==='SWIFT_BOOTS') {
      ctx.beginPath(); ctx.moveTo(ix,iy-r); ctx.lineTo(ix+r,iy+r);
      ctx.lineTo(ix,iy+r/2); ctx.lineTo(ix-r,iy+r); ctx.closePath(); ctx.fill();
    } else { // TURTLE_SHELL
      ctx.beginPath();
      for(let k=0;k<6;k++){const a=(Math.PI/3)*k;const hx2=ix+Math.cos(a)*r;const hy2=iy+Math.sin(a)*r;k?ctx.lineTo(hx2,hy2):ctx.moveTo(hx2,hy2);}
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  });
}

function drawBuffHUD () {
  const rem=swiftEndTime-Date.now(); let dy=20;
  ctx.save();
  if (rem>0) {
    const bw=140,bh=8,bx=20,by=dy+16;
    ctx.font='bold 11px Orbitron,sans-serif'; ctx.fillStyle='#f59e0b';
    ctx.fillText(`SPEED: ${(rem/1000).toFixed(1)}s`,bx,dy+11);
    ctx.fillStyle='rgba(255,255,255,.1)'; rrect(ctx,bx,by,bw,bh,4); ctx.fill();
    ctx.fillStyle='#f59e0b'; ctx.shadowBlur=10; ctx.shadowColor='rgba(245,158,11,.8)';
    rrect(ctx,bx,by,(rem/5000)*bw,bh,4); ctx.fill();
    dy+=42;
  }
  if (hasShield) {
    ctx.fillStyle='#10b981'; ctx.font='bold 11px Orbitron,sans-serif';
    ctx.shadowBlur=8; ctx.shadowColor='rgba(16,185,129,.6)';
    ctx.fillText('SHIELD: ACTIVE',20,dy+12);
    ctx.beginPath(); ctx.arc(128,dy+8,4.5,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

function drawMinimap () {
  const SZ=130, mx=canvas.width-SZ-20, my=20;
  ctx.save();
  ctx.fillStyle='rgba(20,16,38,.75)'; ctx.strokeStyle='rgba(139,92,246,.4)'; ctx.lineWidth=2;
  ctx.shadowBlur=10; ctx.shadowColor='rgba(139,92,246,.3)';
  rrect(ctx,mx,my,SZ,SZ,8); ctx.fill(); ctx.stroke(); ctx.shadowBlur=0;

  const mp=(x,y)=>({px:mx+(x/GRID_WIDTH)*SZ, py:my+(y/GRID_HEIGHT)*SZ});

  // Player
  ctx.fillStyle='#06b6d4';
  worm.forEach((s,i)=>{const{px,py}=mp(s.x,s.y); ctx.beginPath(); ctx.arc(px,py,i?2:3.5,0,Math.PI*2); ctx.fill();});

  // Bots
  bots.forEach(bot=>{
    if(!bot.isAlive)return;
    ctx.fillStyle=bot.color;
    bot.worm.forEach((s,i)=>{const{px,py}=mp(s.x,s.y); ctx.beginPath(); ctx.arc(px,py,i?1.5:3,0,Math.PI*2); ctx.fill();});
  });

  // Items
  items.forEach(it=>{ctx.fillStyle=ITEM_TYPES[it.type].color; const{px,py}=mp(it.x,it.y); ctx.beginPath();ctx.arc(px,py,1.8,0,Math.PI*2);ctx.fill();});

  // Extra food
  ctx.fillStyle='#fbbf24';
  extraFoods.forEach(ef=>{const{px,py}=mp(ef.x,ef.y); ctx.beginPath();ctx.arc(px,py,1.5,0,Math.PI*2);ctx.fill();});

  // Main food
  if(food.x!==-1){
    const{px,py}=mp(food.x,food.y); const r=Math.sin(Date.now()/120)*.6+2.2;
    ctx.fillStyle='#ec4899'; ctx.beginPath(); ctx.arc(px,py,r,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

function rrect (ctx,x,y,w,h,r) {
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.lineTo(x+w-r,y); ctx.quadraticCurveTo(x+w,y,x+w,y+r);
  ctx.lineTo(x+w,y+h-r); ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  ctx.lineTo(x+r,y+h); ctx.quadraticCurveTo(x,y+h,x,y+h-r);
  ctx.lineTo(x,y+r); ctx.quadraticCurveTo(x,y,x+r,y);
  ctx.closePath();
}

function lerpColor (hex1, hex2, t) {
  const p=h=>{ const s=h.replace('#',''); return [parseInt(s.slice(0,2),16),parseInt(s.slice(2,4),16),parseInt(s.slice(4,6),16)]; };
  const [r1,g1,b1]=p(hex1), [r2,g2,b2]=p(hex2);
  return `rgb(${Math.floor(r1+(r2-r1)*t)},${Math.floor(g1+(g2-g1)*t)},${Math.floor(b1+(b2-b1)*t)})`;
}

// ================================================================
// GAME LOOP
// ================================================================
function gameLoop (ts) {
  if (!lastTickTime) lastTickTime=ts;
  const elapsed=ts-lastTickTime;
  const anySwift = Date.now()<swiftEndTime || bots.some(b=>b.isAlive&&Date.now()<(b.swiftEndTime||0));
  const spd = anySwift ? GAME_SPEED/1.5 : GAME_SPEED;

  if (isGameActive&&!isGameOver&&elapsed>=spd) {
    update(); updateCamera();
    lastTickTime=ts-(elapsed%spd);
  }
  draw();
  requestAnimationFrame(gameLoop);
}

draw();

// ================================================================
// MOBILE — Canvas Auto-Resize
// ================================================================
function resizeCanvas () {
  const wrapper = document.getElementById('canvasWrapper');
  if (!wrapper) return;
  const w = wrapper.clientWidth;
  const h = wrapper.clientHeight;
  if (w > 0 && h > 0) {
    canvas.width  = w;
    canvas.height = h;
  }
  if (worm.length > 0) updateCamera();
}

// Use ResizeObserver for instant response (no delay vs window resize)
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => { resizeCanvas(); if (!isGameActive) draw(); });
  ro.observe(document.getElementById('canvasWrapper'));
} else {
  window.addEventListener('resize', () => { resizeCanvas(); if (!isGameActive) draw(); });
}
resizeCanvas();

// ================================================================
// MOBILE — Helper: push direction (shared by keyboard, swipe, D-pad)
// ================================================================
function pushDir (dir) {
  if (!isGameActive || isGameOver) return;
  const last = directionQueue.length ? directionQueue[directionQueue.length - 1] : direction;
  if (dir !== OPP[last] && dir !== last && directionQueue.length < 2)
    directionQueue.push(dir);
}

// ================================================================
// MOBILE — Swipe Detection on Canvas
// ================================================================
let _tx = 0, _ty = 0;
canvas.addEventListener('touchstart', e => {
  _tx = e.touches[0].clientX;
  _ty = e.touches[0].clientY;
  // Start game on tap if on start screen
  if (!isGameActive && !isGameOver) startGame();
}, { passive: true });

canvas.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - _tx;
  const dy = e.changedTouches[0].clientY - _ty;
  const MIN_SWIPE = 22; // px threshold
  if (Math.abs(dx) < MIN_SWIPE && Math.abs(dy) < MIN_SWIPE) return; // tap, not swipe
  const dir = Math.abs(dx) > Math.abs(dy)
    ? (dx > 0 ? 'RIGHT' : 'LEFT')
    : (dy > 0 ? 'DOWN'  : 'UP');
  pushDir(dir);
}, { passive: true });

// ================================================================
// MOBILE — D-Pad Joystick Buttons
// ================================================================
function _joyActivate (e, btn) {
  e.preventDefault();
  const dir = btn.dataset.dir;
  if (!dir) return;
  pushDir(dir);
  // Visual press feedback
  btn.classList.add('pressed');
  setTimeout(() => btn.classList.remove('pressed'), 140);
  // Start game on first joystick tap
  if (!isGameActive && !isGameOver) startGame();
}

document.querySelectorAll('.joy-btn').forEach(btn => {
  btn.addEventListener('touchstart', e => _joyActivate(e, btn), { passive: false });
  btn.addEventListener('mousedown',  e => _joyActivate(e, btn));
});

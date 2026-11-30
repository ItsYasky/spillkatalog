// ============================================================================
// Headless test av løpsøyeblikkene (GRAND PRIX «pakke 1») i vintage_f1.html.
//
//   osascript -l JavaScript tester/test_lopsoyeblikk.js
//   osascript -l JavaScript tester/test_lopsoyeblikk.js --html /tmp/annen.html
//
// Steg A — startlysene: at lampene tennes én og én i riktig tempo, at pausen
// etter femte lampe ligger i 0,2–3,0 s og faktisk VARIERER, at den trekkes
// uten å røre Math.random (AI-simuleringen sår den og krever bit-identiske
// løp), at pausemenyen fryser sekvensen, og at fargene holder ≥3:1.
//
// Tegningen kjøres ikke her (ctx er en no-op-stub); den er bevist med
// skjermbilder og fps-måling i Chrome, se CLAUDE.md.
// ============================================================================
ObjC.import('Foundation');

function readFile(path){
  const data = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
  if(data === null) throw new Error('Kunne ikke lese filen: ' + path + ' (kjør testen fra spillkatalog-mappen)');
  return ObjC.unwrap(data);
}
function extractScript(html){
  const open = html.indexOf('<script>');
  const close = html.lastIndexOf('</script>');
  if(open < 0 || close < open) throw new Error('Fant ikke <script>-blokken i HTML-filen.');
  return html.slice(open + '<script>'.length, close);
}

function makeCtxStub(canvas){
  const target = { canvas: canvas };
  const proxy = new Proxy(target, {
    get: function(obj, key){
      if(key in obj) return obj[key];
      const noop = function(){ return proxy; };
      obj[key] = noop;
      return noop;
    },
    set: function(obj, key, val){ obj[key] = val; return true; }
  });
  return proxy;
}
function makeCanvasStub(){
  const c = { width: 0, height: 0 };
  c.getContext = function(){ if(!c._ctx) c._ctx = makeCtxStub(c); return c._ctx; };
  return c;
}
function makeStorage(){
  const mem = {};
  return {
    getItem: function(k){ return Object.prototype.hasOwnProperty.call(mem,k) ? mem[k] : null; },
    setItem: function(k,v){ mem[k] = String(v); },
    removeItem: function(k){ delete mem[k]; }
  };
}


function loadGame(path){
  const src = extractScript(readFile(path));
  const handlers = {};
  const documentStub = {
    hidden: false,
    addEventListener: function(type, fn){ handlers[type] = fn; },
    getElementById: function(){ return makeCanvasStub(); },
    createElement: function(){ return makeCanvasStub(); }
  };
  const windowStub = { location: { href: '' }, addEventListener: function(){} };
  windowStub.localStorage = makeStorage();
  const factory = eval('(function(document, window, requestAnimationFrame, performance, localStorage){\n' + src + '\n' +
    'return {\n' +
    '  get state(){ return state; }, set state(v){ state = v; },\n' +
    '  get cntTimer(){ return cntTimer; }, set cntTimer(v){ cntTimer = v; },\n' +
    '  get lysPause(){ return lysPause; }, set lysPause(v){ lysPause = v; },\n' +
    '  get paused(){ return paused; }, set paused(v){ paused = v; },\n' +
    '  get raceTime(){ return raceTime; },\n' +
    '  get trackSel(){ return trackSel; }, set trackSel(v){ trackSel = v; },\n' +
    '  START_LYS_N: START_LYS_N, START_LYS_STEG: START_LYS_STEG,\n' +
    '  START_PAUSE_MIN: START_PAUSE_MIN, START_PAUSE_MAX: START_PAUSE_MAX, START_LYS: START_LYS,\n' +
    '  startLysTent: startLysTent, trekkLysPause: trekkLysPause,\n' +
    '  contrastRatio: contrastRatio, update: update,\n' +
    '  startRace: startRace, startPractice: startPractice\n' +
    '};\n})');
  const game = factory(documentStub, windowStub, function(){}, { now: function(){ return 0; } }, windowStub.localStorage);
  return { game: game, handlers: handlers };
}

const results = [];
function check(navn, ok, detalj){ results.push({ navn: navn, ok: !!ok, detalj: detalj }); }

function testStartlys(html){
  // ── A1: tempo og rekkefølge ─────────────────────────────────────────────
  // Kjør sekvensen steg for steg med en KJENT pause og logg på hvilket steg
  // hver lampe tennes. Lampene skal komme én og én (aldri to i samme steg,
  // aldri en som slukker igjen) med nøyaktig 60 steg = 1 s mellomrom.
  [12, 100, 180].forEach(function(P){
    const g = loadGame(html).game;
    g.state = 'countdown'; g.cntTimer = 0; g.lysPause = P;
    const tentPaa = [];
    let forrige = g.startLysTent(), monoton = true, steg = 0, enOgEn = true, startSteg = -1, femHele = true;
    while(g.state === 'countdown' && steg < 2000){
      g.update(); steg++;
      if(g.state !== 'countdown'){ startSteg = steg; break; }
      const n = g.startLysTent();
      if(n < forrige) monoton = false;
      if(n > forrige + 1) enOgEn = false;
      if(n > forrige) tentPaa.push(steg);
      if(steg >= 5*60 && n !== 5) femHele = false;
      forrige = n;
    }
    check('A1 pause ' + P + ': lampene tennes på steg 60,120,180,240,300', tentPaa.join(',') === '60,120,180,240,300', 'fikk ' + tentPaa.join(','));
    check('A1 pause ' + P + ': aldri to lamper i samme steg', enOgEn);
    check('A1 pause ' + P + ': ingen lampe slukker før starten', monoton);
    check('A1 pause ' + P + ': alle fem lyser hele pausen', femHele);
    check('A1 pause ' + P + ': løpet går nøyaktig på 300 + pausen', startSteg === 300 + P, 'startet på steg ' + startSteg);
    check('A1 pause ' + P + ': løpet går som state=playing', g.state === 'playing', 'state=' + g.state);
  });

  // ── A2: pausen ligger i 0,2–3,0 s og er faktisk tilfeldig ───────────────
  {
    const g = loadGame(html).game;
    let mn = 1e9, mx = -1e9, sum = 0, heltall = true;
    const N = 20000, sett = {};
    for(let i=0;i<N;i++){
      const p = g.trekkLysPause();
      if(p !== Math.floor(p)) heltall = false;
      mn = Math.min(mn, p); mx = Math.max(mx, p); sum += p; sett[p] = 1;
    }
    const snitt = sum / N, ulike = Object.keys(sett).length;
    check('A2 pausen er aldri under 0,2 s (12 steg)', mn >= 12, 'min ' + mn);
    check('A2 pausen er aldri over 3,0 s (180 steg)', mx <= 180, 'maks ' + mx);
    check('A2 pausen dekker hele spennet (min ≤ 0,25 s, maks ≥ 2,95 s)', mn <= 15 && mx >= 177, 'min ' + mn + ' maks ' + mx);
    check('A2 alle 169 mulige pauser forekommer', ulike === 169, ulike + ' ulike');
    check('A2 snittet ligger midt i spennet (96 ± 4 steg)', Math.abs(snitt - 96) < 4, 'snitt ' + snitt.toFixed(1));
    check('A2 pausen er hele steg', heltall);
  }

  // ── A3: pausen trekkes uten Math.random ─────────────────────────────────
  // AI-simuleringen sår Math.random og krever bit-identiske løp. Ett trekk
  // derfra i startRace() ville forskjøvet hver AI-beslutning etterpå.
  {
    const g = loadGame(html).game;
    const ekte = Math.random; let kall = 0;
    Math.random = function(){ kall++; return ekte(); };
    try { for(let i=0;i<100;i++) g.trekkLysPause(); } finally { Math.random = ekte; }
    check('A3 trekkLysPause() kaller aldri Math.random', kall === 0, kall + ' kall');
  }

  // ── A4: pausemenyen fryser sekvensen ────────────────────────────────────
  {
    const g = loadGame(html).game;
    g.state = 'countdown'; g.cntTimer = 150; g.lysPause = 50; g.paused = true;
    for(let i=0;i<500;i++) g.update();
    check('A4 pause: cntTimer står stille', g.cntTimer === 150, 'cntTimer=' + g.cntTimer);
    check('A4 pause: fortsatt nedtelling', g.state === 'countdown', 'state=' + g.state);
    check('A4 pause: samme antall lamper', g.startLysTent() === 2, 'tent=' + g.startLysTent());
    g.paused = false; g.update();
    check('A4 etter pause: går videre fra der den sto', g.cntTimer === 151, 'cntTimer=' + g.cntTimer);
  }

  // ── A5: startRace setter i gang sekvensen, øving gjør det ikke ──────────
  {
    const g = loadGame(html).game;
    g.trackSel = 0; g.startRace();
    check('A5 startRace gir state=countdown', g.state === 'countdown', 'state=' + g.state);
    check('A5 startRace nullstiller tellingen', g.cntTimer === 0, 'cntTimer=' + g.cntTimer);
    check('A5 startRace trekker en pause i spennet', g.lysPause >= 12 && g.lysPause <= 180, 'lysPause=' + g.lysPause);
    check('A5 ingen lamper i det første sekundet', g.startLysTent() === 0);
    const g2 = loadGame(html).game;
    g2.trackSel = 0; g2.startPractice();
    check('A5 øving går rett til practice (ingen startlys)', g2.state === 'practice', 'state=' + g2.state);
  }

  // ── A6: fargene, ≥3:1 mot hverandre og mot ringen de står i ─────────────
  {
    const g = loadGame(html).game, L = g.START_LYS;
    const par = [['tent', 'slukket'], ['tent', 'ring'], ['slukket', 'ring']];
    par.forEach(function(p){
      const v = g.contrastRatio(L[p[0]], L[p[1]]);
      check('A6 ' + p[0] + ' mot ' + p[1] + ' ≥ 3:1', v >= 3, v.toFixed(2) + ':1');
    });
  }
}

function main(argv){
  const t0 = Date.now();
  let html = 'vintage_f1.html';
  for(let i=0;i<argv.length;i++) if(argv[i] === '--html' && argv[i+1]) html = argv[i+1];
  console.log('LØPSØYEBLIKK (GRAND PRIX pakke 1) — ' + html);

  testStartlys(html);

  console.log('');
  console.log('── Resultat ───────────────────────────────────────────');
  let feil = 0;
  results.forEach(function(r){
    if(!r.ok) feil++;
    console.log('  ' + (r.ok ? 'OK  ' : 'FEIL') + '  ' + r.navn + (r.ok ? '' : '   [' + r.detalj + ']') + (r.ok && r.detalj ? '   (' + r.detalj + ')' : ''));
  });
  console.log('  ' + (results.length - feil) + '/' + results.length + ' tester bestått');
  console.log('');
  console.log('Ferdig på ' + ((Date.now()-t0)/1000).toFixed(1) + ' s');
  return feil === 0 ? 'ALLE TESTER BESTÅTT' : (feil + ' TEST(ER) FEILET');
}

// MERK: funksjonen heter `main`, ikke `run` — JXA kaller automatisk en global
// `run`, og med det navnet kjører hele testen to ganger.
main($.NSProcessInfo.processInfo.arguments.js.slice(4).map(function(a){ return ObjC.unwrap(a); }));

// ============================================================================
// Headless test av løpsøyeblikkene (GRAND PRIX «pakke 1») i vintage_f1.html.
//
//   osascript -l JavaScript tester/test_lopsoyeblikk.js
//   osascript -l JavaScript tester/test_lopsoyeblikk.js --html /tmp/annen.html
//
// Steg B — SISTE RUNDE trigges nøyaktig én gang og bare ved inngangen til
// siste runde, lederflagget én gang, posisjonsglimtet IKKE av en plass som
// flimrer (og bare etter ~0,5 s stabil ny plass), ikke på avkjølingsrunden,
// at alt dette kalles fra update() uten å røre Math.random, og at all tekst
// er ≥9 px og ≥4,5:1 mot verste bakgrunn.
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
    '  startRace: startRace, startPractice: startPractice,\n' +
    '  get player(){ return player; }, get cars(){ return cars; },\n' +
    '  get LAPS(){ return LAPS; }, set LAPS(v){ LAPS = v; },\n' +
    '  get winTimer(){ return winTimer; },\n' +
    '  OY: OY, tickOyeblikk: tickOyeblikk, nullstillOyeblikk: nullstillOyeblikk,\n' +
    '  SISTE_RUNDE_STEG: SISTE_RUNDE_STEG, LEDER_FLAGG_STEG: LEDER_FLAGG_STEG, MAAL_FASE: MAAL_FASE,\n' +
    '  GLIMT_HOLD: GLIMT_HOLD, GLIMT_STEG: GLIMT_STEG,\n' +
    '  OY_PANEL: OY_PANEL, OY_TEKST: OY_TEKST, GLIMT_TAP: GLIMT_TAP, HUD_BG_WORST: HUD_BG_WORST,\n' +
    '  glimtInk: glimtInk, teamInk: teamInk, TEAMS: TEAMS\n' +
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

// Samme komponering som test_meny_kontrast.js: et halvtransparent felt over
// HVITT er den lyseste (verste) bakgrunnen tekst på det feltet kan få.
function overHvitt(rgba){
  const m = rgba.match(/rgba\(([^)]+)\)/), v = m[1].split(',').map(Number);
  const k = function(c){ return Math.round(v[3]*c + (1-v[3])*255).toString(16).padStart(2,'0'); };
  return '#' + k(v[0]) + k(v[1]) + k(v[2]);
}

// Et løp i gang, med update() som kjører bilene. Biler og plass leses fra den
// ekte tilstanden; bare de feltene en test trenger å styre, overstyres.
function lopIGang(html){
  const g = loadGame(html).game;
  g.trackSel = 0; g.startRace(); g.state = 'playing';
  return g;
}

function testOyeblikk(html){
  // ── B1: SISTE RUNDE nøyaktig én gang, i det siste runde begynner ────────
  {
    const g = lopIGang(html); g.LAPS = 3;
    const p = g.player;
    let trigget = [];
    for(let steg=0; steg<2000; steg++){
      // Runde 0 → 1 på steg 400, 1 → 2 (siste av tre) på steg 900, og så
      // blir den stående. Banneret skal tennes på steg 900 og aldri igjen.
      p.lap = steg < 400 ? 0 : steg < 900 ? 1 : 2;
      // sisteN teller hver gang banneret SETTES, så en sperre som ikke holder
      // gir mange triggere her og ikke bare et banner som står for lenge.
      const før = g.OY.sisteN;
      g.tickOyeblikk();
      for(let k=før;k<g.OY.sisteN;k++) trigget.push(steg);
    }
    check('B1 SISTE RUNDE trigges nøyaktig én gang', trigget.length === 1, 'trigget ' + trigget.length + ' ganger');
    check('B1 SISTE RUNDE trigges i det siste runde begynner (steg 900)', trigget[0] === 900, 'steg ' + trigget[0]);
    check('B1 SISTE RUNDE trigges ikke på runde 1 → 2 av 3', trigget.indexOf(400) < 0);
    // Varigheten: talt fra triggeren.
    const g2 = lopIGang(html); g2.LAPS = 3; g2.player.lap = 2;
    g2.tickOyeblikk();
    let synlig = 0;
    while(g2.OY.sisteT > 0 && synlig < 1000){ synlig++; g2.tickOyeblikk(); }
    check('B1 banneret står ~2 s (' + g2.SISTE_RUNDE_STEG + ' steg)', synlig === g2.SISTE_RUNDE_STEG, synlig + ' steg');
    // Også gjennom update(): en runde som byttes ekte skal nå banneret.
    const g3 = lopIGang(html); g3.LAPS = 3; g3.player.lap = 2;
    g3.update();
    check('B1 update() kaller tickOyeblikk i løp', g3.OY.sisteN === 1 && g3.OY.sisteT > 0, 'sisteN=' + g3.OY.sisteN);
    // Øving: tickOyeblikk kalles ikke.
    const g4 = loadGame(html).game; g4.trackSel = 0; g4.startPractice(); g4.LAPS = 3; g4.player.lap = 2;
    g4.update();
    check('B1 ingen SISTE RUNDE i øving', g4.OY.sisteN === 0, 'sisteN=' + g4.OY.sisteN);
  }

  // ── B2: posisjonsglimtet ─────────────────────────────────────────────────
  {
    const g = lopIGang(html), p = g.player;
    p.place = 5; g.tickOyeblikk();                  // første steg: stabil = 5
    // Side-ved-side-duell: 5 og 4 bytter hvert 10. steg i 600 steg.
    let glimt = 0;
    for(let s=0; s<600; s++){
      p.place = (Math.floor(s/10) % 2) ? 4 : 5;
      g.tickOyeblikk();
      if(g.OY.glimt) glimt++;
    }
    check('B2 flimrende plass (bytte hvert 10. steg) gir ingen glimt', glimt === 0, glimt + ' steg med glimt');
    // Også rett under grensa: bytte hvert 29. steg.
    p.place = 5; for(let s=0;s<40;s++) g.tickOyeblikk();
    glimt = 0;
    for(let s=0; s<600; s++){
      p.place = (Math.floor(s/(g.GLIMT_HOLD-1)) % 2) ? 4 : 5;
      g.tickOyeblikk();
      if(g.OY.glimt) glimt++;
    }
    check('B2 plass som holder seg 29 steg gir ingen glimt', glimt === 0, glimt + ' steg med glimt');
    // Stabil forbikjøring: 5 → 3 og bli der. Glimtet skal komme på steg 30, ikke før.
    p.place = 5; for(let s=0;s<40;s++) g.tickOyeblikk();
    let forst = -1;
    for(let s=1; s<=200; s++){
      p.place = 3; g.tickOyeblikk();
      if(g.OY.glimt && forst < 0) forst = s;
    }
    check('B2 to plasser tatt og holdt gir glimt etter ~0,5 s (steg ' + (g.GLIMT_HOLD+1) + ')', forst === g.GLIMT_HOLD + 1, 'første glimt på steg ' + forst);
    // GLIMT_HOLD+1: steget som SER den nye plassen nullstiller kandidaten,
    // og så må den stå GLIMT_HOLD steg til.
    // (Glimtet er borte etter GLIMT_STEG; verdien leses ved trigger.)
    const g2 = lopIGang(html), p2 = g2.player;
    p2.place = 5; g2.tickOyeblikk();
    let d = null;
    for(let s=0;s<60;s++){ p2.place = 3; g2.tickOyeblikk(); if(g2.OY.glimt && d === null) d = g2.OY.glimt.d; }
    check('B2 5 → 3 viser +2', d === 2, 'd=' + d);
    d = null;
    for(let s=0;s<200;s++){ p2.place = 7; g2.tickOyeblikk(); if(g2.OY.glimt && g2.OY.glimt.d < 0 && d === null) d = g2.OY.glimt.d; }
    check('B2 3 → 7 viser −4', d === -4, 'd=' + d);
    // Avkjølingsrunden: ingen nye glimt.
    const g3 = lopIGang(html), p3 = g3.player;
    p3.place = 5; g3.tickOyeblikk();
    p3.finished = true;
    let n = 0;
    for(let s=0;s<200;s++){ p3.place = 2; g3.tickOyeblikk(); if(g3.OY.glimt) n++; }
    check('B2 ingen glimt på avkjølingsrunden', n === 0, n + ' steg med glimt');
  }

  // ── B3: lederflagget én gang, og ikke når det er spilleren selv ─────────
  {
    const g = lopIGang(html);
    const ai = g.cars.filter(function(c){ return !c.isPlayer; });
    let trigger = 0, før = 0;
    for(let s=0;s<600;s++){
      if(s === 100) ai[0].finished = true;
      if(s === 250) ai[1].finished = true;
      før = g.OY.lederN; g.tickOyeblikk(); trigger += g.OY.lederN - før;
    }
    check('B3 rutete flagg når vinneren går i mål — én gang, selv om flere følger', trigger === 1, trigger + ' triggere');
    const g2 = lopIGang(html); g2.player.finished = true;
    g2.tickOyeblikk();
    check('B3 spillerens eget mål gir ikke LEDEREN I MÅL', g2.OY.lederN === 0);
  }

  // ── B4: ingen Math.random i tickOyeblikk ─────────────────────────────────
  {
    const g = lopIGang(html);
    const ekte = Math.random; let kall = 0;
    Math.random = function(){ kall++; return ekte(); };
    try {
      for(let s=0;s<300;s++){ g.player.place = 1 + (s % 7); g.player.lap = s % 4; g.tickOyeblikk(); }
    } finally { Math.random = ekte; }
    check('B4 tickOyeblikk() kaller aldri Math.random', kall === 0, kall + ' kall');
  }

  // ── B5: tekstkontrast mot verste bakgrunn (≥9 px, ≥4,5:1) ───────────────
  {
    const g = loadGame(html).game;
    const panel = overHvitt(g.OY_PANEL);
    const hud = overHvitt('rgba(5,7,10,.92)');
    check('B5 HUD_BG_WORST er HUD-stripa komponert mot hvitt', g.contrastRatio(g.HUD_BG_WORST, hud) < 1.02, g.HUD_BG_WORST + ' mot ' + hud);
    let v = g.contrastRatio(g.OY_TEKST, panel);
    check('B5 bannertekst (14 px) mot banneret over hvitt ≥ 4,5:1', v >= 4.5, v.toFixed(2) + ':1 mot ' + panel);
    v = g.contrastRatio(g.GLIMT_TAP, hud);
    check('B5 −N (13 px) mot HUD-stripa over hvitt ≥ 4,5:1', v >= 4.5, v.toFixed(2) + ':1 mot ' + hud);
    let verst = { v: Infinity, lag: '' }, endret = [];
    g.TEAMS.forEach(function(t){
      const ink = g.glimtInk(t.color), r = g.contrastRatio(ink, hud);
      if(r < verst.v) verst = { v: r, lag: t.name };
      if(ink !== g.teamInk(t.color)) endret.push(t.name + ' ' + g.contrastRatio(g.teamInk(t.color), hud).toFixed(2) + '→' + r.toFixed(2));
    });
    check('B5 +N (13 px) i lagfarge mot HUD-stripa ≥ 4,5:1 for alle lag', verst.v >= 4.5,
      'verst ' + verst.lag + ' ' + verst.v.toFixed(2) + ':1; lysnet fra teamInk: ' + (endret.join(', ') || 'ingen'));
  }
}

function main(argv){
  const t0 = Date.now();
  let html = 'vintage_f1.html';
  for(let i=0;i<argv.length;i++) if(argv[i] === '--html' && argv[i+1]) html = argv[i+1];
  console.log('LØPSØYEBLIKK (GRAND PRIX pakke 1) — ' + html);

  testStartlys(html);
  testOyeblikk(html);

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

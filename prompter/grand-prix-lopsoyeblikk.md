# GRAND PRIX — pakke 1: løpsøyeblikkene

Les CLAUDE.md. GRAND PRIX (vintage_f1.html), «pakke 1: løpsøyeblikkene». Alt her er
REN PRESENTASJON: les gjerne tilstand (state, cntTimer, c.lap, c.place, c.finished),
men endre ikke fysikk, AI, banegeometri eller hvordan update() kjører bilene.
Lagre prompten som prompter/grand-prix-lopsoyeblikk.md. To steg. Etter hvert steg:
test, commit, oppdater CLAUDE.md, rapport på norsk med skjermbilder, og STOPP.

## STEG A — Ekte startlys

Erstatt tallnedtellingen (countdown-overlegget i draw(), «3-2-1 / LIGHTS OUT!») med en
F1-startgantry: fem røde lamper i en rad øverst på skjermen.
- Lampene tennes én og én, ett sekund mellom hver.
- Når alle fem lyser, går det en TILFELDIG pause på 0,2–3,0 s, så slukkes alle
  samtidig, og i det øyeblikket starter løpet (state='playing'). Det er pausen som gir
  nerven, så ikke gjør den forutsigbar.
- Den tilfeldige pausen må ikke endre AI-simuleringen. Sjekk hvordan test_ai_sim.js
  starter et løp. Går den gjennom countdown, må simuleringen fortsatt være bit-identisk
  (bruk et fast frø i testmodus, eller la simen starte som før).
- Pausemenyen skal fryse sekvensen (det skjer av seg selv hvis nedtellingen bor i
  update() bak if(paused) return;). Øving endres ikke.
- Ingen tyvstart-straff i dette steget, det er en regelendring. Legg den i SENERE.md.
- Lampene måles: rød tent og mørk slukket ≥3:1 mot hverandre og mot det de står på.

## STEG B — Siste runde, rutete flagg og posisjonsglimt

1. SISTE RUNDE: når spilleren krysser streken og går inn på siste runde, vises
   «SISTE RUNDE» med et hvitt flagg, én gang, i ~2 sekunder.
2. RUTETE FLAGG: når vinneren går i mål, og når spilleren går i mål, vaier et rutete
   flagg ved målstreken / på skjermen. Det skal ikke dekke ledertavla eller tiden.
3. POSISJONSGLIMT: når spillerens c.place endrer seg under 'playing', vis «+1» (eller
   +2 osv.) i lagets tekstfarge (teamInk) når en plass tas, og «−1» i rødt når en
   tapes. Krev at den nye plassen har holdt seg ~0,5 s før glimtet vises, ellers
   blinker det fram og tilbake i hver side-ved-side-duell. Ikke under avkjølingsrunden.

## Krav til begge steg

- All tekst minst 9 px og ≥4,5:1 målt mot verste bakgrunn den kan stå over (samme
  metode som test_meny_kontrast.js, med spillets egen contrastRatio()).
- Budsjett: maks 0,3 ms per bilde for hver effekt, målt med fps --t der den er synlig.
- Ny test (f.eks. tester/test_lopsoyeblikk.js) som beviser: lampene tennes i riktig
  rekkefølge og tempo, pausen ligger i 0,2–3,0 s, SISTE RUNDE trigges nøyaktig én gang,
  og posisjonsglimtet ikke trigges av en plass som flimrer.
- test_banegeometri.js uendret på 14, AI-sim bit-identisk (felt for felt), hele
  suiten grønn.

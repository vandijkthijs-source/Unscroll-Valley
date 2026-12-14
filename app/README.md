# Stadje – bouwsandbox

Een interactieve bouwsandbox voor Stadje (Expo + TypeScript + React Three Fiber) op het hexagonraster, gemaakt met de Blender-assets uit `../art`.

Je kunt onbeperkt bouwen: er zijn geen budgetten en geen focuspunten.

Nieuwe spelers beginnen in het boskamp aan de rivier. De laatste opgeslagen kaart krijgt voorrang. Via ☰ → Boskamp kun je ook opnieuw beginnen. Verbind een open kant van het kampvuur via een pad met een deur om de bewoners te laten wandelen.

De browserroute `/?boskamp=1` opent het boskamp met ingeklapt bouwmenu en een aparte automatische opslag. De normale route houdt de bestaande kaart.
In de ontwikkelversie opent het boskamp standaard een apart testdorp met eenmalig 10 uur bouwtegoed en nul focusminuten. Gebruik `&test=0` voor het gewone dorp en `&test=1` voor het testdorp.
Vers beginnen bij alleen het kampvuur: `/?boskamp=1&nieuw=1` (wist de boskamp-opslag en rustvoortgang).
In het startscenario (`/?boskamp=1`) speel je de rustlus:
1. **Plannen:** zet schaduwen neer: een huisje, een pad (slepen), iets om weg te halen (boom, struik, bloemen, kei of stronk), een boom om te planten of nevel om te verkennen. De volgorde is de wachtrij.
2. **Rusten:** draai de rustcirkel en tik op het vuur. Werk = minuten × bewoners. Ploegen van twee werken de rij af, en een ploeg zonder taak sprokkelt hout.
3. **Kijken:** de bewoners lopen naar hun taak, en bij een bouwplek neemt de werkanimatie het over.

Vroeg stoppen houdt alleen wat af is. **snel** maakt van een minuut een seconde, om te testen.

### Waar zit wat (rusten en taken)
| Wat | Bestand |
| --- | --- |
| Prijzen, bewoners, taaksoorten (één tabel) | `src/core/tasks.ts` → `BALANS`, `TASKS` |
| Houtopslag per vuur/stapel | `BALANS.opslag`, `storage`/`fill` in `src/core/tasks.ts`; beeld in `src/ui/Stock.tsx` |
| Ronde, afrekenen, stoppen, opslag, bouwplannen | `src/core/rest.ts` |
| Route van de ploeg naar een taak | `src/core/workRoute.ts` |
| Toestand: laden, klok, schaduwen, live kaart | `src/state/useRest.ts` |
| Schaduwen in 3D | `src/render/Blueprints.tsx` |
| Wie waar werkt, werkanimatie pas bij aankomst | `src/render/work.ts`, `followWork` in `src/render/Walkers.tsx` |
| Paneel, rustcirkel, plannen, nummertjes | `src/ui/RestPanel.tsx`, `RestDial.tsx`, `PlanBar.tsx`, `BlueprintBadges.tsx` |

Een nieuwe taak voeg je toe met een regel in `TASKS`, een prijs in `BALANS`, een knop in `PlanBar.tsx` en eventueel een voorvertoning in `previewTool` (`useRest.ts`). Tests staan in `src/core/__tests__/tasks.test.ts`.

In de ontwikkelversie sturen **Praat** en **Kampvuur** de twee bewoners naar een gezamenlijke plek of naar twee zitstammen. Voor deze opdrachten mogen ze vrij gras en bruggen gebruiken. Na vier spreekbeurten keren ze terug naar hun vertrekpunt. Een volgende opdracht kan de vorige onderbreken.

## Starten

```bash
npm install
npm start          # Expo Go / development build (iOS, Android)
npm run web        # in de browser
```

Alle gebruikte native modules (expo-gl, expo-asset, async-storage) zitten in Expo Go.

## Bedienen

De bewoners lopen naar de boom. Na aankomst duurt de aanplant met groei 15 seconden. Bij aanplant en houtkap lopen ze vanaf hun eindpositie terug. Zonder bereikbare werkplek speelt alleen de boomanimatie. Selecteer een boom en tik op 🌱 om het planten en groeien opnieuw te bekijken of op ▶ voor de houtkap. Beide voorbeelden laten de opgeslagen boom en houtvoorraad intact.

| Gereedschap | Eén vinger | Tikken |
| --- | --- | --- |
| Rondkijken | kaart schuiven | – |
| Gras, Water, Zandpad | schilderen over de hexen | één hex |
| Gebouwen, natuur, brug | voorvertoning slepen, loslaten = neerzetten | neerzetten |
| Draaien | kaart schuiven | item een stap draaien |
| Verwijderen | gummen | bovenste laag weg: item, dan pad, dan grond |
| Wandelroute | kaart schuiven | vertrekpunt, dan bestemming |

- Met twee vingers schuif je de kaart en knijp je om te zoomen. Op het web zoom je met het muiswiel.
- De knop **Draai** (of de toets `R`) draait de voorvertoning.
- ↶ en ↷ (of `Ctrl+Z` en `Ctrl+Shift+Z`) maken een stap ongedaan of opnieuw. Eén penseelstreek telt als één stap.
- Via ☰ sla je de kaart op in een van drie plekken, laad je een plek, of begin je opnieuw met een boskamp, het startdorp of een leeg veld.
- Elke wijziging wordt automatisch bewaard en bij het opstarten hersteld.

Bij het plaatsen speelt de bouw of groei vanzelf af. Selecteer een item en tik op ▶ om de bouw opnieuw te zien. Gebruik 🌱 voor bomen. De herhaling verandert de opgeslagen kaart en voorraden niet. In het bouwlab blijven de brug en het Lindenhuisje na de animatie voltooid. In het boskamp bouwen de bewoners ze fase voor fase.

## Dagplanning

Tijdens het rondkijken zie je rechts onder de voorraad de eerste drie activiteiten van Teun en Lotte. De drie kolommen tonen wie, wat en wanneer. Na een klus nemen ze 45 seconden rust, tijdens focus 75 seconden. Dan praten ze samen of neuriet een van beiden 15 seconden. De volgende automatische taak begint na die pauze. Een bouwopdracht krijgt voorrang en de lijst past zich aan.

Ze vissen afwisselend alleen en samen. Bij één vrije plek in de viskist gaat er één bewoner op pad. Graan verzorgen en brood bakken doen ze samen. Zonder werk blijven ze bij het vuur. Van middernacht tot 07.00 uur slapen ze.

## Regels

- **Grond** kan overal; de kaart is onbegrensd.
- **Paden** liggen alleen op gras, niet onder een item. In het boskamp kun je met **Verder** ook vanaf een gepland pad doortrekken. Alleen nieuwe tegels kosten focustijd. De gele selectie verdwijnt zodra de eindtegel klaar is. In het bouwlab sluiten paden automatisch aan.
- **Gebouwen en natuur** staan op gras, niet op een pad en niet op een andere bezette hex. De graanakker beslaat één hex. Aangrenzende akkers delen een buitenhek. Tik op Zaaien voor zaaigrond, kiemen, groen graan en rijpe aren. De bewoners leggen twee schoven in de middelste kist van de voedselkraam. Er zijn maximaal zes schoven zichtbaar. De teller toont de hele voorraad. Zonder bereikbare voedselkraam blijft het graan staan tot je Oogsten kiest. Een pad sluit aan op de opening in het hek van de graanakker, maar de bewoners lopen de akker niet in.
- **Een brug** ligt op water en heeft aan beide kanten land nodig. Die landhoofden moeten vrij blijven.
- **Water** kan niet onder een pad, een item of een landhoofd.
- Een **oever** ontstaat vanzelf aan elke landkant van het water. De **aarden zijkant** ontstaat vanzelf aan de rand van de kaart.
- **Grond weghalen** neemt alles mee wat erop staat, en ook een brug die erop rust.

Als iets niet mag, verschijnt bovenin een melding met de reden.

## Opbouw

```
src/core/      pure spellogica, zonder weergave (volledig getest)
  hex.ts         axiale hexcoördinaten, richtingen, draaien
  catalog.ts     alle bouwbare onderdelen
  map.ts         kaartstaat en plaatsingsregels (onveranderlijk)
  autotile.ts    6-bits buurmaskers (64 combinaties, 14 vormen)
  routes.ts      wandelroutes (A*) over paden, bruggen en deuren
  serialize.ts   opslaan en herstellen (alles opnieuw door de regels)
  starter.ts     boskamp, startdorp en leeg veld
src/state/     reducer (gereedschap, ongedaan maken) en opslag op het toestel
src/render/    3D-weergave met React Three Fiber
  terrainGeometry.ts  procedurele grond, oevers, water, paden en randen
src/ui/        bouwmenu, bovenbalk, kaartmenu, aanraaklaag
tools/         Blender-scripts voor de export en de pictogrammen
```

Paden, oevers, water en randen worden procedureel opgebouwd uit de buurmaskers. Het oeverprofiel en de kleuren komen uit de grastegels en V2-materialen van de Molenwaard. Zo sluit elk van de 64 combinaties naadloos aan, ook combinaties die in Blender niet als losse tegel bestaan.

## Grote kaarten

Open `/?boskamp=1&fps=1` voor de FPS-teller op web. Vergelijk het stilstaande kamp, schuiven, draaien en het hele overzicht. De 3D-resolutie daalt na twee seconden onder 50 fps en stijgt weer na acht seconden vanaf 58 fps. De zon vernieuwt de schaduwkaart dichtbij, op middenafstand en ver weg ongeveer 20, 12 en 8 keer per seconde (1280, 1024 en 768 pixels per zijde). Bij een wissel van detailniveau of een grote cameraverplaatsing gebeurt dit direct.

`node tools/bench-map.mjs` vergelijkt de tekenopdrachten en driehoeken van het bos, het kampvuur en de opbouw van terrein bij één nieuw pad. Deze meting draait zonder GPU. De grond bestaat uit delen van 7 × 7 met buurcontrole voor aansluitende paden en oevers. De vaste natuurmodellen gebruiken effen materiaalkleuren die in de geometrie worden gezet.

### Gebouwen, voorraden en akkers

`src/render/staticBatch.ts` bundelt vaste onderdelen met dezelfde materiaalinstellingen. Voor schaduwen worden ook verschillende kleuren en afwerkingen met dezelfde zichtbare zijde gebundeld. Deuren, wieken en gewassen behouden hun eigen draaipunt of schaal. De kramen delen de geometrie van schoven, broden en vissen. Elke kraam houdt zijn eigen aantal zichtbare exemplaren.

`node tools/bench-models.mjs` vergelijkt een volle kraam, vier aangesloten rijpe akkers, een Lindenhuisje, een molen en een bakkerij. Het telt tekenopdrachten en driehoeken per beeld zonder terrein en telt schaduwopdrachten apart. De proef controleert ook afmetingen, kleuren, materialen, draaipunten, oogst en voorraadaantallen.

## Brood bakken

In elke voedselkraam passen 12 vissen, 6 schoven graan en 6 broden. Zodra een kist vol is, zoeken de bewoners een andere vrije kraam of wachten ze tot er plek is. Voor oogsten en bakken zijn telkens twee vrije plekken nodig.

Bij minder dan 55 verzadiging eten bewoners om de beurt vis en brood. Vis geeft 40 punten en brood 35. Graan telt pas als eten na het bakken. De teller toont alleen de actieve bewoners Teun en Lotte. Tijdens focus zie je de voorraad meteen veranderen. Bij vroeg stoppen vervalt het verbruik van die ronde. Tussen taken door eten de bewoners bij het vuur en warmen ze op. Onder 40 warmte stoken ze tijdens het focussen het kampvuur opnieuw op.

In het boskamp zaaien, oogsten en bakken bewoners vanzelf met een akker, voedselkraam en molen. In het bouwlab kies je **Brood bakken**. Houd de tegel voor de deur en een toegang tot de open voedselkraam vrij. De bewoners halen twee schoven uit de middelste kist, malen binnen, bakken in de steenoven en leggen twee broden in de rechterkist. De voorraad wordt bij aflevering bijgewerkt. Bij afbreken blijft het graan beschikbaar.

De route staat in `src/core/baking.ts` en de bewegingen in `src/render/baking.ts`. De spelmodellen komen uit `art/molen/De_Zwaluw_v06.blend` en `art/Stadje_Voedsel_v03.blend`. Exporteer met `npm run export-assets -- molen voedsel`. De Blender-studie v07 toont de spelroute uit `node tools/brood-preview.mjs` op 24 fps.

## Vissen

Voedselopslag (4u) speelt het visserstentje (2u) en de graanakker vrij. De akker opent de molen. Houtstapel en steenstapel kosten elk 2 uur en zijn vanaf het begin beschikbaar. De houtstapel opent de Sprokkelhut. Voor elke woningupgrade moeten beide stapels aanwezig zijn. Onder het huisje zijn ontbrekende stapels lichtgrijs. Een stapel die al voor afbraak is aangewezen telt niet mee. Zet het tentje op gras direct naast open water. De steiger draait naar het water. Laat een vrije losplek naast de opslag. Het duo loopt via de steiger naar de opslag en brengt de vangst naar de kist. Tijdens focussen levert een bereikbare combinatie 3 vissen per uur op. Een extra kampvuur komt vrij bij 2 uur focus.

De animatie gebruikt de skeletten van de bewoners in `src/render/fishing.ts`. De kraam komt uit `../art/Stadje_Voedsel_v03.blend`. Exporteer opnieuw met `npm run export-assets -- voedsel`.

## Assets opnieuw exporteren

Sla de Blender-bron op en voer vanuit `app/` uit.

```bash
npm run export-assets -- sprokkelhut
```

Dit laadt alleen de gekozen collectie, bundelt het huis en de deur apart, schrijft de GLB en `src/render/models.generated.ts`, rendert het menupictogram en test de doorgangen met Three.js. Bekijk `assets/icons/sprokkelhut.png` en plaats het huis via Gebouwen. Bij een nieuwe bronversie pas je `BRON` aan in `tools/huizen.py`.

Voor een vergelijkbaar huis voeg je de collectie toe aan `HUIZEN`. Gebruik een gelijknamig anker op maaiveld, voorgevel naar −Y en een gesloten deur op frame 1 onder een object met naam eindigend op Deurscharnier. Registreer het huis in `src/core/catalog.ts` en `src/ui/icons.ts`. Controleer de deurmaten in `src/render/doors.ts`, prijs in `src/state/energy.ts` en bewoners in `src/core/tasks.ts`.

Andere groepen zijn `lindenhuisje`, `kampvuur` en `houtstapel` (bestaand pictogram). Zonder groepsnaam exporteert het script ook de basisobjecten van Molenwaard v03 en de terreinpictogrammen.

Het kampvuur komt uit `../art/Stadje_Kampvuur_v05.blend`. De studietegel blijft in Blender. De app tekent gras, betreden aarde en aansluitende paden in `terrainGeometry.ts`. De bewoners gebruiken het skelet van Teun. `resident.ts` past de kapsels, kleding en ogen aan. `doors.ts` splitst de draaideuren uit de gevels en verhoogt de molendeur in de app. Controleer na een wijziging in de bronmodellen de materiaalnamen en kozijnmaten.

## Testen

```bash
node tools/test-sitting.mjs  # GLB’s, bewoners, deuren en gesprekken
npm test           # Jest
npm run typecheck
npm run lint
```

De tests dekken:

- alle 64 buurcombinaties voor paden, rivieren, oevers, kaartranden, bruggen (in 3 standen) en deuren (in 6 standen), telkens van beide kanten;
- de geometrie van alle 64 combinaties: padarmen eindigen precies op de randmiddens van de buren, het gras dekt de hex zonder gaten of overlap, en oevers van naburige tegels sluiten naadloos aan;
- de plaatsingsregels, plus 1000 willekeurige bewerkingen waarna de kaart steeds geldig moet zijn;
- overlappingen: alle combinaties van twee graanakkers in alle standen, en elk item tegen elk ander item;
- wandelroutes: over de brug, nooit door gebouwen, kortste route, en geen route meer na het weghalen van een brug of pad;
- opslaan en herstellen: exacte heen-en-terugreis, en kapotte of vreemde bestanden;
- ongedaan maken, penseelstreken, en de opslag op het toestel.

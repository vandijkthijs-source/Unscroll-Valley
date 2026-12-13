# Stadje – bouwsandbox

Een interactieve bouwsandbox voor Stadje (Expo + TypeScript + React Three Fiber) op het hexagonraster, gemaakt met de Blender-assets uit `../art`.

Je kunt onbeperkt bouwen: er zijn geen budgetten en geen focuspunten.

Nieuwe spelers beginnen in het boskamp aan de rivier. De laatste opgeslagen kaart krijgt voorrang. Via ☰ → Boskamp kun je ook opnieuw beginnen. Verbind een open kant van het kampvuur via een pad met een deur om de bewoners te laten wandelen.

De browserroute `/?boskamp=1` opent het boskamp met ingeklapt bouwmenu en een aparte automatische opslag. De normale route houdt de bestaande kaart.
In het startscenario (`/?boskamp=1`) staat onderin het rustpaneel: kies een rusttijd, eventueel een bouwplan, en rust. Elke afgemaakte minuut is 1 hout; met een project gaat het hout de steiger in, de rest naar de stapel. Vroeg stoppen levert niets op. **snel** maakt van een minuut een seconde om te testen. Regels in `src/core/rest.ts`.

In de ontwikkelversie sturen **Praat** en **Kampvuur** de twee bewoners naar een gezamenlijke plek of naar twee zitstammen. Voor deze opdrachten mogen ze vrij gras en bruggen gebruiken. Na vier spreekbeurten keren ze terug naar hun vertrekpunt. Een volgende opdracht kan de vorige onderbreken.

## Starten

```bash
npm install
npm start          # Expo Go / development build (iOS, Android)
npm run web        # in de browser
```

Alle gebruikte native modules (expo-gl, expo-asset, async-storage) zitten in Expo Go.

## Bedienen

Een geplaatste boom groeit in 15 seconden. Selecteer een boom en tik op 🌱 om het planten en groeien opnieuw te bekijken of op ▶ voor de houtkap. Beide voorbeelden laten de opgeslagen boom en houtvoorraad intact.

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

## Regels

- **Grond** kan overal; de kaart is onbegrensd.
- **Paden** liggen alleen op gras, niet onder een item. Ze sluiten automatisch aan op andere paden, op een deur en op de landhoofden van een brug.
- **Gebouwen en natuur** staan op gras, niet op een pad en niet op een andere bezette hex. De graanakker beslaat drie hexen. Een pad sluit aan op de opening in het hek van de graanakker, maar de bewoners lopen de akker niet in.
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

## Assets opnieuw exporteren

Pas je in Blender iets aan, voer dan uit:

```bash
npm run export-assets
```

Het kampvuur komt uit `../art/Stadje_Kampvuur_v04.blend`. De studietegel blijft in Blender. De app tekent gras, betreden aarde en aansluitende paden in `terrainGeometry.ts`. De bewoners gebruiken het skelet van Teun. `resident.ts` past de kapsels, kleding en ogen aan. `doors.ts` splitst de draaideuren uit de gevels en verhoogt de molendeur in de app. Controleer na een wijziging in de bronmodellen de materiaalnamen en kozijnmaten.

Dit exporteert uit `../art/Stadje_Molenwaard_v03.blend` elk gebouw en natuurobject als GLB naar `assets/models/`, gecentreerd op zijn hex en met de deur naar richting 0. Het schrijft ook `src/render/models.generated.ts` en rendert de menupictogrammen naar `assets/icons/`. Alleen het Lindenhuisje opnieuw exporteren: zet `-- lindenhuisje` achter het blender-commando (en `-- lindenhuisje` achter `render_icons.py` voor het pictogram). Een nieuw object voeg je toe in `ASSETS` in `tools/export_assets.py`, in `ITEMS` in `tools/render_icons.py` en in `src/core/catalog.ts`.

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

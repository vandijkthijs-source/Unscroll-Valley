# Stadje – rusten en progressie (versie 2)

Uitwerking van het idee "jij rust, het dorp werkt", als opvolger van het oorspronkelijke ontwerpdocument
(`Stadje-compleet-spel-en-bouwplan.pdf`). Stand: 13 december 2026.

## 1. Kern: jij rust, het dorp werkt

Stadje heeft één scherm: de kaart, met daaroverheen één paneel. Zolang jij rust, werken de bewoners aan je dorp.
Wat ze maakten, zie je terug als je terugkomt.

- **Geen aparte schermen.** Rusten, belonen en bouwen gebeuren in het paneel boven de kaart.
- **De beloning is iets wat je ziet.** Een afgebouwd huis, een gekapt stuk bos of een nieuw stuk kaart. Getallen zijn bijzaak.
- **Er wordt alleen gewerkt terwijl je rust.** Er is geen wachttijd buiten het rusten, en niets gaat achteruit.
- **Eerlijk en voorspelbaar.** Elke rustminuut levert evenveel op, wat je ook al gebouwd hebt.
- **Rustig.** Tijdens het rusten beweegt er weinig. Het spektakel komt bij het terugkomen.

## 2. Een rustronde: het paneel in drie standen

```
            ┌──────────────── tik op kampvuur ────────────────┐
            │                                                 ▼
   [A] Bij het kampvuur ◄── terugblik klaar ── [C] Terug ◄── tijd om ── [B] Rusten
            ▲                                     ▲                       │
            │                                     └──── stoppen ──────────┘
            └── bouwen / verplaatsen / paden (alleen in A) ──┘   (vroeg: niets erbij)
```

**A – Bij het kampvuur (rust nog niet).** De bewoners zitten bij het vuur. Het paneel toont:
- de rustboog (zie 3);
- je project, of "geen project – de bewoners kappen bos";
- de houtstapel (`hout 34`) en een smalle balk naar het volgende bouwplan;
- de knop **Bouwen**. Die schuift het paneel door naar de bouwlijst; je kiest een plek op de kaart en bevestigt.

**B – Rusten.** Het paneel krimpt tot een strook met:
- een ring met de resterende tijd;
- één regel taak, bijvoorbeeld "Teun timmert aan het dak";
- een kleine knop Stoppen.

De bewoners lopen naar hun werk. De kaart dimt en beweegt traag. De rest van de interface verdwijnt.

**C – Terug.** Een korte terugblik van 3 tot 5 seconden speelt af wat er gebeurde: de steiger groeit, het bos wordt gekapt, de bewoners keren terug naar het vuur. Daarna kort "+25 hout · Huisje af", en het paneel staat weer in stand A.

## 3. De rustboog (halve-cirkelslider)

- **Bereik:** 5 tot 60 minuten, in stappen van 5. Bij 15, 25 en 50 klikt de knop voelbaar vast (trilling).
- **Midden van de boog:** groot de minuten, eronder in één regel wat het oplevert: "Huisje af · +10 hout".
- **Markeringen op de boog:**
  - een huisje-icoon waar je project af is;
  - een slotje waar je een nieuw bouwplan vrijspeelt ("brug bij 150 min totaal").
- **Voorvertoning op de kaart:** terwijl je sleept, vult de steiger zich alvast doorschijnend tot waar hij bij die tijd komt.
- **Starten:** tik op het kampvuur in het midden. Loslaten start niet, zodat je niet per ongeluk begint.
- **Onthouden:** de laatst gekozen tijd blijft staan. Een vaste gewoonte herhaal je dus met één tik.
- **Thema:** de boog is hoeveel hout je op het vuur legt. Tijdens het rusten brandt het vuur langzaam op, dus het vuur is de klok.

## 4. Economie: 1 minuut rust = 1 hout

Hout is de enige munt. Elke afgemaakte rustminuut levert precies 1 hout op, en alles wat je bouwt kost hout.
De prijs van een gebouw is dus meteen de rusttijd die het kost.

Er zijn twee manieren om te bouwen:
1. **Met een project (de bewoners bouwen).** Voor het rusten kies je een bouwstuk en een plek, en er komt een steiger te staan. Tijdens het rusten gaat het hout direct de steiger in. Is het gebouw af voordat de tijd om is, dan gaat de rest naar de houtstapel.
2. **Met spaarhout (direct).** Heb je genoeg hout op de stapel, dan zet je een gebouw meteen neer, zonder steiger. Zo blijft "bouwen of sparen" uit het eerste plan werken.

Regels:
- Er is één project tegelijk. Een project mag over meerdere rustrondes lopen; de steiger onthoudt hoe ver hij is.
- Je kunt spaarhout in een lopend project stoppen om het sneller af te maken.
- Paden zijn gratis.
- Verplaatsen en opbergen zijn gratis. Een opgeborgen gebouw zet je kosteloos weer neer.
- Zonder project gaat het hout naar de stapel en werken de bewoners aan het land (zie 6).

Voorbeeld: je kiest een huisje (15 hout) en rust 25 minuten. Na 15 minuten is het huis af en gaan de laatste 10 hout op de stapel.

## 5. Steiger en bouwfases

De fases zijn hetzelfde voor elk gebouw van één tegel. Eén set steiger-assets werkt dus voor alles.

| Fase | Voortgang | Wat je ziet |
| --- | --- | --- |
| Bouwplek | 0% | Uitgezette plek met paaltjes en touw, stapel bouwmateriaal ernaast |
| Fundering | 1–25% | Stenen fundering; bewoners slepen hout aan |
| Skelet | 26–75% | Houten skelet met steiger; bewoners timmeren |
| Dak | 76–99% | Dakspanten; het gebouw is al herkenbaar |
| Af | 100% | De steiger verdwijnt en het echte gebouw staat er |

De voortgang is een getal tussen 0 en 1 dat volgt uit het hout dat erin zit. Het echte gebouw staat doorschijnend achter de steiger, zodat je ziet wat er komt.

## 6. Zonder project: kappen en verkennen

Rusten zonder project levert altijd iets zichtbaars op. De kaart groeit ermee.

- **Startkaart:**
  - een rivier met de twee bewoners bij het kampvuur;
  - een paar vrije tegels;
  - bos eromheen, en daarachter nevel (nog te verkennen gebied, alleen zichtbaar als rand).
- **Kappen:** de bewoners kappen de dichtstbijzijnde bostegel die aan je land grenst. Elke 10 minuten wordt één bostegel een gekapte tegel met stronken. Daarop kun je bouwen, en hij wordt na een tijdje gras.
- **Verkennen:** is er geen bos meer naast je land, dan lopen ze de nevel in. Elke 15 minuten wijkt de nevel en komen er 2 à 3 tegels bij: nieuw bos, een open veld, of een vaste brugplek.
- **Hout:** kappen en verkennen leveren niet méér hout op; het blijft 1 hout per minuut. Het verschil zit in wat er met het land gebeurt.
- **Keuze per rondes:** bouwen (een project) of ruimte maken (geen project). Allebei is vooruitgang.
- **Vaste plekken:** brugplekken en bijzondere plekken (de molenheuvel, het veld bij het water) liggen vast in de wereld en komen vrij door te verkennen. Zo heeft verkennen een doel.

## 7. Ontgrendelen en tempo

Nieuwe bouwplannen komen vrij op basis van je totale rustminuten. Een vrijgekomen plan brengt een bewoner als bouwtekening naar het kampvuur.

Doel: de kernset in de eerste ±5 uur, zodat de eerste sessie al iets oplevert. Daarna houden verkennen, verbeteringen en ketens het spel 40 tot 60 uur gaande. Bij 50 minuten per dag is dat ongeveer twee maanden.

| Totale rusttijd | Bouwplan | Kost (hout) | Plek |
| --- | --- | --- | --- |
| Start | Pad, kampvuur, houtstapel | 0 | Land |
| Start | Bankje | 10 | Naast pad of water |
| 15 min | Klein huisje | 15 | Land, aan een verbonden pad |
| 1 uur | Rijhuis met trapgevel | 25 | Land, aan een verbonden pad |
| 2 uur | Houten brug | 50 | Vaste brugplek |
| 3,5 uur | Hoekbakkerij | 50 | Land, aan een verbonden pad |
| 5 uur | Graanakker | 30 | Drie vrije landtegels |
| 8 uur | Korenmolen | 90 | Molenheuvel (verkend) |
| 11 uur | Buurtplein | 75 | Land, aan een verbonden pad |
| 15 uur | Werkplaats | 90 | Land, naast water én aan een pad |
| 20 uur en verder | Verbeteringen per gebouw | 10–60 | Op het gebouw |

Verbeteringen zijn ook een steigerproject: bloembakken (10), een uitbouw (30), een verdieping (60). Zo wordt je dorp rijker zonder dat de kaart volloopt.

Huizen kun je onbeperkt bijbouwen, dus hout blijft altijd ergens heen kunnen.

## 8. Bewoners en ketens

Bewoners geven het dorp leven, maar geen snelheid. Een minuut blijft één hout, hoeveel bewoners je ook hebt.

- **Start:** Teun en de tweede bewoner. Zij doen al het werk in de eerste uren.
- **Nieuwe bewoners:** elk nieuw huis brengt een bewoner. Die helpt zichtbaar mee (meer handen op de steiger), maar het werk gaat niet sneller.
- **Beroepen:** sommige gebouwen geven een beroep, alleen voor de sfeer en voor eigen taken in de terugblik:
  - werkplaats → timmerman;
  - bakkerij → bakker;
  - molen → molenaar.
- **Ketens:** graanakker → molen → bakkerij. Is de keten compleet, dan loopt de bakker 's ochtends met brood door het dorp. Dat levert geen inkomen op, want er is geen passief inkomen.
- **Bestemmingen:** bewoners wandelen tussen huizen, bakkerij, plein en het kampvuur, over verbonden paden en bruggen.

## 9. Vroeg stoppen, app dicht en randgevallen

- **Vroeg stoppen:** dat blok levert niets op, ook geen deel. De steiger houdt de voortgang van eerdere blokken; niets gaat achteruit. Stoppen vraagt één bevestiging: "Stoppen? Deze ronde levert dan geen hout op."
- **App dicht of scherm uit:** de app bewaart de start- en eindtijd van de ronde. Bij openen rekent hij uit wat er gebeurd is, en speelt dat af als terugblik. Een melding aan het eind is alleen een seintje.
- **Precies één keer belonen:** het afronden van een ronde en het bijschrijven van hout gebeuren samen, in één opslagstap per ronde. Een tweede keer openen beloont niet opnieuw.
- **Klok verzet:** als de eindtijd vóór de starttijd ligt of de ronde langer duurde dan gekozen, telt alleen de gekozen tijd.
- **Project weg tijdens het rusten:** tijdens het rusten kun je het project niet verplaatsen of opbergen. Paden leggen mag wel.
- **Verbinding verbreken:** haal je een pad of brug weg die gebouwen afsnijdt, dan komt er eerst een waarschuwing. De gebouwen blijven staan; bewoners gaan er alleen niet meer heen.
- **Minder beweging:** een instelling die de animaties tijdens het rusten stilzet en de terugblik inkort.
- **Accu:** tijdens het rusten tekent de kaart met een lage beeldsnelheid en gedimd.

## 10. Assets met prioriteit

| Prio | Asset | Waarvoor |
| --- | --- | --- |
| 1 | Steiger: bouwplek, fundering, skelet, dak (één tegel) | Elk project |
| 1 | Kampvuur in drie standen: fel, laag, smeulend | Het vuur als klok |
| 1 | Teun en tweede bewoner: zitten, opstaan, lopen, dragen, timmeren | Rusten en terugblik |
| 1 | Houtstapel in drie groottes | Spaarhout zichtbaar |
| 2 | Bostegels (2–3 varianten) en gekapte tegel met stronken | Kappen |
| 2 | Nevelrand | Verkennen |
| 2 | Bouwtekening (icoon) | Nieuw bouwplan |
| 2 | Bewoner: hakken, juichen | Kappen en terugblik |
| 3 | Bankje, klein huisje, buurtplein, werkplaats | Nieuwe bouwplannen |
| 3 | Verbeteringen: bloembakken, uitbouw, verdieping | Na de kernset |
| 3 | Beroepen: bakker, timmerman, molenaar | Leven in het dorp |

Bestaande assets die passen: trapgevel, bakkerij, molen met wieken, brug, graanakker, bomen, struweel, zwerfkeien, veldbloemen, kampvuur en Teun.

## 11. Bouwvolgorde in de app

Eerst de hele lus werkend met tijdelijke vormen (een grijs blok als steiger), daarna de echte assets.

1. **Opslag en ronde:** rondes (start, eind, minuten, status), houtstapel en totale minuten, in Expo SQLite, met een testknop "tijd versnellen" (1 minuut = 1 seconde).
2. **Paneel en rustboog:** stand A, B en C boven de kaart; de huidige gereedschapsbalk wordt het verborgen bouwlab.
3. **Projecten:** bouwstuk en plek kiezen, steiger met voortgang, afronden, spaarhout.
4. **Ontgrendelen:** de tabel uit 7, bouwtekening bij het kampvuur.
5. **Kappen en verkennen:** bos, stronken en nevel op de kaart; de startkaart.
6. **Terugblik:** de afgelopen ronde afspelen uit start- en eindtijd.
7. **Bewoners aan het werk:** taken en animaties, eerst met de bestaande loopanimatie.
8. **Randgevallen en tests:** vroeg stoppen, app dicht, dubbel openen, klok verzet.

## 12. Open beslissingen (met voorstel)

| Vraag | Voorstel |
| --- | --- |
| Eén munt of later een tweede (steen)? | Eén munt, hout. Een tweede pas als het spel er duidelijk beter van wordt. |
| Vroeg stoppen | Blok levert niets op, de steiger houdt eerdere voortgang. |
| Het vuur als klok | Ja, met de ring in het paneel als duidelijke klok ernaast. |
| Speelduur tot alles vrij | 40–60 rusturen, met de kernset in de eerste 5 uur. |
| Zijn de twee bewoners jullie tweeën? | Open: bepaalt of samen rusten later een functie wordt. |
| Scherm aan of op slot tijdens het rusten | Op slot aanmoedigen; de terugblik is de beloning. |
| Hex of vierkant raster | Hex houden; de regels uit het eerste plan werken ook op hex. |

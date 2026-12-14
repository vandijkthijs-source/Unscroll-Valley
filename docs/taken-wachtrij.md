# Stadje – taken en wachtrij

Status 13-12: gebouwd. Je zet eerst alles als schaduw neer; tijdens het rusten maken de bewoners het echt. Code: zie app/README.md, Waar zit wat.

Rusten levert geen hout meer op, maar **werk**: de tijd dat de bewoners zelf aan de slag gaan.

## Werk
- Een ronde levert per bewoner evenveel werkminuten op als je rust. 25 minuten rust met 2 bewoners is 50 werkminuten.
- Meer bewoners betekent meer werk per ronde. Een af Lindenhuisje geeft 2 bewoners erbij.
- Vroeg stoppen: wat af is blijft af; half werk en gesprokkeld hout van die ronde vervallen. Wat na een hele ronde half af is, houdt zijn voortgang.

## Taken
Elke taak kost werk en heeft soms grondstof nodig.

| Taak | Werk | Nodig | Levert |
|---|---|---|---|
| Boom kappen | 10 | – | 5 hout, stronk |
| Verkennen | 15 | – | 2 tegels uit de nevel |
| Lindenhuisje bouwen | 30 | 15 hout | 2 bewoners |
| Brug bouwen | 60 | 40 hout | oversteek |
| Stronk rooien | 5 | – | vrije tegel |

Hout wordt zo een echte grondstof: eerst kappen, dan bouwen.

## Wachtrij
- Bij het kampvuur tik je taken aan. Een taak op de kaart, zoals een boom of een bouwplek, kies je door erop te tikken.
- De rij staat als kaartjes boven de cirkel. Je kunt de volgorde slepen en een kaartje wegvegen.
- Op de rustcirkel staat per taak een markering waar hij af is. Je ziet bij het draaien dus meteen wat deze ronde haalt.
- Taken waarvoor het hout nog ontbreekt, wachten tot er genoeg is, bijvoorbeeld uit een kaptaak eerder in de rij.

## Uitvoering
- Elke vrije bewoner pakt de bovenste taak die hij kan doen. Twee bewoners kunnen samen aan één bouwtaak werken; die gaat dan twee keer zo snel.
- Tijdens het rusten zie je het op de kaart: bewoners lopen naar hun taak en hakken of timmeren daar. De animaties daarvoor zijn er al.
- Het afrekenen blijft puur en eenmalig, net als nu. Een simulatie in core/ verdeelt het werk minuut voor minuut over de bewoners.

## Bouwstappen
1. core/tasks.ts met werk, wachtrij, verdeling over bewoners en afrekenen, plus tests.
2. Rustcirkel met taakmarkeringen en een wachtrijstrook in het paneel.
3. Taken kiezen door op de kaart te tikken.
4. Bewoners zichtbaar aan hun taak tijdens het rusten.

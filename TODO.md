# Overdracht

Bijgewerkt op 13 december 2026.

- Rustplan in docs/rusten-en-progressie.md §10–11. Boswerk v03 heropend. Kap de bestaande vijf spelbomen, geen vollere tegels. ▶ op boom toont hakken, vallen, oppakken, dragen en neerleggen. GIF tests/boswerk/Houtkap_v03.gif.
- Boomgroei v02 heropend. Bij plaatsing 15 s aanplant en groei voor de vijf bestaande bomen. 🌱 herhaalt, ▶ toont houtkap. Alleen weergave, geen rustkosten. tests/boomgroei/Aanplant.gif.
- Rustlus in het startscenario (/?boskamp=1): core/rest.ts (hout, project, steiger, afrekenen, opslag), state/useRest.ts, ui/RestPanel.tsx (bij kampvuur/rusten/terug, knop snel = 1 min per s). Vuur, steiger en houtstapel volgen de ronde. Plannen: houtstapel 0, Lindenhuisje 15 hout bij 15 min, brug 50 bij 120 min. Rustcirkel (ui/RestDial.tsx): draaiknop 5–60 min, tik het vuur om te rusten, zwevend kaartje. Voorstel taken-wachtrij: docs/taken-wachtrij.md. Open: bewoners lopen tijdens rusten nog naar het vuur, volledige terugblik.
- core/forest.ts: zonder project 10 min per bereikbare boom, anders 15 min per twee nieuwe tegels. Nevel aan de rand. Stronken bebouwbaar tot volgende ronde. Terugblik toont eerste kap, aparte animatie zonder aanloop vanaf vuur. Live boscontrole open.
- Steiger v05 heropend. Zeven stadia incl. verbouwing. Bij 3 Skelet werken beide bewoners samen op schragen (1–300, 60 fps, sluitpose 301). Werkcamera actief. GIF tests/steiger/Samen_timmeren_v05.gif. Overzicht tests/steiger/Steiger_v05.png. Fases staan in de app als Het Lindenhuisje (uit v04, fase ‹ › in de selectiebalk, bewoners pas naar binnen vanaf Af). Werklus uit v05 gekoppeld bij Skelet en in ▶ Bekijk bouwen (render/buildPreview.ts); in browser 8082 bekeken. Brugfases B1–B7 als brug_*.glb, begaanbaar vanaf Af.
- Molen en brug v03 heropend. B3 heeft twee droge oevers (constraint Linkeroever, standaard rechts). App: brug_werk.glb uit v03 via export_bouw.py -- brug_werk. Bouwpreview kiest gezamenlijk bereikbare oever zonder doelbrug (core/meeting.ts). Werklus apart van wandelaars.

- De nieuwste bekende complete dorpsscène is Molenwaard v03 met molen, woonhuis, bakkerij, akker, brug, rivier, bomen en Teun.
- Houtstapel v01: drie groottes, zes zachte padaansluitingen. Stand volgt spaarhout in het boskamp.
- Kampvuur v05: fel, laag en smeulend met gelijke zitankers. Lus 1–120 op 60 fps. Volgt rusttimer.
- Boskamp v01 in Blender heropend en gecontroleerd. Web via /?boskamp=1 met aparte autosave en ingeklapt bouwmenu. Gewone route behoudt eerdere autosave. Webbundel, lint en tsc geslaagd. Live controle open (sandbox EPERM op localhost, browser onbereikbaar).
- Ontwikkelknoppen Praat en Kampvuur sturen het bestaande duo over vrij land en bruggen. Geen camerawissel. Routekeuze in core/meeting.ts, beweging in render/orders.ts.
- App maakt kapsels, gesprekken, zitposes en draaideuren uit bestaande GLB’s. Controleer na herexport met node tools/test-sitting.mjs vanuit app. Modellen en openingsbeeld bekeken in losse previews. Nog op toestel testen.
- Werkstanden van Molenwaard vóór de wissel bewaard in tests/dorp/Molenwaard_werksessie_131226.blend. Controleer die kopie vóór verder dorpswerk.

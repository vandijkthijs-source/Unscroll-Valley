# Bronbestanden en exports

Paden vanaf ~/Stadje/. Gebruik voor het hele dorp art/Stadje_Molenwaard_v03.blend, scène Stadje • Molenwaard. De losse studies kunnen oudere versies van andere gebouwen bevatten.

| Onderdeel | Bron onder art/ |
|---|---|
| Molen | molen/De_Zwaluw_v06.blend (spel), v07 (animatie met open kraam) |
| Woonhuis | woonhuis/De_Trapgevel_v07.blend |
| Bakkerij | bakkerij/Het_warme_brood_v01.blend |
| Graanveld | graan/Graanveld_v10.blend (vier tegels en aflevering bij de kraam), v08 (modellen) |
| Teun | stadje_teun.blend en Teun.glb |
| Kampvuur, drie brandstanden | Stadje_Kampvuur_v05.blend (app-export: export_assets.py -- kampvuur) |
| Houtstapels klein, middel en groot | Stadje_Houtstapel_v01.blend (app-export: export_assets.py -- houtstapel) |
| Steenstapel | Stadje_Steenstapel_v01.blend (npm run export-assets -- steenstapel) |
| Startscène | Stadje_Boskamp_v01.blend (kaart uit app/tools/export-boskamp.mjs plus kampvuur v04) |
| Lindenhuisje, bouw, verbouwing en werklus | Stadje_Steiger_v05.blend |
| Lindenhuisje in de app (zeven fase-GLB's) | Stadje_Steiger_v04.blend, export met `-- lindenhuisje` |
| Houtkap, stronken, nevel | Stadje_Boswerk_v03.blend · app/tools/export_bos.py en test-bos.mjs |
| Aanplant en groei | Stadje_Boomgroei_v02.blend · dezelfde export en controle als houtkap |
| Bouwreeksen molen en brug | Stadje_Molen_en_brug_v03.blend |
| Herenhuis met halsgevel en draaiende deur (collectie Herenhuis, deur frames 1–72) | Stadje_Herenhuis_v02.blend |
| Tien ambachtsgebouwen (zagerij t/m pakhuis), elk een eigen collectie | Stadje_Ambachten_v02.blend (v01 is de eenvoudige eerste versie) |
| Startershuisje Sprokkelhut | Stadje_Huizen_rij_v08_Woonhuizen.blend · vanuit app `npm run export-assets -- sprokkelhut` |
| Voedselkraam | Stadje_Voedsel_v03.blend · `npm run export-assets -- voedsel` |

- Tests en previews staan onder tests/. Dorpsrender in tests/graan/Dorp.png. Oudere previews tonen soms eerdere ontwerpen.
- De app gebruikt app/assets/models/*.glb en app/assets/icons/. Controleer de exportbron in app/tools/export_assets.py en app/tools/render_icons.py vóór herexport.
- Zie app/README.md voor de exportstappen. Controleer ook app/src/core/catalog.ts en app/src/render/models.generated.ts. Houd losse studies, dorpsversie en app-exports uit elkaar.

# Unscroll Valley

Voorheen Stadje. Open source: code MIT, art CC BY 4.0 (zie LICENSE en art/LICENSE.md).

Nederlandse cozy citybuilder voor mobiel. De app is een interactieve bouwsandbox met Expo, TypeScript en React Three Fiber. De speler bouwt vrij op een hexraster.

## Wereld
- Reguliere hexen met 1 Blender-eenheid tussen tegenoverliggende zijden. Anker in het midden op maaiveld Z=0.
- Orthografische camera, 45° horizontaal en 30° boven de horizon. Bij de oorspronkelijke schaal is een hex circa 128 × 74 px. De oude 128 × 64-ruit hoort bij de vierkante prototypekaart.
- De app gebruikt axiale coördinaten en bouwt water, oevers, paden en randen op basis van buren. Zie app/src/core/hex.ts en autotile.ts.
- Molenwaard is de Blender-demonstratie met 11 × 11 hexen. Eevee, 3200 × 1984, 256 px per hexbreedte, 60 fps, 64 samples, transparante PNG, motion blur uit. Omgeving 480 frames, rook 240, Teuns retourwandeling 5280. Geen dubbel eindframe.
- Bewegende onderdelen apart houden. Controleer anker, schaal, aansluitingen en animatielus.

- Openbare repo github.com/vandijkthijs-source/Unscroll-Valley, branch main. Renders in tests/ en Blender-reservekopieën blijven lokaal.

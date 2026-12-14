# Unscroll Valley

A cozy Dutch village on a hex map that grows while you stay off social media.

Pick how long you will stay off your socials. While you focus, your villagers fish, chat around
the campfire, lay paths and build. Every focused minute becomes ⏳ focus time to spend on new
houses, paths and bridges. At midnight they go to bed; the light follows the real clock.

*Een gezellig Nederlands dorpje dat groeit zolang jij van je socials af blijft.*

## Run it

```sh
cd app
npm install
npx expo start --web
```

Open `/?boskamp=1` for the game. Add `&nieuw=1` to start over from the campfire, or
`&klok=23:30` to try another time of day.

## Project

- `app/`: Expo, TypeScript and React Three Fiber. Game rules live in `app/src/core/`
  (pure and tested), rendering in `app/src/render/`, the interface in `app/src/ui/`.
  See `app/README.md`.
- `art/`: Blender sources for the buildings, trees, people and animations.
- Notes (in Dutch): `PROJECT.md`, `STYLE.md`, `ASSETS.md`, `TODO.md`, `AGENTS.md`.

Checks: `npm test`, `npx tsc --noEmit` and `npx eslint .` in `app/`.

## License

- Code: [MIT](LICENSE)
- Art (`art/`, and the models and icons in `app/assets/`): [CC BY 4.0](art/LICENSE.md)

Contributions are welcome.

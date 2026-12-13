// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // React Three Fiber: JSX-props zijn three.js-eigenschappen, geen DOM-attributen
    files: ['src/render/**/*.tsx'],
    rules: { 'react/no-unknown-property': 'off' },
  },
  {
    // assets (afbeeldingen, modellen) laad je in React Native met require()
    files: ['src/ui/icons.ts', 'src/render/models.generated.ts', '**/__tests__/**'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);

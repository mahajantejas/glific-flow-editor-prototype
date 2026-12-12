// Collects every t('…') in src into src/i18n/en/en.json. Run with: npm run extract-translations
export default {
  locales: ['en'],
  input: ['src/**/*.{ts,tsx}'],
  output: 'src/i18n/$LOCALE/$LOCALE.json',
  keySeparator: false,
  namespaceSeparator: false,
  pluralSeparator: false,
  contextSeparator: false,
  defaultValue: (_locale, _namespace, key) => key,
  sort: true,
  createOldCatalogs: false,
  keepRemoved: false,
};

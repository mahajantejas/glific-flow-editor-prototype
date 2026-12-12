// UI copy, set up the way glific-frontend does it: the key is the English sentence itself,
// and src/i18n/en/en.json lists every one. Add a language by adding src/i18n/<code>/<code>.json.
import i18n from 'i18next';

import en from './en/en.json';

i18n.init({
  resources: { en: { translation: en } },
  lng: 'en',
  fallbackLng: 'en',
  keySeparator: false,
  nsSeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false },
});

export default i18n;

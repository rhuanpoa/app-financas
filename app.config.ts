import type { ExpoConfig } from 'expo/config';

// No GitHub Pages o app é servido em https://<usuario>.github.io/<repositorio>/.
// O workflow de deploy define EXPO_BASE_URL=/<repositorio>; em desenvolvimento fica vazio.
const baseUrl = process.env.EXPO_BASE_URL || undefined;

const config: ExpoConfig = {
  name: 'Finanças',
  slug: 'app-financas',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'appfinancas',
  userInterfaceStyle: 'dark',
  backgroundColor: '#0A0C11',
  ios: {
    icon: './assets/expo.icon',
  },
  android: {
    adaptiveIcon: {
      backgroundColor: '#0A0C11',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    // SPA: um único index.html. O script tools/pos-build-web.mjs copia para 404.html
    // para que links diretos (ex.: /contas) funcionem no GitHub Pages.
    output: 'single',
    favicon: './assets/images/favicon.png',
    name: 'Finanças',
    themeColor: '#0A0C11',
    backgroundColor: '#0A0C11',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0A0C11',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    'expo-sqlite',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
    ...(baseUrl ? { baseUrl } : {}),
  },
};

export default config;

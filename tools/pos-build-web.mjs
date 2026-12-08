// Ajustes do build web (dist/) para o GitHub Pages e para instalar como app (PWA) no iPhone:
// - manifest.json + meta tags do iOS no index.html (respeitando o caminho base do Pages);
// - 404.html = index.html: o Pages serve o 404.html para rotas que não existem como arquivo,
//   e o expo-router resolve a rota no navegador (links diretos e recarregar a página funcionam);
// - .nojekyll: sem isso o Pages ignora pastas que começam com "_" (o Expo gera _expo/).
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const indexPath = join(dist, 'index.html');
const base = process.env.EXPO_BASE_URL || '';

if (!existsSync(indexPath)) {
  console.error('dist/index.html não encontrado. Rode "expo export -p web" antes.');
  process.exit(1);
}

// Ícone do app para a tela de início.
copyFileSync('assets/images/icon.png', join(dist, 'icon.png'));

const manifest = {
  name: 'Finanças',
  short_name: 'Finanças',
  lang: 'pt-BR',
  start_url: `${base}/`,
  scope: `${base}/`,
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0A0C11',
  theme_color: '#0A0C11',
  icons: [{ src: `${base}/icon.png`, sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
};
writeFileSync(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2));

const tags = [
  `<link rel="manifest" href="${base}/manifest.json">`,
  `<link rel="apple-touch-icon" href="${base}/icon.png">`,
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  // "black" (e não "black-translucent"): o iOS reserva a área do relógio/bateria e o app
  // começa logo abaixo dela. Com "translucent" o conteúdo ficava atrás da barra de status.
  '<meta name="apple-mobile-web-app-status-bar-style" content="black">',
  '<meta name="apple-mobile-web-app-title" content="Finanças">',
  // Encaixe na tela do iPhone instalado:
  // - fundo escuro em html/body (antes sobrava uma faixa branca embaixo);
  // - #root reserva a área do indicador de início (env(safe-area-inset-bottom)) com a cor
  //   da barra de abas, para ela não ficar por baixo do indicador;
  // - sem "bounce" da página inteira.
  `<style id="pwa-iphone">
      html, body { background-color: #0A0C11; overscroll-behavior: none; }
      #root {
        box-sizing: border-box;
        padding-bottom: env(safe-area-inset-bottom, 0px);
        background-color: #151922;
      }
    </style>`,
].join('\n    ');

let html = readFileSync(indexPath, 'utf8');
if (!html.includes('rel="manifest"')) {
  html = html.replace('</head>', `    ${tags}\n  </head>`);
}
html = html.replace('<html lang="en">', '<html lang="pt-BR">');
// viewport-fit=cover: a página ocupa a tela toda e o env(safe-area-inset-*) passa a valer.
html = html.replace(/<meta name="viewport" content="([^"]*)"/, (m, c) =>
  c.includes('viewport-fit') ? m : `<meta name="viewport" content="${c}, viewport-fit=cover"`,
);
writeFileSync(indexPath, html);

copyFileSync(indexPath, join(dist, '404.html'));
writeFileSync(join(dist, '.nojekyll'), '');
console.log(`Build web ajustado (base "${base || '/'}"): manifest, ícone, 404.html e .nojekyll.`);

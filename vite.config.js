import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import app from './app.config.js';

const DEMO = process.env.VITE_ALLOW_MOCK === '1';
const NAME = app.name + (DEMO ? '（示範）' : ''), SHORT = DEMO ? '王母宮示範' : app.shortName;
// Content-Security-Policy（只加在建置結果；開發伺服器需要 inline 腳本做熱更新）。
// - script：自己 + Google 登入（GIS）
// - connect：自己 + Apps Script（POST 會轉址到 script.googleusercontent.com）+ GIS
// - img：自己、data:、GIS 的帳號頭像
// - frame：GIS 登入視窗；style 的 'unsafe-inline'：GIS 按鈕需要
// frame-ancestors 不能用 meta 設定（GitHub Pages 也不能加標頭），不在這裡。
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: https://*.googleusercontent.com https://*.gstatic.com",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com https://accounts.google.com/gsi/",
  "frame-src https://accounts.google.com/gsi/",
  "font-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join('; ');
// index.html 的標題與主題色也用 app.config.js 的值
const appName = {
  name: 'app-name',
  transformIndexHtml: html => html
    .replace(/<title>.*?<\/title>/, `<title>${NAME}</title>`)
    .replace(/(apple-mobile-web-app-title" content=")[^"]*/, `$1${SHORT}`)
    .replace(/(theme-color" content=")[^"]*/, `$1${app.themeColor}`)
};
const cspPlugin = {
  name: 'csp-meta',
  apply: 'build',
  // 放在 charset 後面、所有 script 前面
  transformIndexHtml: {
    order: 'pre',
    handler: html => html.replace(/(<meta charset="utf-8" \/>)/, `$1\n  <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n  <meta name="referrer" content="strict-origin-when-cross-origin" />`)
  }
};

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    appName,
    cspPlugin,
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['logo-180.png'],
      manifest: {
        name: NAME,
        short_name: SHORT,
        description: app.description,
        lang: 'zh-Hant-TW',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f7f4ec',
        theme_color: app.themeColor,
        icons: [
          { src: 'logo-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'logo-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'logo-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // 新版下載好就立刻接手（不再卡在「等待啟用」：iOS 主畫面 App 很少真的關掉，舊版會一直跑）
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,png,svg}'],
        globIgnores: ['**/pdf*'], // PDF.js 很大，第一次預覽名冊時才下載
        navigateFallback: 'index.html',
        // 後端 API 與 Google 登入一律走網路，不快取
        navigateFallbackDenylist: [/^\/__/, /\/demo(\/|$)/]
      }
    })
  ]
});

# 王母宮活動報名

廟方人員使用的手機網頁 App（Vite + Preact，可加到主畫面）。這個專案只有畫面程式，不含信眾資料、金鑰或後端程式。

示範版：https://eric911031.github.io/wangmugong-app/demo/ （人名和資料都是虛構的，只存在你的瀏覽器）

## 開發

```
npm ci
npm run dev          # http://localhost:5173 ，沒有設定後端時用虛構資料
npm test             # 計價、生日、分組規則
npm run test:e2e     # 瀏覽器測試，需要先建置並開好預覽，見 tests/e2e.cjs 開頭
```

## 部署

推到 `main` 會先測試再發布到 GitHub Pages：根目錄是連後端的版本（要登入），`demo/` 是示範版。
後端網址、用戶端 ID（都是公開值）和「測試版」標示在 `src/config.js`。 版本號和 App 裡的更新日誌在 `src/changelog.js`，每次發布都要在最上面加一筆，並把 `package.json`、`package-lock.json` 的 version 改成一樣。

請勿把用戶端密鑰、信眾資料或後端金鑰放進這個專案。

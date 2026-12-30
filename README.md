# 王母宮活動報名

廟方人員使用的手機網頁 App（Vite + Preact，可加到主畫面）。這個專案只有畫面程式，不含信眾資料、金鑰或後端程式。

示範版：https://eric911031.github.io/wangmugong-app/ （人名和資料都是虛構的，只存在你的瀏覽器）

## 開發

```
npm ci
npm run dev          # http://localhost:5173 ，沒有設定後端時用虛構資料
npm test             # 計價、生日、分組規則
npm run test:e2e     # 瀏覽器測試，需要先建置並開好預覽，見 tests/e2e.cjs 開頭
```

## 部署

推到 `main` 會先測試再發布到 GitHub Pages。兩個 repository variables 決定版本：

| 變數 | 說明 |
|---|---|
| `VITE_API_URL` | 後端網址。空白時發布示範版 |
| `VITE_GOOGLE_CLIENT_ID` | Google 登入的用戶端 ID（公開值，不是密鑰） |

請勿把用戶端密鑰、信眾資料或後端金鑰放進這個專案。

# 我們的旅行

兩個人一起用的旅遊規劃網頁，手機優先設計，可「加入主畫面」當 App 用。

## 功能

| 分頁 | 內容 |
| --- | --- |
| **總覽** | 出發倒數 / 旅程第幾天、當地天氣預報、花費 / 行李 / 想去統計、今天的行程、接下來的預訂 |
| **行程** | 每天一欄的時間軸、類型分類、完成打勾；貼上 Google 地圖連結自動帶入名稱、一鍵開啟；景點之間顯示距離與步行時間、一鍵查路線；「當天路線」一次導航全部景點 |
| **記帳** | 多幣別（自動抓匯率換算）、誰付的 / 誰分攤、自動算出誰該給誰多少、預算進度、分類統計 |
| **清單** | 行李清單（分類、誰負責帶、一鍵套用常用清單）、想去清單（美食 / 景點 / 購物，可一鍵排進行程） |
| **更多** | 機票 / 飯店 / 車票訂位代號（點一下複製）、邀請旅伴、編輯旅程、匯率、明暗模式 |

- **Google 登入**，兩個人的手機**即時同步**（Google Cloud Firestore）
- **明暗模式**：跟隨系統 / 淺色 / 深色，右上角一鍵切換
- 離線也能看（Firestore 離線快取 + Service Worker）
- 沒設定 Firebase 時自動進入**示範模式**（附一趟京都範例旅程），資料只存本機

## 架構

```
GitHub repo ──(push 自動部署)──▶ Render 靜態網站 ──▶ 手機瀏覽器
                                                      │
                                    Google 登入 + 讀寫資料（即時同步）
                                                      ▼
                                   Google Cloud Firestore（透過 Firebase）
```

- **Render** 只負責把 HTML / CSS / JS 送到手機，不需要後端程式、也不用放任何密碼。
- **資料庫是 Google Cloud Firestore**：Firebase 專案本身就是一個 Google Cloud 專案，
  在 [Google Cloud Console](https://console.cloud.google.com/firestore) 也看得到同一個資料庫。
- 手機上的網頁直接連 Firestore，所以兩個人改東西會**即時**同步，不用經過 Render。

## 1. 設定 Firebase / Google Cloud（約 10 分鐘，免費方案就夠）

1. 到 <https://console.firebase.google.com> → **新增專案**（也可以選既有的 Google Cloud 專案；Google Analytics 可以關掉）。
2. 專案首頁點 **`</>` 網頁** 新增應用程式 → 複製畫面上的 `firebaseConfig`，
   貼到 [`js/firebase-config.js`](js/firebase-config.js)。
3. 左側 **Authentication** → 開始使用 → **Sign-in method** → 啟用 **Google**。
4. 左側 **Firestore Database** → 建立資料庫 → 位置選 `asia-east1`（台灣）→ 以**正式版模式**啟動。
5. Firestore → **規則** 分頁 → 把 [`firestore.rules`](firestore.rules) 全部貼上 → **發布**。
6. Authentication → **設定** → **授權網域** → 加入 Render 給你的網域（例如 `couple-trip.onrender.com`）。
   `localhost` 預設就有。

> `firebaseConfig` 裡的 apiKey 本來就是公開在前端的，不是密碼，可以放心 commit 到 GitHub；
> 資料安全由 `firestore.rules` 把關：只有旅程成員能讀寫，旅伴必須拿到邀請連結並登入才能加入。

## 2. 推到 GitHub

```powershell
git init
git add .
git commit -m "我們的旅行"
gh repo create couple-trip --public --source . --push
```

（repo 要設 private 也可以，Render 能讀 private repo。）

## 3. 用 Render 部署

1. 到 <https://dashboard.render.com> → **New** → **Blueprint** → 連結剛剛的 GitHub repo。
   Render 會讀 [`render.yaml`](render.yaml)，自動建立一個 **Static Site**（不需要 build）。
   - 或手動：**New → Static Site** → 選 repo → Build Command 留空 → Publish Directory 填 `.`
2. 部署完成會得到網址，例如 `https://couple-trip.onrender.com`。
3. 把這個網域加到 Firebase 的 **授權網域**（上面第 6 步），Google 登入才會成功。
4. 之後每次 `git push`，Render 都會自動重新部署。

Render 的靜態網站是免費的，而且不會像免費的 Web Service 那樣閒置後休眠。

## 本機測試

ES 模組不能用 `file://` 直接開，要用本機伺服器：

```powershell
python -m http.server 8080
```

然後開 <http://localhost:8080>。

## 圖示

所有圖示都來自開源的 [Lucide Icons](https://lucide.dev)（ISC 授權，授權全文在
[`icons/lucide/LICENSE`](icons/lucide/LICENSE)），SVG 檔已下載到 `icons/lucide/`，
不依賴任何外部 CDN。網頁使用的是合併後的 `icons/sprite.svg`。

新增圖示：

1. 到 <https://lucide.dev/icons> 找到想要的圖示名稱（例如 `bus`）。
2. 下載 SVG 放進 `icons/lucide/bus.svg`：
   ```powershell
   curl.exe -o icons/lucide/bus.svg https://cdn.jsdelivr.net/npm/lucide-static@1.84.0/icons/bus.svg
   ```
3. 重新產生 sprite：
   ```powershell
   node tools/build-icons.mjs
   ```
4. 在 `js/app.js` 用 `icon('bus')`。

## 景點距離怎麼算

- 貼上的 Google 地圖連結如果含座標（完整網址裡的 `!3d…!4d…` 或 `@緯度,經度`），就直接用連結的座標，最準。
- 手機「分享」出來的短網址（`maps.app.goo.gl/…`）網頁讀不到座標，會改用「地點」名稱，
  在目的地附近向 [OpenStreetMap Nominatim](https://nominatim.org) 查座標（免金鑰，每秒最多查 1 筆）。
- 查到的座標會存進資料庫，兩支手機共用，不會重複查詢。
- 顯示的是**直線距離**；2 公里內估算步行時間，更遠建議搭車。實際交通時間請點「路線」用 Google 地圖查看。

## 使用小提醒

- 手機用 Safari / Chrome 打開 → 分享 → **加入主畫面**，就像 App 一樣全螢幕。
- **LINE / IG 內建瀏覽器不能用 Google 登入**。邀請連結已加上 `openExternalBrowser=1`，
  在 LINE 點開會自動跳到外部瀏覽器。
- 邀請旅伴：旅程 → 總覽「邀請旅伴」或 更多 → 旅伴 → 邀請，把連結傳給對方即可。

## 檔案結構

```
index.html             入口
css/style.css          樣式（明暗主題變數、手機版面）
js/app.js              畫面與互動
js/store.js            資料層（Firestore / 示範模式）
js/firebase-config.js  Firebase 設定（自己填）
firestore.rules        Firestore 安全規則
icons/lucide/          Lucide 原始 SVG + LICENSE
icons/sprite.svg       合併後的圖示（由 tools/build-icons.mjs 產生）
icon.svg               App 圖示（用 Lucide 圖形組成）
render.yaml            Render 部署設定
sw.js / manifest       PWA（加入主畫面、離線）
```

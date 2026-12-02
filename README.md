# DJ_Travel

兩個人一起用的旅遊規劃網頁，手機優先設計，可「加入主畫面」當 App 用。

## 功能

| 分頁 | 內容 |
| --- | --- |
| **總覽** | 出發倒數 / 旅程第幾天、當地天氣預報、花費 / 行李 / 想去統計、今天的行程、接下來的預訂 |
| **行程** | 每天一欄的時間軸、類型分類、完成打勾；貼上 Google 地圖連結自動帶入名稱、一鍵開啟；景點之間顯示距離與步行時間、一鍵查路線；同一時段可放多個備選行程（二選一、三選一），各自顯示從上一站過去多久，決定後再選；整體延後 / 提前時間；「當天路線」一次導航全部景點 |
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
git commit -m "DJ_Travel"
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

精準度由高到低：

1. **完整 Google 地圖網址**：直接讀網址裡的 `!3d緯度!4d經度`（店家本身的座標），最準。
2. **短網址**（手機「分享」出來的 `maps.app.goo.gl/…`）：交給「短網址解析服務」換成完整網址，一樣精準。
   瀏覽器因為安全限制（CORS）讀不到短網址的轉址，所以需要這個小服務。
3. **只有名稱**：用「地點」（沒填就用標題）在目的地附近向
   [OpenStreetMap Nominatim](https://nominatim.org) 查座標。知名景點很準，小店常常查不到；
   查到的位置離目的地或其他景點太遠會直接放棄，顯示「找不到」，不會給錯的距離。

查到的座標會存進資料庫，兩支手機共用，不會重複查詢。
時間依旅程的「主要交通」估算（更多 › 編輯旅程可改），預設**走路 + 騎機車**：
1 公里內算走路（時速約 4.5 公里），更遠算騎機車（市區平均時速約 25 公里，加 3 分鐘停車），3 公里內會順便列出走路要多久。也可以改成騎腳踏車、只走路或大眾運輸。
距離以直線乘上 1.3 估算實際路程，只是粗估；實際路線請點「路線」用 Google 地圖查看（Google 地圖網址不支援機車，會用開車規劃，手機 App 裡可切換成兩輪車）。

### 短網址解析服務（Render 免費 Web Service）

程式在 [`resolver/server.mjs`](resolver/server.mjs)，不需要安裝任何套件。
只接受 Google 地圖短網址、只讀轉址標頭，不能被拿來當代理。

1. Render → **New → Web Service** → 選這個 repo。
2. 設定：

   | 欄位 | 值 |
   | --- | --- |
   | Name | `travel-v2-resolver` |
   | Language | Node |
   | Build Command | `echo ok` |
   | Start Command | `node resolver/server.mjs` |
   | Instance Type | Free |

   （用 Blueprint 部署的話，`render.yaml` 已經寫好，會自動建立。）
3. 部署完會得到網址，例如 `https://travel-v2-resolver.onrender.com`，
   打開 `…/health` 看到 `{"ok":true}` 就成功了。
4. 把網址填進 [`js/app-config.js`](js/app-config.js) 的 `RESOLVER_URL`，push。

免費的 Web Service 閒置 15 分鐘會休眠，休眠後第一次解析要等 30～60 秒（畫面會顯示「計算距離中…」），
之後就很快。只影響距離計算，不影響網站本身的速度。

（選用）在服務的 Environment 加 `ALLOWED_ORIGINS=https://你的網站.onrender.com`，只讓自己的網站呼叫。

### 中央氣象署天氣預報（台灣行程）

目的地在台灣時，總覽的天氣會改用[中央氣象署開放資料](https://opendata.cwa.gov.tw)的
**鄉鎮天氣預報（未來 1 週）**，比全球模型準；7 天以外和國外行程仍用 Open-Meteo。

金鑰**不要**寫進程式碼或 commit 到 GitHub，放在 Render 的環境變數：

1. Render → `travel-v2-resolver` → **Environment** → **Add Environment Variable**
2. Key：`CWA_API_KEY`，Value：你的授權碼（`CWA-` 開頭那串）
3. 儲存後服務會自動重新部署。打開 `…/health` 看到 `"weather":true` 就成功了。

金鑰外流時，到氣象署開放資料平台的會員頁重新產生一組，再更新這個環境變數即可。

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

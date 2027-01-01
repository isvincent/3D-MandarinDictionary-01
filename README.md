# 字裡行間｜智慧國語辭典

以教育部四部國語辭典的公眾授權資料製作的查詢與閱讀工具。共 164,104 個詞目，可安裝成 App，也可離線使用。純 HTML、CSS 與 JavaScript，不需要伺服器程式或資料庫。

**線上使用：<https://isvincent.github.io/3D-MandarinDictionary-01/>**

![電腦版首頁](docs/images/desktop.png)

| 書證索引 | 手機版 |
| --- | --- |
| ![書證索引](docs/images/books.png) | <img src="docs/images/mobile.png" alt="手機版詞條" width="260"> |

## 功能

| 功能 | 說明 |
| --- | --- |
| 辭典查詢 | 詞目、注音、漢語拼音、釋義全文、相似詞、相反詞，可加上字數、部首、筆畫、平仄條件 |
| 詞條 | 簡編本、重編本、小字典、成語典四典切換或並列對照。田字格詞頭與直排注音 |
| 文章查詞 | 貼上文章，點任一個詞就查，可逐字查或自選範圍 |
| 書證索引 | 選一本書或一位作者，反查重編本引用它說明了哪些詞，並讀到原句 |
| 部首索引、押韻找詞 | 214 部首；依現代國語韻母找押韻的詞 |
| 詞表製作 | 一次查多個詞，可列印、複製或下載 CSV，自動附出處 |
| 我的詞本 | 收藏、筆記、查詢紀錄、翻卡複習、匯出文字檔 |

### 搜尋符號

相容教育部《重編國語辭典修訂本》官網的快速檢索符號，並加上 `？`。

| 輸入 | 找到 |
| --- | --- |
| `學*`、`*學` | 「學」開頭、「學」結尾的詞 |
| `一？一？` | 一個？代表一個字 |
| `=七` | 只有「七」 |
| `^八 ~3` | 「八」開頭的三字詞 |
| `^2八 ~4` | 第二字是「八」的四字詞 |
| `七*八`、`八.子` | 中間隔任意個字、中間隔一個字 |
| `七 八`、`七\|八`、`三 -七` | 同時有、有其中一個、有「三」沒有「七」 |
| `ㄒㄧㄤ,ㄐㄧㄠ`、`xiang1,jiao1` | 有這兩個相連的音 |
| `1234` | 聲調依序為一、二、三、四聲 |

## 使用方式

### 在自己的電腦執行

網站要透過網站伺服器開啟，直接點兩下 `index.html` 不會有資料。

```bash
python -m http.server 8000
```

再用瀏覽器開啟 <http://localhost:8000>。

### 部署到 GitHub Pages

1. 開啟 Repo 的 **Settings → Pages**。
2. **Source** 選 **Deploy from a branch**，**Branch** 選 `main` 與 `/ (root)`，按 **Save**。
3. 完成後網址為 `https://<帳號>.github.io/3D-MandarinDictionary-01/`。

免費帳號的 Repo 需設為公開，才能使用 GitHub Pages。程式全部使用相對路徑，也可放到其他靜態網站空間；PWA 功能需要 HTTPS。

### 安裝成 App 與離線使用

- **Chrome、Edge、Android**：到網站的「設定」按「安裝到這部裝置」，或使用瀏覽器選單的安裝功能。
- **iPhone、iPad**：在 Safari 按「分享」，再選「加入主畫面」。
- **離線**：到「設定」按「下載離線資料」（約 35 MB），看到「四典離線資料已備妥」後，斷網也能查詢。

## RWD 與 PWA

| 螢幕 | 版面 |
| --- | --- |
| 380 px 以下 | 縮小按鈕與注音鍵盤間距 |
| 620 px 以下 | 單欄；搜尋方式獨立一行；詞表改為逐詞卡片 |
| 621–860 px | 單欄，探索清單分兩欄置於詞條下方 |
| 861–1080 px | 詞條與側欄並排，導覽收進選單 |
| 1081 px 以上 | 完整導覽列 |
| 1680 px 以上 | 加寬內容與側欄 |

手機橫放時會壓低橫幅。觸控裝置會放大點選範圍，並避開瀏海與圓角區域。

PWA 由 `manifest.webmanifest`（名稱、圖示、捷徑、安裝截圖）與 `sw.js`（快取）組成。介面檔先連網、斷網用快取；辭典資料先用快取，檔案網址帶有版本號，更換資料時會自動重抓。

## 檔案架構

```text
3D-MandarinDictionary-01/
├─ index.html              首頁（唯一的網頁，各功能以 #/ 網址切換）
├─ manifest.webmanifest    PWA 設定
├─ sw.js                   Service Worker，必須放在根目錄
├─ .nojekyll               讓 GitHub Pages 原樣提供檔案
├─ css/app.css             樣式與 RWD
├─ js/
│  ├─ engine.js            搜尋引擎（不依賴畫面）
│  └─ app.js               畫面、操作、安裝與離線下載
├─ images/landscape.svg    首頁水墨山水
├─ icons/                  網站與 App 圖示
├─ data/
│  ├─ meta.json            版本、欄位、分片數
│  ├─ words.bin 等         詞目、讀音、單字、書證索引（gzip）
│  └─ s/0.bin–255.bin      詞條內容，分 256 片
├─ license/                教育部四部辭典使用說明
├─ docs/                   設計腳本與截圖
└─ tools/                  資料建置、測試與打包程式
```

## 更新辭典資料

需要 Python 3（`pip install openpyxl`）與 Node.js。

1. 從[教育部國語辭典公眾授權網](https://language.moe.gov.tw/001/Upload/Files/site_content/M0001/respub/index.html)下載四部辭典的文字資料 zip，放進 `source/`（此資料夾不納入版本庫）。
2. 依序執行：

```bash
python tools/build.py
node tools/test.js
```

`build.py` 會產生 `data/`。`test.js` 會核對筆數並驗證官網說明頁的檢索範例；資料改版後筆數會不同，核對無誤再更新測試中的預期值。

要製作不需網站伺服器、點兩下就能開的單一 HTML，執行 `python tools/bundle.py`，成品在 `dist/`（約 48 MB，不納入版本庫）。

## 隱私

收藏、筆記與查詢紀錄只存在使用者的瀏覽器，貼入的文章不會上傳。共用電腦請在離開前到「設定」清除個人資料。

## 資料來源與授權

辭典內容的著作權屬中華民國教育部（Ministry of Education, R.O.C.），依[創用 CC 姓名標示－禁止改作 3.0 臺灣](https://creativecommons.org/licenses/by-nd/3.0/tw/legalcode)授權使用。

| 辭典 | 版本編號 | 資料列 | 使用說明 |
| --- | --- | ---: | --- |
| [《重編國語辭典修訂本》](https://dict.revised.moe.edu.tw/) | 2015_20260929 | 163,909 | [PDF](license/reviseddict_10312.pdf) |
| [《國語辭典簡編本》](https://dict.concised.moe.edu.tw/) | 2014_20260929 | 45,178 | [PDF](license/conciseddict_10312.pdf) |
| [《國語小字典》](https://dict.mini.moe.edu.tw/) | 2019_20260929 | 4,719 | [PDF](license/minidict_10312.pdf) |
| [《成語典》](https://dict.idioms.moe.edu.tw/) | 2020_20260929 | 5,489 | [PDF](license/idiomsdict_10409.pdf) |

再散布時須保留上述標示與使用說明，且不得修改詞目、音讀、釋義等內容，或轉為簡化字。

本站為獨立製作的查詢工具，並非教育部官方網站。

## 已知限制

- 只含文字資料，沒有官方錄音、字圖與筆順。教育部造字以虛線框標示，請至官方辭典查看字形。
- 官網的「義類檢索」與「形構查詢」沒有公開資料，無法提供。
- 書證索引由程式擷取書名與作者，少數可能誤判。
- 朗讀使用裝置的合成語音，多音字可能讀錯。
- 田字格使用裝置內建的標楷體，沒有該字型時會改用其他字型。

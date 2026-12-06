# Защитено теглене — публикуване на 6106.bg

Проектът вече включва React интерфейс и ASP.NET Core 10 backend в `server/`.
Защитеното теглене изисква този backend. Само `dist` или GitHub Pages не могат да приемат POST кода и да пазят сесия.

## Пакет

На машината за компилация: Node.js с npm, .NET 10 SDK и Chromium за съществуващия Puppeteer prerender.

```powershell
.\Publish-IIS.ps1
```

Готовият пакет е `artifacts/iis`. Качете **цялото съдържание** в IIS директорията на сайта, включително генерирания `web.config`, DLL и `wwwroot`.
Не качвайте стария коренен `web.config` или `public/web.config` върху генерирания. Старите правила за SPA rewrite не се използват — маршрутите се обслужват от ASP.NET.
Съществуващите статични страници остават в wwwroot. При първоначално преминаване от статичното публикуване архивирайте старото съдържание; root директорията трябва да съдържа новия ASP.NET пакет.

На IIS сървъра: .NET 10 Hosting Bundle, HTTPS binding за 6106.bg, Application Pool → No Managed Code, **Maximum Worker Processes = 1**.
При преминаването към ASP.NET премахнете старите SPA rewrite правила на ниво сайт/наследена конфигурация, ако има такива.

## Настройки само на сървъра

До `Taxi6106.Web.dll` създайте `appsettings.Production.json` (не във wwwroot):

```json
{
  "DRAW_WEBSITE_TOKEN": "СЪЩИЯТ_СЕКРЕТ_КАТО_В_CAMPAIGN_API",
  "Raffle": {
    "ApiBaseUrl": "https://ntaxi-campaign.st-soft.eu/",
    "WebsiteOrigin": "https://6106.bg",
    "AllowedMonitorOrigins": [
      "https://АДРЕСЪТ-НА-ПРОДУКЦИОННИЯ-MONITOR",
      "https://localhost:7019"
    ]
  }
}
```

Заменете адреса на продукционния Monitor с точния му origin (схема + домейн + порт, без път). Localhost е само за тестовия Monitor и може да се премахне след теста.
Алтернатива за секрета е сървърна environment variable `DRAW_WEBSITE_TOKEN`. Не използвайте префикс `VITE_` и не го добавяйте в React `.env`.
В рекламното API същата стойност е `Campaign:DrawWebsiteToken`, а `Campaign:DrawWebsiteOrigin` е `https://6106.bg`.
В Monitor `Raffle:Branches:NTaxi:DrawPageUrl` остава `https://6106.bg/tombola/draw`.
След настройките рестартирайте Application Pool. При липсващ секрет или празен списък Monitor origins backend-ът отказва да стартира.

## Поведение и проверка

- Без сесия GET `/tombola/draw` → 403. Това е очаквано; страницата се отваря от Monitor.
- Monitor POST-ва `drawCode`. Backend-ът проверява Origin и обменя кода през `/raffle/draw-session/exchange`.
- API токенът остава в сървърната памет. Браузърът получава случаен session-ID в Secure/HttpOnly/SameSite=Lax cookie и 303 към чистия URL.
- React зарежда `/api/tombola/draw/state`. Наградите и requestId идват от сесията; URL параметри за кампания/токен не се използват.
- Бутоните извикват `/api/tombola/draw/shuffle` и `/finish` с cookie и CSRF. Backend-ът използва сесийните методи на Campaign API.
- Победител се показва само след потвърден `/finish`. При грешка повторението използва същия roundId. Следващата награда запазва своя requestId.
- При презареждане номинирана награда се възстановява с „Разбъркай“ със същия requestId. При вече приключила награда „Покажи печелившия“ извлича същия записан резултат.
- Сесията е до 15 минути, без удължаване. При изтичане или рестарт на backend-а отворете отново от Monitor — планът/победителят остават в Campaign DB.
- Хранилището е server-side memory, за **един IIS worker / една инстанция**. За няколко инстанции е нужно общо distributed cache + споделени Data Protection keys.
- Статичното публикуване има отказ за защитените маршрути, вместо да показва незащитен интерфейс.

Автоматична проверка с фалшиво API, без реално теглене и без промени в production:

```powershell
python server/tests/session-flow.py
```

GitHub Pages workflow остава само за публичния статичен сайт; той не публикува защитеното теглене. За IIS използвайте `Publish-IIS.ps1`.

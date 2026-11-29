# Моя мастерская

Начните с [PROJECT_STATUS.md](PROJECT_STATUS.md). В нём указаны рабочая ветка Android, проверенный выпуск, функции и границы резервных копий. Требования находятся в [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md), карта кода — в [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), правила интерфейса — в [docs/DESIGN.md](docs/DESIGN.md), подготовка нового компьютера — в [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Начало сессии

На подготовленном ноутбуке рабочая копия находится в `C:\Projects\restoration-calc`. У Android и сайта разные ветки. На 30 ноября 2026 года Android продолжается в `work/material-mixing`, сайт публикуется из `main`. В PowerShell из корня проекта выполните:

```powershell
git status --short --branch
git fetch origin
git worktree list
git branch -avv
git log -5 --oneline --decorate origin/work/material-mixing
git show origin/work/material-mixing:PROJECT_STATUS.md
```

Сверьте HEAD, локальные коммиты и ожидаемую рабочую ветку. Если ветка переехала, проверьте историю и открытые PR. Для новой задачи выберите отдельное имя и проверенную исходную версию. Например, следующая команда создаст независимую копию от актуальной Android-линии, даже если на ноутбуке открыт сайт или есть незаконченные правки:

```powershell
git worktree add -b work/my-task ..\workshop-my-task origin/work/material-mixing
Set-Location ..\workshop-my-task
.\dev.ps1 doctor
```

Если задача продолжает незаписанную работу мастера или уже начатую ветку, сначала сверьте её изменения и основание. Публичную линию сайта обновляют после отдельной приёмки.

## Где менять код

| Задача | Исходники от корня |
| --- | --- |
| Экраны APK, навигация, оформление | `android-app/mobile/ui/`, `android-app/mobile/workshop.css` |
| Команды заказа, время и деньги | `android-app/mobile/work/model.js` |
| Транзакции, JSON и связь с подробным расчётом | `android-app/mobile/work/store.js`, `backup.js`, `files.js`, `legacy.js` в той же папке |
| Рецепт, площадь для замеса и округление | `android-app/mobile/work/mix.js`, `android-app/mobile/ui/mix.js`, `android-app/tests/mix.test.mjs` |
| Быстрый расчёт, общие формулы и контуры | `android-app/mobile/ui/quickcalc.js`, `js/calc.js`, `js/diagram.js`, `tests/calc.test.mjs` |
| Подробный калькулятор и упаковка | `js/app.js`, `js/cost.js`, `css/`, `index.html`, `android-app/mobile/calculator.html`, `android-app/scripts/copy-web.mjs` |
| Android и приёмка | `android-app/android/`, `android-app/tests/`, `android-app/scripts/`, `tools/workshop.py`, `.github/workflows/android.yml` |

Редактируйте исходники. Сборка заново создаёт `android-app/www/` и Android assets. Сохраняйте applicationId, origin WebView, единицы измерения и читаемость существующих записей. Изменения IndexedDB и общих формул проверяйте на прежней записи или контрольном расчёте. Для работы над общим редактором сверяйте обе точки входа и версию ресурсов PWA. Изменение в Android-ветке попадает на сайт только после переноса в его ветку.

## Завершение задачи

1. Для быстрой проверки запустите `.\dev.ps1 test`. После изменения экрана или упаковки выполните `.\dev.ps1 verify` и проверьте нужный сценарий на `Workshop_QA_API34`. В полном цикле уже есть системный Android Back и авиарежим. Отдельный повтор запускает `.\dev.ps1 native`.
2. Посмотрите `artifacts/runs/<запуск>/report.json`, журнал и при необходимости снимок и XML. Тестовые данные — вымышленные. Ключи подписи, токены, данные клиентов, APK и отчёты хранятся вне Git.
3. Проверьте `git diff --check` и состав коммита. Отправьте согласованные изменения обычным push. Сверьте опубликованный коммит с рабочей копией. Отдельное согласование требуется для объединения в стабильную линию и публикации выпуска.
4. После значимого изменения обновите [состояние](PROJECT_STATUS.md), [журнал](CHANGELOG.md) и затронутое руководство. Зафиксируйте сценарий, результат, оставшуюся проверку и, если выпуск менялся, его версию, код, коммит и SHA-256 APK. При переносе рабочей ветки обновите также ссылки для входа из нового чата.

# AgroScanKG

- Сверяй объём изменений с [планом разработки](docs/ROADMAP.md). После проверки обновляй [статус реализации](docs/IMPLEMENTATION_STATUS.md) и фиксируй запущенные проверки.
- Используй строгий TypeScript. Храни правила валидации, расчёты, политику доступа и проверку ссылок вне компонентов. Сохраняй читаемые формы и семантическую разметку.
- Используй общее типизированное хранилище для обзора, списков и карточек. Проверяй принадлежность организации при чтении и записи, а также целостность связей при изменении и архивировании.
- Помечай синтетические данные и демонстрационный вход. Используй браузерное хранилище только для демонстрационных данных. Подключение реальных данных требует серверной аутентификации, авторизации и изоляции организаций.
- Поддерживай русский, кыргызский и английский через словари. Форматируй суммы в KGS и даты рабочего пространства в Asia/Bishkek. Храни даты и коды состояний независимо от локали.
- Для YUNTANG YT-TRX60 фиксируй отдельно факты с шильдика, документированные возможности и подтверждённые результаты испытаний. Специальный импорт добавляй на основе реального файла и согласованного сопоставления единиц.
- Для результатов анализа сохраняй показатель, единицу, методику и происхождение. Для карт различай измерения в точках и расчётные поверхности. Публикация агрономических правил требует проверки профильным специалистом.
- Сохраняй исходную презентацию. Изменения в репозитории оставляй локально до отдельного согласования публикации или подключения платных сервисов.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

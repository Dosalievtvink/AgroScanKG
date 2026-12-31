# AgroScanKG

[Открыть AgroScanKG на Vercel](https://agroscankg.vercel.app)

AgroScanKG поддерживает рабочий кабинет для агрохимических обследований и демо с синтетическими данными. Рабочие записи сохраняются в PostgreSQL. Данные демо хранятся в IndexedDB текущего браузера.

## Запуск

Требуется Node.js 20.19 или новее. При разработке используется Node.js 24.

```powershell
npm ci
npm run dev
```

Откройте [http://localhost:3000](http://localhost:3000), выберите организацию и роль, затем нажмите «Войти в демо».

Для рабочего кабинета настройте окружение PostgreSQL, примените миграции и активируйте приглашение. Рабочий вход доступен по маршруту `/work/login`. [Настройка базы и входа](docs/POSTGRESQL.md)

## Проверки

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Исходные записи синтетические. Можно пройти цепочку «клиент → хозяйство → поле → заказ → образец» и вернуться к тем же данным после перезагрузки. Демонстрационный вход и смена роли предназначены для проверки сценариев в браузере.

## Документация

- [Статус реализации](docs/IMPLEMENTATION_STATUS.md)
- [Покрытие всех 56 разделов ТЗ](docs/SPEC_COVERAGE.md)
- [Настройка PostgreSQL](docs/POSTGRESQL.md)
- [Архитектура](docs/ARCHITECTURE.md)
- [Модель данных](docs/DATA_MODEL.md)
- [План работ](docs/ROADMAP.md)
- [Контракт будущего API](docs/API_CONTRACT.md)
- [Дизайн-система](docs/DESIGN_SYSTEM.md)
- [Проверки](docs/TESTING.md)

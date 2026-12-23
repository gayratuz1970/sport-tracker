# 🌿 ЗОЖ Трекер (Sport Tracker)

Веб-приложение для отслеживания режима дня, питания, тренировок, сна, веса и прогресса с поддержкой светлой/тёмной темы и персональными аккаунтами.

## 🚀 Демо (Vercel)
- **Live URL:** https://sport-tracker-livid-sigma.vercel.app

## 📦 Стек
- **Frontend:** HTML5, CSS3, Vanilla JS (многостраничная структура + `localStorage` кэш)
- **Backend:** Node.js (`server.js`, Vercel Serverless `api/index.js`)
- **База данных:** Turso (libSQL) / локальный SQLite (`@libsql/client`)
- **Авторизация:** единая страница `auth.html` (вход и регистрация), сессии на `HttpOnly` cookie, изоляция данных по `user_id`

## ⚙️ Локальный запуск
1. Скопируйте `.env.example` в `.env` и при необходимости укажите `TURSO_DATABASE_URL` и `TURSO_AUTH_TOKEN`.
2. Установите зависимости и запустите сервер:
   ```bash
   npm install
   npm start
   ```
3. Откройте `http://127.0.0.1:3000`.

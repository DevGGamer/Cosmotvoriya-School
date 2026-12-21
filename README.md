<div align="center">

# 🪐 Космотвория

**Космическая онлайн-школа программирования для детей 8–17 лет**

Платформа онлайн-обучения: лендинг с CMS, личные кабинеты для 6 ролей, конструктор курсов, видео-уроки, домашние задания и приём заявок.

Node.js · Express · Prisma · PostgreSQL · MinIO · React · Vite · Tailwind · shadcn/ui

</div>

---

## ✨ Возможности

- 🎨 **Лендинг с CMS** — контент сайта (Hero, бренд и др.) редактируется из админки, без правки кода.
- 👥 **6 ролей** — администратор, методист, менеджер, учитель, ученик, родитель — с разными правами и интерфейсами.
- 📚 **Конструктор курсов** — методист создаёт курсы, модули, уроки, загружает видео и «план занятий».
- 🎓 **Обучение** — ученик проходит уроки, отслеживает прогресс, сдаёт домашние задания.
- ✅ **Проверка ДЗ** — учитель проверяет работы своих учеников и выставляет оценки.
- 💼 **Каталог для менеджера** — продажная карточка курса + скачивание плана занятий.
- 📨 **Заявки с сайта** — форма заявки попадает в инбокс менеджера (с защитой от спама).
- 🔒 **Безопасность** — JWT в httpOnly-cookie + CSRF, RBAC, защита от IDOR, валидация загрузок.

## 🧱 Технологии

| Слой | Стек |
|---|---|
| **Backend** (`server/`) | Node.js, Express, TypeScript, Prisma, PostgreSQL, MinIO (S3), Zod, JWT, bcrypt, pino |
| **Frontend** (`frontend/`) | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix), TanStack Query, framer-motion, react-hook-form |
| **Infra** | Docker Compose (PostgreSQL, pgAdmin, MinIO, backend, frontend) |

## 📁 Структура

```
server/        # Бэкенд: Express + Prisma. routes → services → prisma; MinIO в lib/storage.ts
  prisma/      # schema.prisma + seed.ts
  src/         # config, core, lib, middleware, schemas, services, routes
frontend/      # React/Vite SPA: pages/, components/, api/, contexts/, hooks/, lib/roles.ts
docker-compose.yml
CLAUDE.md      # Подробная техдокументация архитектуры
```

## 🚀 Быстрый старт

### Вариант 1. Docker (рекомендуется)

```bash
cp .env.example .env          # при необходимости отредактируйте секреты
docker compose up --build -d  # поднимет db, pgadmin, minio, backend, frontend
```

- Сайт/кабинет: **http://localhost:3000**
- API: **http://localhost:8000/api**
- pgAdmin: http://localhost:8080 · MinIO Console: http://localhost:4001

База синхронизируется (`prisma db push`) и наполняется демо-данными (`seed`) автоматически при старте бэкенда.

### Вариант 2. Локальная разработка (быстрый hot-reload)

Поднимите инфраструктуру в Docker, а приложения — локально:

```bash
docker compose up -d db minio          # только база и хранилище

# Backend (нужен server/.env — см. server/.env.example значения)
npm --prefix server install
npm --prefix server run prisma:generate
npm --prefix server run prisma:push
npm --prefix server run db:seed
npm --prefix server run dev            # tsx watch → http://localhost:8000

# Frontend
npm --prefix frontend install
npm --prefix frontend run dev          # Vite → http://localhost:3000
```

## 👤 Демо-аккаунты

Создаются seed-скриптом:

| Логин | Пароль | Роль |
|---|---|---|
| `admin` | `admin12345` | Администратор |
| `methodist` | `demo12345` | Методист |
| `manager` | `demo12345` | Менеджер |
| `teacher` | `demo12345` | Учитель |
| `student` | `demo12345` | Ученик |
| `parent` | `demo12345` | Родитель |

> Смените `ADMIN_PASSWORD` и `JWT_SECRET` в `.env` перед публичным деплоем.

## 🔧 Переменные окружения (`.env`)

| Переменная | Назначение |
|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | PostgreSQL |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | MinIO |
| `MINIO_PUBLIC_ENDPOINT` | Публичный endpoint MinIO для presigned-URL (по умолчанию `localhost:4000`) |
| `JWT_SECRET` | Секрет JWT (≥16 символов, иначе бэкенд не стартует) |
| `ADMIN_LOGIN` / `ADMIN_PASSWORD` | Начальный админ |
| `SEED_DEMO` | Создавать демо-юзеров и демо-курс (`true`/`false`) |
| `CORS_ORIGIN` | Разрешённые origin'ы фронтенда (через запятую) |
| `PUBLIC_SITE_URL` | URL сайта; при `https://…` cookie становятся `Secure` |
| `VITE_API_URL` | URL API для фронтенда (build-time). Пусто (по умолчанию) = тот же origin: nginx/Vite проксируют `/api` на бэкенд |

## 🔐 Роли и доступ

| Роль | Что делает |
|---|---|
| **admin** | Полный доступ ко всему |
| **methodologist** | Курсы (сайт + платформа), модули/уроки/задания, CMS лендинга |
| **manager** | Каталог (продажный вид + план занятий), заявки, запись учеников |
| **teacher** | Свои ученики, проверка домашних заданий |
| **student** | Свои курсы, уроки, сдача ДЗ |
| **parent** | Прогресс своих детей |

Права обеспечиваются `requireRole(...)` и ownership-проверками (учитель видит только своих учеников, родитель — только своих детей, ученик — только себя).

## 🗄️ Хранение данных

- **PostgreSQL** — пользователи, курсы/модули/уроки, записи на курсы, прогресс, задания/сдачи, контент лендинга, заявки.
- **MinIO (S3)** — бинарные файлы (видео, аватары, материалы, план занятий). В БД хранятся только object-ключи; файлы отдаются через presigned-URL.

## 🛡️ Безопасность

JWT в httpOnly + SameSite cookie + CSRF (double-submit) · bcrypt(cost 12) · anti-timing логин · RBAC + anti-IDOR · строгий CORS · загрузки: whitelist бакетов, серверные ключи, лимиты размера, проверка magic-bytes, Sharp (WebP + удаление EXIF) · секреты только из env (fail-fast).

## 📡 API (кратко, префикс `/api`)

`auth` (login/logout/me/csrf) · `profile` · `users` (admin) · `courses` / `modules` / `lessons` · `assignments` / `submissions` · `me/courses` · `landing` (CMS) · `leads` · `public` (лендинг, курсы, заявки). Полный список — в [CLAUDE.md](CLAUDE.md).

## 📜 Полезные команды

```bash
# Backend
npm --prefix server run dev          # dev (watch)
npm --prefix server run build        # prisma generate + tsc
npm --prefix server run typecheck
npm --prefix server run db:seed

# Frontend
npm --prefix frontend run dev
npm --prefix frontend run build
npm --prefix frontend run lint
```

## 🗺️ Статус и планы

**Готово:** Node-бэкенд + auth, 6 ролей/RBAC, CMS лендинга (Hero/бренд) + заявки, конструктор курсов + студенческий поток + каталог менеджера, задания (сдача/проверка).

**В планах:** перевод остальных секций лендинга в CMS (About/Programs/Gallery/Pricing/Reviews), публичная страница курса из API, drag-n-drop порядка модулей/уроков, разделы «Расписание/Проекты/Сообщество», реальная оплата баланса.

---

<div align="center">
<sub>Образовательный проект. Бренд — Космотвория (ранее PixelVerse).</sub>
</div>

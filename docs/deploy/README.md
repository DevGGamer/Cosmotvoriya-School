# Публикация Космотвории на сервер (Selectel + GitHub)

Инструкция для владельца проекта. Делается один раз, дальше каждое изменение в ветке `main`
само проверяется тестами и после вашего одобрения выкатывается на сервер.

## Как это устроено

```
Вы: git push в main
   └─ GitHub Actions
        1. тесты бэкенда + проверка типов + сборка фронта   (если что-то упало — стоп)
        2. сборка двух Docker-образов → GitHub Container Registry (ghcr.io, приватно)
        3. ждёт вашего одобрения (environment «production»)
        4. по SSH: копирует docker-compose.prod.yml и deploy/* на сервер,
           скачивает новые образы, перезапускает, ждёт, пока API ответит «здоров»

Сервер (Ubuntu 24.04, Docker), папка /opt/kosmotvoria:
   интернет → Caddy (HTTPS, сертификаты Let's Encrypt сами)
                ├─ https://ДОМЕН        → frontend (nginx: сайт + /api → backend → PostgreSQL, MinIO)
                └─ https://files.ДОМЕН  → MinIO (ссылки на видео, аватары, файлы ДЗ)
```

Наружу открыты только порты 80 и 443 (Caddy). База, MinIO и API снаружи недоступны.

Файлы в репозитории: `docker-compose.prod.yml`, `deploy/Caddyfile`, `deploy/deploy.sh`,
`deploy/minio-init.sh`, `deploy/backup.sh`, `deploy/restore.md`, `.github/workflows/{ci,deploy}.yml`.

---

## 1. Что купить и создать

| Что | Где | Комментарий |
|---|---|---|
| Облачный сервер | Selectel → Облачная платформа → Серверы | Ubuntu 24.04 LTS, **2 vCPU, 4 ГБ RAM, диск 50+ ГБ SSD** (видео уроков лежат на этом диске — при большом количестве видео берите диск больше), публичный IP |
| Домен | любой регистратор | например `kosmotvoria.ru` |
| DNS-записи | у регистратора или в DNS Selectel | `A  @      → IP сервера` и `A  files  → IP сервера` (опционально `A www → IP`) |
| S3-хранилище для резервных копий | Selectel → Объектное хранилище | приватный бакет, например `kosmotvoria-backup`, + сервисный пользователь с S3-ключом (Access key + Secret key) только к этому бакету |

Проверка DNS (с вашего компьютера, через 5–60 минут после создания записей):
`nslookup ДОМЕН` и `nslookup files.ДОМЕН` — оба должны показать IP сервера.

## 2. Файрвол Selectel (облачный, в панели)

Входящие правила для сервера:

| Порт | Откуда | Зачем |
|---|---|---|
| 22/tcp | любой адрес | SSH. Ограничить своим IP **нельзя**, если деплоит GitHub: его серверы приходят с постоянно меняющихся адресов. Защита — вход только по ключу (шаг 3), пароли отключены |
| 80/tcp | любой | получение сертификата и редирект на https |
| 443/tcp и 443/udp | любой | сайт (udp — HTTP/3) |

Всё остальное входящее — запретить. Исходящие — разрешить (обновления, Docker-образы, Telegram, почта, бэкапы).

> **Почему важен именно облачный файрвол.** Порты, которые публикует Docker, обходят UFW
> (Docker сам прописывает правила iptables). Поэтому в `docker-compose.prod.yml` порты публикует
> только Caddy (80/443), а у базы, MinIO и API секции `ports:` нет и быть не должно.

## 3. Подготовка сервера

Подключитесь: `ssh root@IP` (ключ или пароль из панели Selectel).

```bash
# Обновления + автоустановка обновлений безопасности
apt update && apt -y upgrade && apt -y install unattended-upgrades ca-certificates curl
dpkg-reconfigure -plow unattended-upgrades

# Пользователь deploy (под ним работает всё)
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
passwd deploy                     # пароль нужен только для sudo
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
cp ~/.ssh/authorized_keys /home/deploy/.ssh/ 2>/dev/null   # ваш личный ключ (если заходили по ключу)
chown deploy:deploy /home/deploy/.ssh/authorized_keys
```

Если в `/home/deploy/.ssh/authorized_keys` пока пусто — добавьте туда свой публичный ключ
(содержимое `~/.ssh/id_ed25519.pub` на вашем компьютере; нет ключа — `ssh-keygen -t ed25519`).
**Проверьте в новом окне**, что `ssh deploy@IP` пускает, и только потом отключайте пароли:

```bash
cat > /etc/ssh/sshd_config.d/99-hardening.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
EOF
systemctl restart ssh
```

### Docker (официальный репозиторий)

```bash
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  > /etc/apt/sources.list.d/docker.list
apt update && apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
usermod -aG docker deploy         # deploy управляет Docker без sudo
```

> Группа `docker` = права root на сервере. Поэтому ключ, которым GitHub заходит как `deploy`,
> храните только в секретах GitHub.

### Папка проекта и `.env`

Дальше — под пользователем `deploy` (`ssh deploy@IP`):

```bash
sudo install -d -o deploy -g deploy /opt/kosmotvoria /opt/kosmotvoria/deploy /opt/kosmotvoria/backups
cd /opt/kosmotvoria
nano .env                         # вставьте блок «PRODUCTION SERVER» из .env.example, раскомментируйте, заполните
chmod 600 .env
```

Каждый секрет генерируйте командой `openssl rand -hex 32` (прямо на сервере). Сохраните копию
`.env` в менеджере паролей: в резервные копии он не попадает, а без него не поднять новый сервер
с теми же паролями. Сервер откажется стартовать со слабыми значениями (короткий `JWT_SECRET`,
пароль админа короче 12 символов, демо-пароли) — это защита, а не ошибка.

### Доступ сервера к образам (GHCR) — один раз

Репозиторий приватный, значит и образы приватные. На GitHub: **Settings (профиля) → Developer
settings → Personal access tokens → Tokens (classic) → Generate new token (classic)**, срок — на
ваше усмотрение, галочка **только `read:packages`**. На сервере:

```bash
docker login ghcr.io -u ВАШ_ЛОГИН_GITHUB      # вставьте токен, когда спросит пароль
chmod 600 ~/.docker/config.json
```

Токен хранится в `~/.docker/config.json` (не зашифрован — поэтому только чтение пакетов). Истёк
токен → деплой упадёт на «pull» → сделайте новый и повторите `docker login`.

### Образ MinIO

MinIO перестал публиковать новые бесплатные образы, и тег `minio/minio:RELEASE.2025-09-07T16-13-09Z`
может не скачиваться. Проверьте на сервере:

```bash
docker pull minio/minio:RELEASE.2025-09-07T16-13-09Z
```

Не скачивается → самый простой путь: перенесите образ с компьютера, где он уже есть (локальный
Docker разработчика), прямо на сервер — без реестра и токенов:

```bash
docker save minio/minio:RELEASE.2025-09-07T16-13-09Z | gzip -1 | ssh deploy@IP_СЕРВЕРА 'gunzip | docker load'
```

В `docker-compose.prod.yml` у MinIO стоит `pull_policy: missing`: образ, который уже есть на
сервере, не скачивается заново, поэтому деплой с ним работает.

Другой путь — положите копию в свой GHCR с компьютера, где этот образ уже есть (локальный Docker
разработчика), токеном с `write:packages`:

```bash
docker tag minio/minio:RELEASE.2025-09-07T16-13-09Z ghcr.io/ВЛАДЕЛЕЦ/РЕПО/minio:RELEASE.2025-09-07T16-13-09Z
docker push ghcr.io/ВЛАДЕЛЕЦ/РЕПО/minio:RELEASE.2025-09-07T16-13-09Z
```

и пропишите в `.env` сервера `MINIO_IMAGE=ghcr.io/владелец/репо/minio:RELEASE.2025-09-07T16-13-09Z`
(строчными буквами). Так же решается недоступность Docker Hub с сервера для других образов
(либо зеркало реестра — `registry-mirrors` в `/etc/docker/daemon.json`).

## 4. GitHub

1. Создайте **приватный** репозиторий и загрузите проект (на своём компьютере, в папке проекта):
   ```bash
   git init -b main
   git add .
   git status            # убедитесь, что в списке НЕТ .env, server/.env, minio_data, venv
   git commit -m "Initial commit"
   git remote add origin git@github.com:ВЛАДЕЛЕЦ/РЕПО.git
   git push -u origin main
   ```
   Первый push сразу запустит деплой — он остановится на SSH, пока не заданы секреты. Это нормально.

2. **Ключ для деплоя** — отдельный, только для GitHub (на своём компьютере):
   ```bash
   ssh-keygen -t ed25519 -f gh-deploy -C github-deploy -N ""
   ```
   Содержимое `gh-deploy.pub` допишите на сервере в `/home/deploy/.ssh/authorized_keys`.
   Файл `gh-deploy` (приватный) — в секрет `SSH_KEY`, после этого удалите его с компьютера.

3. **Отпечаток сервера** (чтобы GitHub не подключился к подменённому серверу):
   ```bash
   ssh-keyscan -t ed25519 IP_СЕРВЕРА            # строка целиком → секрет SSH_KNOWN_HOSTS
   ```
   Сверьте отпечаток: на компьютере `ssh-keyscan -t ed25519 IP | ssh-keygen -lf -`, на сервере
   `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` — должны совпасть.

4. **Settings → Environments → New environment → `production`**:
   - *Required reviewers* — добавьте себя: каждый деплой ждёт вашей кнопки «Approve».
   - *Deployment branches* — только `main`.
   - *Environment secrets*: `SSH_HOST` (IP), `SSH_USER` (`deploy`), `SSH_KEY`, `SSH_KNOWN_HOSTS`,
     при нестандартном порте — `SSH_PORT`.

   > На бесплатном тарифе GitHub для **приватных** репозиториев environment-секреты и
   > обязательное одобрение могут быть недоступны (нужен GitHub Pro/Team; одобрение в приватных
   > репозиториях — по актуальным правилам GitHub). Тогда: секреты — в *Settings → Secrets and
   > variables → Actions* (секреты репозитория), а чтобы деплой не шёл на каждый push без
   > одобрения — уберите блок `push:` из `.github/workflows/deploy.yml` и запускайте деплой
   > кнопкой *Actions → Deploy → Run workflow*.

5. Образы пишутся в GHCR автоматически встроенным токеном Actions — отдельных секретов не нужно.

## 5. Первый деплой

Перед ним: DNS указывает на сервер, порты 80/443 открыты, `.env` заполнен, `docker login ghcr.io` сделан.

GitHub → **Actions → Deploy → Run workflow** (или новый push в `main`). Дождитесь зелёных CI и
сборки образов, нажмите **Review deployments → Approve**. Шаг «Pull and restart» в конце пишет
`✔ Deployed <sha>`. Первый запуск дольше: создаются база, бакеты, администратор, Caddy получает
сертификаты (до минуты).

## 6. Проверить, что всё работает

На сервере:

```bash
cd /opt/kosmotvoria
docker compose -f docker-compose.prod.yml ps          # db/minio/backend/frontend — healthy, caddy — Up, minio-init — Exited (0)
docker compose -f docker-compose.prod.yml logs --tail 50 backend
curl -s https://ДОМЕН/api/health                     # {"status":"ok"}
curl -sI https://ДОМЕН | grep -i -E "strict-transport|content-security"
```

В браузере: `https://ДОМЕН` открывается с замком, вход `ADMIN_LOGIN`/`ADMIN_PASSWORD` работает,
загрузка аватара в профиле — картинка показывается (значит, `files.ДОМЕН` работает).

С вашего компьютера порты базы и MinIO должны быть **закрыты**:
`nc -zv IP 5432`, `nc -zv IP 9000`, `nc -zv IP 8000` — все «refused»/«timed out».

## 7. Откат на предыдущую версию

Каждая версия — это образ с тегом = хэш коммита. История деплоев на сервере:
`cat /opt/kosmotvoria/deploy-history.log`.

```bash
cd /opt/kosmotvoria
bash deploy/deploy.sh ХЭШ_ПРЕДЫДУЩЕГО_КОММИТА
```

Или в GitHub: *Actions → Deploy →* старый успешный запуск → *Re-run all jobs*.

Миграции базы назад не откатываются. Обычно они только добавляют таблицы/колонки, и старый код
работает. Если нет — восстановите базу из копии, сделанной до неудачного деплоя (`deploy/restore.md`).

## 8. Резервные копии

`deploy/backup.sh` каждую ночь: дамп PostgreSQL → `s3://БАКЕТ/db/`, файлы MinIO → `s3://БАКЕТ/files/`;
старые дампы (по умолчанию старше 14 дней) удаляются, локально хранятся 3 дня в `backups/`.

1. Заполните в `.env` блок `BACKUP_*` (endpoint и ключи — на странице бакета/пользователя в панели Selectel).
2. Проверьте вручную: `bash /opt/kosmotvoria/deploy/backup.sh` → в конце `backup ok`, в панели Selectel появились `db/` и `files/`.
3. Расписание: `crontab -e` (под `deploy`) и строка
   ```
   30 3 * * * bash /opt/kosmotvoria/deploy/backup.sh >> /opt/kosmotvoria/backups/backup.log 2>&1
   ```
   (03:30 по времени сервера). Иногда смотрите `tail -20 /opt/kosmotvoria/backups/backup.log`.
4. Раз в месяц — пробное восстановление во временную базу: `deploy/restore.md`, раздел 2.

Восстановление — `deploy/restore.md`.

## 9. Обслуживание

- Место на диске: `df -h`, `docker system df`. Логи контейнеров ограничены (10 МБ × 5 на сервис).
- Версии PostgreSQL / MinIO / Caddy / nginx закреплены в файлах — обновляйте осознанно, отдельным коммитом.
  PostgreSQL: смена **мажорной** версии (15 → 16) требует дамп/восстановление, просто сменить тег нельзя.
- Доступ к базе руками: `docker compose -f docker-compose.prod.yml exec db psql -U kosmotvoria kosmotvoria`
  (pgAdmin в проде не запускается).
- Изменили `.env` → `docker compose -f docker-compose.prod.yml up -d` (пересоздаст затронутые контейнеры).

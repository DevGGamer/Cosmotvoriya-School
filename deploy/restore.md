# Восстановление из резервной копии

Все команды — на сервере, от пользователя `deploy`, в папке `/opt/kosmotvoria`.
`<bucket>` — значение `BACKUP_S3_BUCKET` из `.env`.

```bash
cd /opt/kosmotvoria
C="docker compose -f docker-compose.prod.yml"
```

## 1. Найти и скачать дамп базы

```bash
bash deploy/backup.sh mc ls backup/<bucket>/db/                      # список дампов (по дате в имени)
bash deploy/backup.sh mc cp backup/<bucket>/db/db-20261221-033000.dump /backups/
ls -lh backups/                                                 # файл появился здесь
```

(Свежие дампы за последние 3 дня уже лежат в `backups/` локально — тогда скачивать не нужно.)

## 2. Проверка без риска (делайте раз в месяц)

Восстанавливаем во временную базу рядом с рабочей и считаем пользователей:

```bash
$C exec -T db sh -c 'createdb -U "$POSTGRES_USER" restore_check'
$C exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d restore_check --no-owner' < backups/db-20261221-033000.dump
$C exec -T db sh -c 'psql -U "$POSTGRES_USER" -d restore_check -c "SELECT count(*) FROM \"User\";"'
$C exec -T db sh -c 'dropdb -U "$POSTGRES_USER" restore_check'
```

Число пользователей похоже на правду → резервные копии рабочие.

## 3. Настоящее восстановление базы (заменяет текущие данные!)

```bash
$C stop backend frontend                                        # сайт покажет ошибку 502 — это нормально
$C exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' \
  < backups/db-20261221-033000.dump
$C up -d                                                        # backend сам догонит миграции
```

## 4. Восстановление файлов (видео, аватары, ДЗ, проекты)

Возвращает файлы из копии в MinIO (существующие с тем же именем перезаписываются, лишние не удаляются):

```bash
for b in users courses materials submissions projects; do
  bash deploy/backup.sh mc mirror --overwrite "backup/<bucket>/files/$b" "app/$b"
done
```

## 5. Сервер потерян целиком

1. Новый сервер по `docs/deploy/README.md` (шаги 1–4), тот же `.env` (хранится у владельца в менеджере паролей — в резервной копии его нет).
2. DNS-записи → новый IP.
3. Запустить деплой (GitHub → Actions → Deploy → Run workflow), дождаться, что сайт открылся.
4. Шаги 3 и 4 этого файла.

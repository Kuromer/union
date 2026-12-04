# تقرير النشر والإنتاج (Deploy Guide — F4)

## 1. المتطلبات
- Ubuntu / Debian VPS أو PaaS (Render / Railway / DigitalOcean)
- Docker & Docker Compose أو Python 3.12+ وPostgreSQL 15+ وRedis وNginx

## 2. التشغيل عبر Docker Compose
1. انسخ `.env.example` إلى `.env` واضبط المتغيرات الحقيقية (`DEBUG=False`, `SECRET_KEY` عشوائي قوي، `ALLOWED_HOSTS`, بيانات PostgreSQL، `CORS_ALLOWED_ORIGINS`).
2. شغّل الحاويات:
   ```bash
   docker compose up -d --build
   ```
3. نفّذ الترحيل وإنشاء حساب الرئيس الأول:
   ```bash
   docker compose exec backend python manage.py migrate --settings=config.settings.prod
   docker compose exec backend python manage.py seed_rbac --settings=config.settings.prod
   docker compose exec backend python manage.py createsuperuser --settings=config.settings.prod
   ```
4. فعّل `must_change_password` لحساب الرئيس الأول وغيّر كلمة المرور فوراً من `/api/v1/auth/change-password`.

## 3. HTTPS (Let's Encrypt)
- استخدم `certbot --nginx -d your-domain.com` لتوليد شهادة TLS وتفعيل التحويل الإجباري من HTTP إلى HTTPS.

## 4. النسخ الاحتياطي والاسترجاع (Backup & Restore)
- نسخ يومي لقاعدة البيانات:
  ```bash
  pg_dump -U "$POSTGRES_USER" -F c "$POSTGRES_DB" > /backups/union_$(date +%F).dump
  ```
- نسخ مجلد الملفات المحمية (`PROTECTED_MEDIA_ROOT`):
  ```bash
  tar -czf /backups/uploads_$(date +%F).tar.gz ./protected_uploads
  ```
- تجربة الاسترجاع الدورية:
  ```bash
  pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean /backups/union_YYYY-MM-DD.dump
  tar -xzf /backups/uploads_YYYY-MM-DD.tar.gz -C ./
  ```

## 5. التحديثات الدورية
```bash
git pull
docker compose build backend frontend
docker compose up -d
docker compose exec backend python manage.py migrate --settings=config.settings.prod
docker compose exec backend python manage.py collectstatic --noinput --settings=config.settings.prod
```

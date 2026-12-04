# قائمة تأمين المشروع (Security Checklist — A8)

| البند | التطبيق الفعلي في الكود | الحالة |
|---|---|---|
| Brute-force & Rate Limiting | قفل 15 دقيقة بعد 5 محاولات دخول فاشلة في الدقيقة لكل `(IP + username)` في `LoginView` + DRF Throttling (`anon`, `user`, `comment: 20/min`) | منفذ ومختبر |
| قوة كلمة المرور | `MinimumLengthValidator(10)`, `UserAttributeSimilarityValidator`, `CommonPasswordValidator`, `NumericPasswordValidator` في `config/settings/base.py` | منفذ ومختبر |
| JWT Rotation & Blacklist | Access 15 دقيقة، Refresh 7 أيام، `ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True` + فحص `is_frozen`/`is_active` في كل طلب عبر `UnionJWTAuthentication` | منفذ ومختبر |
| حماية IDOR | فلترة كل Queryset بالنطاق عبر `TeamScopedQuerysetMixin` ودوال النطاق، وإرجاع `404` للعناصر خارج النطاق | منفذ ومختبر |
| حماية Mass Assignment | تحديد حقول الإدخال بالاسم في كل Serializer، وحظر تعديل `role`, `team`, `is_frozen`, `is_active` إلا من مسارات الرئيس | منفذ ومختبر |
| أمان رفع الملفات | فحص الحجم (`5MB` صور/عقود، `20MB` تسليمات)، الامتداد، البصمة الحقيقية للملف (`magic bytes` في `common/files.py`)، رفض `.exe`/`.svg`/scripts، إزالة EXIF، تسمية UUID عشوائية، وتخزين خارج `MEDIA_URL` في `PROTECTED_MEDIA_ROOT` | منفذ ومختبر |
| SQL Injection | استخدام Django ORM فقط بدون أي raw SQL غير معامل | منفذ ومختبر |
| عزل السكور (A5) | فصل جداول ومسارات `hr/scores` و`head/scores` و`totals`، ومنع أي حقل سكور في `User`/`Task` serializers، وإخفاء تفاصيل HR/Head عن الرئيس والنائب والممبر | منفذ ومختبر |
| CORS & Security Headers | `django-cors-headers` بقائمة origins محددة، `X_FRAME_OPTIONS="DENY"`, `SECURE_CONTENT_TYPE_NOSNIFF=True`, HSTS و`SECURE_SSL_REDIRECT` في `prod.py` | منفذ ومختبر |
| إدارة الأخطاء والأسرار | معالج أخطاء موحد بدون Stack Trace عند `DEBUG=False`، وكافة الأسرار في `.env` عبر `django-environ` | منفذ ومختبر |
| سجل العمليات (AuditLog) | عدم تسجيل كلمات المرور أو التوكنات أو الأرقام التفصيلية للسكور، ومنع التعديل والحذف على `AuditLog` | منفذ ومختبر |

from .base import *  # noqa: F401, F403

DEBUG = False

if env("DATABASE_URL", default=""):  # noqa: F405
    DATABASES = {"default": env.db()}  # noqa: F405
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("POSTGRES_DB", default="union_platform"),  # noqa: F405
            "USER": env("POSTGRES_USER", default="union_user"),  # noqa: F405
            "PASSWORD": env("POSTGRES_PASSWORD", default=""),  # noqa: F405
            "HOST": env("POSTGRES_HOST", default="db"),  # noqa: F405
            "PORT": env("POSTGRES_PORT", default="5432"),  # noqa: F405
        }
    }

redis_url = env("REDIS_URL", default="")  # noqa: F405
if redis_url:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": redis_url,
        }
    }

SECURE_SSL_REDIRECT = env.bool("SECURE_SSL_REDIRECT", default=True)  # noqa: F405
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SESSION_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_SECURE = True
CSRF_COOKIE_HTTPONLY = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

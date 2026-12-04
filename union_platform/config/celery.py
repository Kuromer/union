import os
from celery import Celery
from celery.schedules import crontab

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

app = Celery("union_platform")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

app.conf.beat_schedule = {
    "check-task-deadlines-hourly": {
        "task": "apps.announcements.tasks.check_task_deadlines_and_expiries",
        "schedule": crontab(minute=0),
    },
}

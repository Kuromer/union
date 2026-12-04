from django.core.management.base import BaseCommand
from apps.announcements.tasks import check_task_deadlines_and_expiries


class Command(BaseCommand):
    help = "Run hourly task deadline reminders and expiring partnership checks."

    def handle(self, *args, **options):
        check_task_deadlines_and_expiries()
        self.stdout.write(self.style.SUCCESS("Deadline & expiry checks completed."))

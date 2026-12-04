from django.core.management.base import BaseCommand
from apps.rbac.services import seed_default_rbac


class Command(BaseCommand):
    help = "Seed default RBAC permissions and role scopes."

    def handle(self, *args, **options):
        seed_default_rbac()
        self.stdout.write(self.style.SUCCESS("RBAC permissions seeded successfully."))

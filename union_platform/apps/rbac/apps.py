from django.apps import AppConfig
from django.db.models.signals import post_migrate


def _seed_rbac_after_migrate(sender, **kwargs):
    from apps.rbac.services import seed_default_rbac
    seed_default_rbac()


class RbacConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.rbac"
    verbose_name = "RBAC Permissions"

    def ready(self):
        post_migrate.connect(_seed_rbac_after_migrate, sender=self)

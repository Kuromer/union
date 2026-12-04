from rest_framework.routers import DefaultRouter


class OptionalSlashRouter(DefaultRouter):
    """Router that matches endpoints both with and without a trailing slash."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.trailing_slash = "/?"

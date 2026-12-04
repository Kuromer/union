import json
from pathlib import Path
import yaml
from django.conf import settings
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Export Postman Collection v2.1 generated from OpenAPI schema.yml."

    def handle(self, *args, **options):
        schema_path = Path(settings.BASE_DIR) / "schema.yml"
        if not schema_path.exists():
            self.stderr.write("schema.yml not found. Run spectacular --file schema.yml first.")
            return

        spec = yaml.safe_load(schema_path.read_text(encoding="utf-8"))
        folders = {}

        for path_str, methods in spec.get("paths", {}).items():
            for method, op in methods.items():
                if method.lower() not in {"get", "post", "put", "patch", "delete"}:
                    continue
                tag = (op.get("tags") or ["General"])[0]
                folders.setdefault(tag, [])
                raw_path = path_str.lstrip("/").replace("{", "{{").replace("}", "}}")
                item = {
                    "name": op.get("operationId") or f"{method.upper()} {path_str}",
                    "request": {
                        "method": method.upper(),
                        "header": [
                            {"key": "Content-Type", "value": "application/json"},
                        ],
                        "url": {
                            "raw": "{{base_url}}/" + raw_path,
                            "host": ["{{base_url}}"],
                            "path": raw_path.split("/"),
                        },
                        "description": op.get("description", ""),
                    },
                }
                if "requestBody" in op:
                    item["request"]["body"] = {"mode": "raw", "raw": "{}"}
                folders[tag].append(item)

        collection = {
            "info": {
                "name": spec.get("info", {}).get("title", "UNION Platform API"),
                "description": spec.get("info", {}).get("description", ""),
                "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
            },
            "auth": {
                "type": "bearer",
                "bearer": [{"key": "token", "value": "{{access_token}}", "type": "string"}],
            },
            "variable": [
                {"key": "base_url", "value": "http://127.0.0.1:8000"},
                {"key": "access_token", "value": ""},
            ],
            "item": [{"name": tag, "item": items} for tag, items in sorted(folders.items())],
        }

        out_path = Path(settings.BASE_DIR) / "postman_collection.json"
        out_path.write_text(json.dumps(collection, ensure_ascii=False, indent=2), encoding="utf-8")
        self.stdout.write(self.style.SUCCESS(f"Exported Postman collection to {out_path}"))

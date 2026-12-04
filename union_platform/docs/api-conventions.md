# UNION-Project — API Conventions (P0-3)

## General API Rules

| Rule | Specification |
|---|---|
| Base URL | `/api/v1/` |
| Authentication | `Authorization: Bearer <access_token>` |
| Field Naming | `snake_case` across all JSON payloads and query params |
| Date & Time Format | ISO 8601 in `Africa/Cairo` timezone (`+02:00` / `+03:00`) |
| Pagination | Page-based (`page`, `page_size`), default size `20` (`count`, `next`, `previous`, `results`) |
| Filtering & Ordering | `django-filter` + `?ordering=-created_at` |
| Deletion Policy | Soft delete (`is_active=False`, `is_deleted=True`, `is_archived=True`, or `is_void=True`) |
| Identifiers | UUID v4 |
| Error Format | Unified JSON payload with `code`, `detail`, and optional `fields` |

### Unified Error Payload
```json
{
  "code": "PERMISSION_DENIED",
  "detail": "رسالة مفهومة للمستخدم",
  "fields": {
    "deadline": ["لازم يكون في المستقبل"]
  }
}
```

## HTTP Status Codes

| Status | Meaning |
|---|---|
| `200` | Success (GET / PATCH / action) |
| `201` | Resource created |
| `204` | No content (soft delete) |
| `400` | Validation error (`VALIDATION_ERROR`) |
| `401` | Missing, invalid, or expired authentication token |
| `403` | Authenticated, but action forbidden (e.g. `PERMISSION_DENIED`, `ACCOUNT_FROZEN`, `READ_ONLY_USE_CHANGE_REQUEST`, `PASSWORD_CHANGE_REQUIRED`) |
| `404` | Resource does not exist or is outside the caller's scope (anti-IDOR) |
| `409` | State or uniqueness conflict (e.g. invalid task transition, duplicate score, stale `base_updated_at`) |
| `429` | Rate limit exceeded (`RATE_LIMITED`) |

## Shared Permissions & Mixins (`common/`)

- `has_perm(user, perm_code, obj=None) -> bool`: Central permission check using `module.action` codes (e.g. `task.create`, `score.hr.view`).
- `RolePermission`: DRF permission class reading `required_permission` from the view. Views without explicit permission configuration fail security tests.
- `TeamScopedQuerysetMixin`: Filters querysets strictly by role scope (`ALL`, `READ_ONLY_ALL`, `OWN_TEAM`, `MONITORED_TEAM`, `OWN`), returning `404` for out-of-scope records.
- `AuditedViewSetMixin`: Records CUD and sensitive actions into `audit.AuditLog`.
- `BaseModel`: Provides `id` (UUID), `created_at`, `updated_at`, and `created_by`.

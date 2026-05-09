# YERLA AI - External API Quick-Start

## 1. Configure master secret

Add this to `.env` for first-time external key bootstrap:

```bash
YERLA_API_MASTER_SECRET=choose-a-strong-secret-here
```

## 2. Create your first external API key

```bash
curl -X POST http://localhost:3000/api/external/access-keys/bootstrap \
  -H "Content-Type: application/json" \
  -H "X-Master-Secret: choose-a-strong-secret-here" \
  -d '{"label":"My First Key","scopes":"admin","rate_limit_per_min":120}'
```

Example response:

```json
{
  "message": "API key created. Store the key - it will not be shown again.",
  "id": 1,
  "key": "yerla_a1b2c3d4e5f6...",
  "key_prefix": "yerla_a1b2",
  "label": "My First Key",
  "scopes": "admin",
  "created_at": "2025-01-01T00:00:00.000Z"
}
```

Store the `key` value immediately. It is shown once only.

## 3. Use your key

All authenticated external API requests use:

```bash
Authorization: Bearer yerla_<your-key>
```

Public health endpoint:

```bash
curl http://localhost:3000/api/external/health
```

## 4. Inspect available endpoints

```bash
curl http://localhost:3000/api/external/endpoints \
  -H "Authorization: Bearer yerla_<your-key>"
```

Machine-readable schema for AI tools:

```bash
curl http://localhost:3000/api/external/openapi.json
```

Local browser or desktop AI clients can also call `/api/external/*` directly now.
Loopback origins such as `http://localhost:*`, `http://127.0.0.1:*`, and `null`
receive CORS headers automatically. Add extra allowed origins with:

```bash
YERLA_API_CORS_ORIGINS=http://localhost:4317,http://127.0.0.1:4317
```

## 5. Example API calls

Start automation:

```bash
curl -X POST http://localhost:3000/api/external/automation/start \
  -H "Authorization: Bearer yerla_<key>"
```

Get automation status:

```bash
curl http://localhost:3000/api/external/automation/status \
  -H "Authorization: Bearer yerla_<key>"
```

Generate trend research:

```bash
curl -X POST http://localhost:3000/api/external/generate/trends \
  -H "Authorization: Bearer yerla_<key>" \
  -H "Content-Type: application/json" \
  -d '{"niche":"dog mom","productType":"t-shirt"}'
```

List designs:

```bash
curl http://localhost:3000/api/external/designs \
  -H "Authorization: Bearer yerla_<key>"
```

Publish a design:

```bash
curl -X POST http://localhost:3000/api/external/printify/publish/42 \
  -H "Authorization: Bearer yerla_<key>"
```

## 6. Scopes

- `read`: read-only endpoints
- `write`: read + write endpoints
- `admin`: key-management endpoints and full access
- `*`: full access

## 7. Manage external API keys

List keys:

```bash
curl http://localhost:3000/api/external/access-keys \
  -H "Authorization: Bearer yerla_<key>"
```

Create another key:

```bash
curl -X POST http://localhost:3000/api/external/access-keys \
  -H "Authorization: Bearer yerla_<key>" \
  -H "Content-Type: application/json" \
  -d '{"label":"Claude AI Access","scopes":"write","rate_limit_per_min":300}'
```

Revoke a key:

```bash
curl -X POST http://localhost:3000/api/external/access-keys/2/revoke \
  -H "Authorization: Bearer yerla_<key>"
```

Delete a key:

```bash
curl -X DELETE http://localhost:3000/api/external/access-keys/2 \
  -H "Authorization: Bearer yerla_<key>"
```

## 8. Rate limit headers

- `X-RateLimit-Limit`: request limit for the current window
- `X-RateLimit-Remaining`: remaining requests in the current window
- `X-RateLimit-Reset`: seconds until reset

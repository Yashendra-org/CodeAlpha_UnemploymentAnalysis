# Environment Configuration

Copy `.env.example` to `.env` for local Django / Python runs:

- `DJANGO_SECRET_KEY`: Random secret key used by Django in production.
- `DJANGO_DEBUG`: `True` only in local development.
- `DJANGO_ALLOWED_HOSTS`: Comma-separated hostnames.
- `CORS_ALLOWED_ORIGINS`: Allowed frontend origins (e.g., `http://localhost:3000`).

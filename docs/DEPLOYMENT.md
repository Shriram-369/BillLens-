# Deployment notes

## Local

Run node setup.mjs from the project root. The provided compose file starts only a development MongoDB instance bound to loopback. The applications run on the host. For a managed database set MONGODB_URI to a dedicated database in backend/.env. Use percent encoding for reserved characters in credentials. The setup script leaves existing .env files alone.

## Staging

1. Install the locked dependencies on the target operating system with npm ci --include=optional in each project folder. Ensure the Node runtime supports native Sharp and canvas binaries. Ensure at least one standard sans-serif font is installed for the synthetic image test.
2. Use a persistent encrypted backend volume for .private or configure authenticated Cloudinary. Provide distinct unpredictable JWT secrets of at least 32 characters. Configure NODE_ENV=production, COOKIE_SECURE=true, CLIENT_URL as the exact HTTPS origin without trailing slash, and VITE_API_BASE_URL as that origin with /api. Rebuild after any Vite setting change.
3. Run npm --prefix frontend run build. Serve frontend/dist with a fallback to index.html on non-file client routes. Forward /api unchanged to the backend. Set body size limits and timeouts for the chosen file maximum. Configure trusted proxy handling for the actual infrastructure before relying on network-level throttling. Enforce HTTPS and disable sensitive access logs.
4. Run npm --prefix backend start as a restricted service. Check /api/health/ready, synthetic upload, sign-in, retry, private download, expiry and deletion. Only run one API instance with this job implementation. Measure peak resident memory under realistic OCR concurrency, including the local brand index.
5. For optional email, configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and EMAIL_FROM. Port 465 requests implicit TLS. Use a verified sender. For Google sign-in, register a web client with the exact GOOGLE_CALLBACK_URL and set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. The callback path is /api/auth/google/callback. Configure ADMIN_EMAIL only for an operator you trust and verify the email. No default administrator exists.
6. Configure optional search separately using the Gemini guide. REDIS_URL, GOOGLE_MAPS_API_KEY, GOOGLE_PLACES_API_KEY and VITE_GOOGLE_CLIENT_ID are reserved placeholders. The current directory runs locally and OAuth is handled by the server.
7. Back up data before an update. Retain the earlier code and matching dataset version. Verify source licensing, validate calculation accuracy on de-identified reference cases and complete the security checklist before using patient data.

## Cost and availability

The app has no included service credits or dealer agreements. Provider access, charges and limits depend on your own account. There is no real-time inventory guarantee or universal medicine coverage. A failed optional lookup leaves local results accessible.

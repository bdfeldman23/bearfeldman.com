# Compass API

The small server behind bearfeldman.com/compass.html. It holds the Claude API key, keeps the guide's prompts (src/prompts.js) off the page, saves each compass sent to Ben in a Cloudflare D1 database, and emails it to him through Resend.

Deploys automatically from GitHub Actions (.github/workflows/compass-beta-worker.yml) whenever anything in this folder changes. Keys live in the repository's Actions secrets, never in the code.

Local test: `npx wrangler dev` with a `.dev.vars` file (ANTHROPIC_API_KEY, BETA_CODE, ALLOWED_ORIGINS).

Changed a secret in GitHub? It takes effect on the next deploy: run the workflow by hand (Actions tab, "Deploy compass beta API", Run workflow) or push any change in this folder.

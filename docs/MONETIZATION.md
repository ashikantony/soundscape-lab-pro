# Monetization setup

Soundscape Lab remains MIT licensed and the local studio remains free. The optional creator service sells rendered sound packs and hosted services. Public source code can be copied, so the paid value is curated files, hosting, compute and support.

## Current deployment

- GitHub Pages is the free demo at https://ashikantony.github.io/soundscape-lab-pro/.
- The Cloudflare Worker is deployed at https://soundscape-lab-commerce.udio-based.workers.dev with a D1 database and the Creator Pack imported privately. The public URL still needs an HTTPS smoke test from a network that can reach it.
- Billing and email sign-in are disabled until the operator configures credentials and approves the terms. No live Stripe products, charges or subscriptions have been created by this project.
- Hosted narration requires a separately running Kokoro service. Its adapter is included in `commerce/voice-service.py`.
- The initial public support address is configured. For a lower-overhead first sale, follow the [Creator Pack listing guide](CREATOR-PACK-LISTING.md) to publish the ZIP on Gumroad and set `GUMROAD_PACK_URL`. Gumroad is suitable for the sound pack, subject to its payout rules.

## Products

Suggested starting prices are $9.99 one-time for the Creator Pack, $5.99/month for Cloud Pro and $14.99/month for Studio. Set actual prices in Stripe. The UI reads configured prices from Stripe before enabling checkout.

The pack contains 24 synthesized WAV effects and a license for use in productions. Generate it with `python tools/create-creator-pack.py`. The ZIP is written to `dist/creator-pack-v1.zip`. Three preview effects are public. The generator is MIT licensed and can be run independently.

Cloud Pro allows 10 projects and 50,000 narration characters per UTC month. Studio allows 100 projects and 200,000 characters. Each project upload is limited to 1.5 MB including embedded audio. These limits are enforced by the Worker. Cloud projects are separate snapshots, and deleting one is permanent.

## Configure the Worker

1. Install Node.js 22+ and run `npm ci --prefix commerce`. Sign in using `npx --prefix commerce wrangler login --config commerce/wrangler.jsonc`.
2. Use the D1 database in `commerce/wrangler.jsonc` or create your own with Wrangler and replace its ID. Apply migrations with `npx --prefix commerce wrangler d1 migrations apply soundscape-commerce --remote --config commerce/wrangler.jsonc`.
3. For a new pack, generate it, run `python tools/pack-to-d1.py`, then import with `npx --prefix commerce wrangler d1 execute soundscape-commerce --remote --file dist/creator-pack-import.sql --config commerce/wrangler.jsonc`. Keep the ZIP and SQL out of Git. Use a new object key for a new product version.
4. Set `APP_ORIGIN` to the exact HTTPS origin serving the Worker. Set `MAIL_FROM` to a verified Resend sender. Put `RESEND_API_KEY` into Wrangler secrets. Do not put secrets in Git or chat.
5. Create a Stripe one-time price for the pack and monthly recurring prices for Pro and Studio. Set `STRIPE_PRICE_PACK`, `STRIPE_PRICE_PRO` and `STRIPE_PRICE_STUDIO` as Worker variables. Set `STRIPE_SECRET_KEY` as a secret.
6. Create a Stripe webhook endpoint at `APP_ORIGIN/api/commerce/webhook`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded` and `charge.dispute.created`. Store the endpoint signing secret as `STRIPE_WEBHOOK_SECRET`. Configure the Stripe customer portal for cancellations and payment management.
7. Set `SUPPORT_EMAIL` to a public support address. Review and customize `web/privacy.html` and `web/terms.html` for your business, provider practices, refund rules and applicable law. Set `LEGAL_APPROVED=true` only after review.
8. Test in Stripe test mode first. Use `wrangler secret put NAME --config commerce/wrangler.jsonc` for secrets and set non-secret variables in the Wrangler config. Deploy with `npm run deploy --prefix commerce` from the commerce directory or `npx --prefix commerce wrangler deploy --config commerce/wrangler.jsonc` from the root. Set `BILLING_ENABLED=true` only when ready. Each environment needs matching Stripe keys, prices and webhook secrets.

The Worker verifies Stripe webhook signatures and stores entitlements in D1. Sign-in links are single-use, expire after 15 minutes and create an HttpOnly secure session. Checkout and project access are enforced on the server. Test purchases, refunds, cancellations, cross-account access and email delivery before accepting real payments.

## Hosted narration

Install `backend/requirements-voice.txt` and the model dependencies described in the main README on a machine with enough RAM and CPU. Run `commerce/voice-service.py` behind an HTTPS reverse proxy. Set a random `VOICE_SERVICE_TOKEN` of at least 32 characters on the service and as a Worker secret. Set `VOICE_SERVICE_URL` to the HTTPS `/synthesize` endpoint. The service binds to loopback by default. Protect it with network controls and monitor usage and latency.

Cloud subscriptions remain unavailable until both voice settings are configured. Benchmark real inference costs before setting prices or quotas. The adapter serializes inference and is intended for a small initial deployment. Provision capacity and budget alerts before opening sales.

## Operations

- Monitor Stripe events, failed webhooks, Worker errors, D1 usage, email delivery and voice compute costs. Cloudflare free limits can stop requests, and paid plans can incur usage charges.
- Account deletion removes local service records and cloud projects. Stripe retains its own transaction records. Cancel active subscriptions first.
- Keep the free GitHub Pages site noncommercial. Direct customers to the Worker deployment for paid services.
- Review provider eligibility, tax obligations, consumer rights, privacy rules and pricing in your jurisdiction before launch.

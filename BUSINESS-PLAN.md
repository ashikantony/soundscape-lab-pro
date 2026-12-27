# Soundscape Lab business plan

## Audience and offer

Start with podcasters who repeatedly need transitions and ambience. The promise is a quick way to layer effects and export a usable WAV. The included effects are synthetic demos. Ask creators whether they sound useful before investing in a large catalog.

## Platform

Recommend a responsive web app on Cloudflare Pages. The included HTML, CSS and JavaScript use Web Audio for local mixing. Upload the three web files through the hosting dashboard without writing code. The studio itself is code-backed.

For visual editing of screens, evaluate WeWeb. It can build account and landing screens visually, while the timeline and audio rendering still need custom JavaScript integration. FlutterFlow is an option if native mobile distribution becomes essential. Start with the web to avoid maintaining separate mobile releases.

## Publish

1. Create a Cloudflare account and open Workers & Pages.
2. Create a Pages project using Direct Upload, or follow the dashboard's current static-site deployment flow. Cloudflare recommends Workers Static Assets for new static sites.
3. Upload `index.html`, `style.css` and `app.js` together, with index.html at the root. Deploy and open the HTTPS address.
4. Test previews, adding and moving clips, playback, WAV export and session save/load on desktop and mobile.
5. Buy a domain after testing. Attach it in the hosting dashboard and follow its DNS instructions.

For Git-based deployment, connect a repository containing the three web files. No build command is needed.

## Revenue

The voice studio uses Kokoro for local AI narration. There are no per-character provider fees. Measure CPU time, memory and hosting costs before setting prices for a hosted service. Consider prepaid generation credits with a small trial and hard server-side limits. Review model and dependency licenses and attribution requirements.

The included voice server is for local use. Before selling hosted generation, deploy a secure authenticated backend, enforce per-user quotas and billing, and monitor compute usage. The static Cloudflare upload alone cannot provide AI voice generation.

Start with one-time sales of curated downloadable packs. These prices are hypotheses to test.

- Free studio with eight sounds and WAV export.
- $9 creator pack with 30–50 polished, distinct effects. Produce and quality-check the additional sounds first.
- $19–29 studio bundle with several themed packs and example mixes.
- $7/month Pro later for an expanding catalog, cloud projects and reusable templates. Introduce it only when customers want recurring value and the backend is ready.

Use a digital-product storefront such as Gumroad, or Stripe Payment Links with secure fulfillment. Check seller eligibility, fees, tax handling, refunds and payouts in your country. Review the sample license before selling. No storefront or payment account has been created.

The free studio demonstrates value and can save creators editing time. Paid packs provide a reason to buy. Browser mixing keeps initial infrastructure needs low. Sales depend on quality, distribution and demand.

## Illustrative economics

At 50 sales of a $9 pack, gross revenue is $450. Using an illustrative US card fee of 2.9% + $0.30 per transaction, processing is $28.05, leaving $421.95 before hosting, taxes, refunds, storefront fees, advertising and labor. Actual fees vary. A storefront may charge additional fees. This is a scenario, not a forecast.

At about $8.44 per sale after that card fee, four sales cover $30 in fixed monthly costs before other expenses. Track acquisition cost and time spent.

## Budget

- Local prototype can be run free.
- Static hosting can start on a free tier subject to limits.
- Optional domain estimate $10–25 per year.
- Payment fees depend on provider and country.
- Supabase has a free tier and a Pro plan listed at $25/month before usage extras. Budget separately for storage, email and traffic.

## Four-week launch

1. Interview 10 creators about recent editing tasks, sound sources and licensing. Observe them using the demo.
2. Produce and review a focused podcast pack. Make a 30-second before/after demo and product page. Configure payment and delivery.
3. Publish the studio. Share it in relevant communities where promotion is permitted and contact a few relevant creators personally.
4. Review visits, exports, checkout starts, purchases, refunds and repeat use. Interview buyers and nonbuyers. Improve the offer before spending on ads.

## Subscription roadmap

1. Add Supabase Auth and tables for profiles and projects. Configure row-level security to isolate user data.
2. Store paid assets privately and issue short-lived signed URLs after server-side entitlement checks.
3. Create Stripe Checkout sessions server-side. Verify webhook signatures and record subscription status idempotently. Handle cancellations, failed payments and refunds.
4. Add account deletion, privacy information, terms, support and appropriate tax handling. Test access control before launch.
5. Keep secrets on the server. Client-side locks cannot protect paid files.

## References

- https://developers.cloudflare.com/pages/get-started/direct-upload/
- https://developers.cloudflare.com/pages/configuration/custom-domains/
- https://www.weweb.io/product/no-code-frontend-builder
- https://www.flutterflow.io/pricing
- https://supabase.com/pricing
- https://stripe.com/pricing

Verify current local pricing and terms before committing.

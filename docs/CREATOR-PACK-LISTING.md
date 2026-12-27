# Creator Pack storefront listing

## Product name

Soundscape Creator Pack v1

## Suggested price

$9.99 USD, one-time.

## Description

Add 24 original synthesized sound effects to your editing toolkit. The pack includes UI cues, sweeps, impacts, textures, transitions and room sounds in mono 44.1 kHz, 16-bit WAV format.

Import the files into Soundscape Lab or another audio editor. Use them in personal and commercial productions, including client work. Standalone sample redistribution and resale are prohibited. No attribution is required.

## Files

Generate `dist/creator-pack-v1.zip` with `python tools/create-creator-pack.py`. Upload that ZIP to your storefront. Three public previews are in `web/preview-ui.wav`, `web/preview-sweep.wav` and `web/preview-impact.wav`.

For a low-overhead first sale, create a one-time digital product on Gumroad, upload the ZIP and set the price. Complete the provider's identity and payout setup. Once published, set `GUMROAD_PACK_URL` in the Worker configuration to the product URL and redeploy. Gumroad delivers the file directly.

Gumroad is for the downloadable pack here. Its rules prohibit selling access to external AI services. Use the separately configured subscription checkout for hosted narration after verifying provider eligibility.

See [Gumroad pricing](https://gumroad.com/pricing), [payout requirements](https://gumroad.com/help/article/13-getting-paid) and [product restrictions](https://gumroad.com/help/article/155-things-you-cant-sell-on-gumroad).

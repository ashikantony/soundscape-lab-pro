<div align="center">

<img src="web/icon-512.png" width="88" alt="Soundscape Lab icon">

# Soundscape Lab Pro

**Create, edit and narrate in one local-first audio workspace.**

[![Checks](https://github.com/ashikantony/soundscape-lab-pro/actions/workflows/checks.yml/badge.svg)](https://github.com/ashikantony/soundscape-lab-pro/actions/workflows/checks.yml)
[![Web deployment](https://github.com/ashikantony/soundscape-lab-pro/actions/workflows/pages.yml/badge.svg)](https://github.com/ashikantony/soundscape-lab-pro/actions/workflows/pages.yml)
![License](https://img.shields.io/badge/License-MIT-28a78b)
![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20Desktop%20%7C%20Mobile-5269cf)
![Audio](https://img.shields.io/badge/Audio-Web%20Audio-835bd6)

[**Live demo**](https://ashikantony.github.io/soundscape-lab-pro/) ·
[Getting started](#run-from-source) ·
[Screenshots](#screenshots) ·
[Deployments](#deployments) ·
[Monetization](docs/MONETIZATION.md) ·
[Device builds](#device-builds) ·
[About me](#about-me) ·
[Project scope](#scope)

</div>

## Screenshots

| Workspace overview | Soundboard |
| --- | --- |
| [![Workspace overview](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Soundboard](docs/screenshots/soundboard.png)](docs/screenshots/soundboard.png) |
| **Production studio** | **Voice studio** |
| [![Production studio](docs/screenshots/production.png)](docs/screenshots/production.png) | [![Voice studio](docs/screenshots/voice.png)](docs/screenshots/voice.png) |

Screenshots show the Midnight theme. Open any image for a full-size view.

## What's inside

- **Soundboard** — layer synthesized effects and uploaded clips, then export WAV mixes.
- **Production studio** — arrange tracks, edit waveforms, apply effects and build beats or synth patterns.
- **Voice studio** — write multilingual narration with editable emotion tags and available voice presets.
- **Local-first workspace** — save project files and use browser-local recovery.
- **Themes** — Studio Light, Midnight and Retro Console.

The [live demo](https://ashikantony.github.io/soundscape-lab-pro/) runs in your browser. Local Kokoro AI speech requires the separate backend described below. Device voices vary by operating system and browser.

A local-first audio workspace for sound design, narration and multitrack production. The project includes a browser/PWA studio, a Windows desktop build with local Kokoro speech, Android and iOS source projects, and portable browser hosts for macOS and Linux.

## Repository layout

| Folder | Contents |
| --- | --- |
| [web](web/) | Browser studio and PWA assets |
| [backend](backend/) | Local voice server and Python requirements |
| [commerce](commerce/) | Optional hosted billing, accounts and narration adapter |
| [desktop](desktop/) | Desktop launchers and packaging |
| [mobile](mobile/) | Android and iOS projects |
| [docs](docs/) | Platform guides, screenshots and project documentation |
| [downloads](downloads/) | Versioned platform download indexes |
| [store-listing](store-listing/) | Store artwork and listing drafts |
| [tools](tools/) | Utility scripts |
| [tests](tests/) | Automated checks |

## Studio tools

- Soundboard with synthesized effects, audio uploads, clip placement and WAV export.
- Multitrack editing with cut, copy, paste, trim, split, join, merge, undo and redo.
- Waveform previews, track volume, pan, mute, solo and volume automation.
- EQ, filters, compression, limiting, noise gate, de-essing, spectral noise reduction, stereo width, reverb, echo, chorus, flanger, tremolo and distortion.
- Experimental pitch shifting and time stretching, each limited to 30 seconds per selection.
- Clip analysis for peak, RMS, estimated tempo and key.
- Drum sequencer, synth piano roll, MIDI pattern export and WAV track export.
- Mastering and podcast presets, project files and browser-local recovery copies.
- Script-based narration with editable emotion and voice tags. Windows includes Kokoro presets across eight languages. Android can render installed offline system voices to WAV. Other portable hosts use browser/device voices where supported.
- Studio Light, Midnight and optional Retro themes.

Noise reduction uses the first 0.2 seconds of the selected audio as its noise profile. Start the selection with room tone. Pitch and time processing use local overlap methods and may introduce artifacts. Tempo and key estimates can be inaccurate. Save project files regularly because browser recovery storage can be cleared.

## Run from source

For the web editor, serve the web directory over localhost:

    python -m http.server 8080 --directory web

Open http://localhost:8080. For local Kokoro speech, follow the Python setup below and run the local server.

    python3.11 -m venv .venv
    # Activate the environment using your platform's activation command.
    python -m pip install -r backend/requirements-voice.txt pywebview
    python -m pip install https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl
    python desktop/fetch-model.py
    python backend/local-voice-server.py

Kokoro requires PyTorch and pronunciation dependencies. Install an appropriate PyTorch build and eSpeak NG when required by your platform. Model downloads require internet access during setup.

## Device builds

See [PLATFORMS.md](docs/PLATFORMS.md) for build commands and limitations. The manual GitHub Actions workflow under **Actions → Device builds** builds an Android debug APK, an unsigned iOS simulator app, and macOS/Linux browser hosts. It requires a suitable Xcode runner. Signed iOS device releases require Apple signing credentials.

The portable macOS and Linux hosts include the web editor and use device voices. The Python desktop launcher can provide local Kokoro on those platforms after dependency installation. Native mobile exports use the system share sheet. Test recording, speech and file exports on actual devices before release.

## Development checks

    node --check web/app.js
    node --check web/voice.js
    node --check web/audio-tools.js
    node --check web/studio-dsp.js
    node --test tests/studio-dsp.test.cjs
    python -m unittest discover -s tests
    npm ci --prefix mobile
    npm run build --prefix mobile

## Publishing

The source archive excludes virtual environments, downloaded models, runtime binaries, build outputs and dependency caches. Publish the source files and the .github directory to GitHub. Keep large Windows bundles and device binaries as release assets. Review LICENSE and docs/THIRD-PARTY-NOTICES.md before redistributing. docs/BUSINESS-PLAN.md contains the initial monetization plan.

## Scope

This is an independent studio implementation. It does not include proprietary voice catalogs, voice cloning, real-time cloud collaboration, commercial plugins, automatic vocal tuning, or AI stem separation. Features vary by browser and operating system. The project has no paid API dependency.

## Deployments

| Platform | Status | Link |
| --- | --- | --- |
| Web · GitHub Pages | Live | [Open Soundscape Lab Pro](https://ashikantony.github.io/soundscape-lab-pro/) |
| Android · iOS · desktop | Source and build workflows | [Device build instructions](docs/PLATFORMS.md) · [Actions](https://github.com/ashikantony/soundscape-lab-pro/actions/workflows/device-builds.yml) |

The web studio deploys automatically when changes reach `main`. Kokoro speech requires a separately configured local backend. App store publication has not been verified.

## Releases and downloads

Download platform packages from [GitHub Releases](https://github.com/ashikantony/soundscape-lab-pro/releases).
Browse the [v1.0.0 download folders](downloads/v1.0.0/README.md) for platform-specific links and installation notes.
The v1.0.0 release includes Windows x64, macOS Intel and Apple silicon, Linux x64 and ARM64, an Android testing APK, a Google Play upload bundle, web files and source.
See the release notes and [platform instructions](docs/PLATFORMS.md) for installation and signing limitations.

## About me

I'm **Ashik Antony**, a developer interested in frontend and backend development, secure web applications, cryptography and AI.

[GitHub profile](https://github.com/ashikantony) · [LinkedIn](https://www.linkedin.com/in/ashik-antony-a233a5201/)

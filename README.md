# StremioVR Cinema

An unofficial, free native VRChat cinema prototype with a local-only library and an explicitly shared television. The current accounts are mock Alex and Sam libraries. They require no Stremio login. Two Blender Foundation trailers play directly from their public host.

## Run the backend

With Node.js 24 and npm:

```sh
cd backend
npm ci
npm test
npm run db:local
npm run dev
```

Open `http://127.0.0.1:8787/` to create a mock import URL. With the local server running, use `npm run test:http` for the HTTP smoke test. The local Wrangler server is for loopback tests. Use a Free HTTPS Worker for real VRChat clients.

## Build the test cinema

1. Create a Worlds project in VRChat Creator Companion with Unity **2022.3.22f1** and pin **Worlds SDK 3.10.6**. It includes UdonSharp. Install Android Build Support for Quest.
2. Import the [USharpVideo v1.0.1 release package](https://github.com/MerlinVR/USharpVideo/releases/tag/v1.0.1) into the VCC project and let the SDK finish upgrading the prefab. From the repository root run `node scripts/install-unity.mjs /path/to/VCC-project`.
3. Open **Tools → StremioVR Cinema → Build Test Cinema**. Enter your approved mock pairing service origin and choose **Create scene**. The menu generates and saves a native `TestCinema.unity` scene with a VRChat descriptor, spawn, local UI, public media assets and the shared player.
4. Follow the [validation procedure](docs/TESTING.md). The **Offline demo** button loads the baked public catalog when pairing is unavailable. Playback needs network access to the video host.

| Reference | Contents |
| --- | --- |
| [STATUS.md](STATUS.md) | Verified functionality and blockers |
| [HANDOFF.md](HANDOFF.md) | Continuation instructions |
| [Architecture](docs/ARCHITECTURE.md) | URL path, security decisions and source review |
| [Contracts v1](contracts/v1/README.md) | API, mock fixtures and media manifest |
| [Free Worker setup](docs/DEPLOYMENT.md) | Optional hosted mock pairing for the multiplayer test |

Code is MIT licensed. USharpVideo is separately distributed under MIT. Film attribution is in the media manifest and visible in the generated cinema. [Big Buck Bunny license](https://peach.blender.org/about/), [Sintel license](https://durian.blender.org/sharing/).

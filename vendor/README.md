# Vendored libraries

Everything here is loaded locally at run time. No CDN, no network requests to third parties.

## three.js 0.187.0 (r187), MIT

Source: npm package `three@0.187.0` (tarball `three-0.187.0.tgz`,
SHA-256 `ff540832ded0cfe919764d24a3d88f3e2a05f23303f876423e4f893841e90728`,
npm shasum `face29ee2de9bcc31a1b573a76f224e35e0b2894`).
Files taken from the tarball; the only change is the one import line described below.
The licence is in `three/LICENSE`.

| File here | From the package | SHA-256 |
|---|---|---|
| `three/three.module.js` | `build/three.module.js` | `104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341` |
| `three/three.core.js` | `build/three.core.js` | `613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578` |
| `three/addons/environments/RoomEnvironment.js` | `examples/jsm/environments/RoomEnvironment.js` | **patched**, see below. Original `55f466192cc84298755a424c5e040345006b2ee1455589b3b54126c2ea4123f4`; patched `dbc78a606724508ea6ddfb376b63689761cad07c49d879d0fa9c2ddc45c27dbc` |
| `three/addons/loaders/GLTFLoader.js` | `examples/jsm/loaders/GLTFLoader.js` | **patched** (same one line). Original `532ac726e120039acbcd6cf54328c57acbf7b438176afaa6951257126d11bff1`; patched `eedeafc3e90a360570045e72005333a2abde65f96bc332be1b05a19d0241460d` |
| `three/addons/utils/BufferGeometryUtils.js` | `examples/jsm/utils/BufferGeometryUtils.js` | **patched** (same one line). Original `7bda2a8ba836b2bcf67cb938d4b9e1bb5d1b1bc616817103ed858c0b58296ce7`; patched `dba1b5dccc418f494eae6f1e731ec82734b2eaf3321b1db04c4321b16c1ea549` |
| `three/addons/utils/SkeletonUtils.js` | `examples/jsm/utils/SkeletonUtils.js` | **patched** (same one line). Original `b1632a703206c3d830de9fcbe515696770d04b71a15ee6b50afa6d2c3298c86f`; patched `28017bf37d0ecb0c4be6048db759ff14df729a562464830b064d4cc239c5af17` |
| `three/addons/exporters/GLTFExporter.js` | `examples/jsm/exporters/GLTFExporter.js` | **patched** (same one line). Original `569793baeba62baeb4ab0b3619b6b1495b45d4b2ba9690430497adb58307bdf2`; patched `4c6ebe8be5b6cfa0b5a94bc8da3c1fe4c0720af93d61471a2a29ae9ff8a4a3b0` |
| `three/LICENSE` | `LICENSE` | `8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc` |

Check: `cd vendor/three && sha256sum three.module.js three.core.js LICENSE`

One addon, **with one changed line**: `RoomEnvironment.js` (the studio-like room that `PMREMGenerator` turns into reflections, no download, no image) imports the bare name `three`, which needs an import map (an inline script, not allowed by the base's content policy), so its line `} from 'three';` is `} from '../../three.module.js';` here, and nothing else differs (`diff` against the file in the tarball shows that one line). Files of the game import this folder by relative path.

More addons, same single changed line (`} from 'three';` to `} from '../../three.module.js';`): `GLTFLoader.js` with its two helpers `BufferGeometryUtils.js` and `SkeletonUtils.js` (loads the car models, `docs/CAR-MODELS.md`) and `GLTFExporter.js` (only used by `tools/export-s15.mjs` in Node to write the test model; the game does not load it). The meshopt decoder is **not** vendored: it carries inline WebAssembly, which the content policy would have to allow; car files are uncompressed for now.

To update: `npm pack three@<version>` in a scratch folder, copy the same three files, update this table.

## Addons of the hero corner (r187)

Same release as the core, MIT. Each file has its `import ... from 'three'` changed to the relative `../../three.module.js`; nothing else. sha256 of the vendored files:

| File | sha256 |
|---|---|
| `three/addons/postprocessing/EffectComposer.js` | `af78417adddaa482b742ddcfdf551ca0b35d77d58493f2e96439fdc219905ef0` |
| `three/addons/postprocessing/GTAOPass.js` | `165b2e02e241b42aeb9d9ad7ce1166bffd854d3d46ff87ca1a8d509dcbce5467` |
| `three/addons/postprocessing/MaskPass.js` | `7cd08eee9d5d6f5578beaddbdcbe9c384f6873810af27f22ab7db3ceeb127aa3` |
| `three/addons/postprocessing/OutputPass.js` | `e31bb5e6843c43e99113198824c2242b95abe2ed9047e725691fd6453fc8321f` |
| `three/addons/postprocessing/Pass.js` | `ac015c53e4a491b4f071535d003e6208ec56e00cfbb74942d93556dd53c45673` |
| `three/addons/postprocessing/RenderPass.js` | `11d4309065ed205241291a6e1e3f6d54acd11ee16a753313a2b4b33a5ce4b189` |
| `three/addons/postprocessing/ShaderPass.js` | `1a07592b97c68fec70b9ece4ee32522878c9e71e8364c10f359480b8cd676ef2` |
| `three/addons/postprocessing/UnrealBloomPass.js` | `246ded822cd0fc5643b5bdc53e9542deeae168d2550c010891264920abb4bca2` |
| `three/addons/shaders/CopyShader.js` | `a33057d5ac91c43304c186ac0e8816e62bb2ed471d3a00ff3018dfd5c0389718` |
| `three/addons/shaders/GTAOShader.js` | `cf3fb550d30c96f6f3ad4875279bc5f8ccb29df35bb708389a61e52a38ecff9b` |
| `three/addons/shaders/LuminosityHighPassShader.js` | `123c9d8c4155fa296822eb3325574e82a6c5f4cb30eed065c6cc073ba7ca3bbe` |
| `three/addons/shaders/OutputShader.js` | `353479f77a8d7e2629d49ccac9fc2f5dbfdda5442e0adf867b00377a2fcb0cb2` |
| `three/addons/shaders/PoissonDenoiseShader.js` | `3ed25fe8a75f85dfd3f86e89d040cf346a0b772c60a331f853995c160a190475` |
| `three/addons/math/SimplexNoise.js` | `4b1455617135e6b477de76244de07547d95570643379b72f4758e50161b06072` |
| `three/addons/loaders/HDRLoader.js` | `f98403abc4846e4929df2d58aaaa835b1982fccfe414f37b20d0c9631993947c` |

# Third-party notices

## TinyASR

- Project: [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr)
- Runtime: `web/tinyasr.wasm`, pinned to commit `39021c5372df3d311c9968583c60331e03ab097b`.
- Cantonese model and Silero VAD: [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR), pinned to revision `0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239` (`models/yue.tzf.gz` and `models/silero_vad.onnx.gz`).
- License: GNU GPL-3.0-or-later. The upstream model card also lists an additional permission for app stores; see the [upstream license](https://huggingface.co/TelegramMessenger/TinyASR/tree/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/LICENSE) and [model card](https://huggingface.co/TelegramMessenger/TinyASR).
- The runtime and model are downloaded by the user on first use and are not stored in this repository. Only the selected model/runtime assets are downloaded; microphone audio is processed locally.

## TinyTranslate

- Project: [dkaraush/tinytranslate](https://github.com/dkaraush/tinytranslate)
- Runtime: `web/tinytranslate.wasm` and `web/tinytranslate-scalar.wasm`, pinned to revision `7a5531ca12c0712394664dd7dc9f94d888c9a6c5`.
- Language model packs: downloaded from the same pinned revision in `models/` and cached by the browser; the model files are not stored in this repository.
- License: Apache License 2.0 ([upstream license](https://github.com/dkaraush/tinytranslate/blob/7a5531ca12c0712394664dd7dc9f94d888c9a6c5/LICENSE)).
- Translation runs in a browser worker. Caption text stays on-device; network requests fetch only the WASM runtime and selected model packs.

The project license is GPL-3.0-or-later. The complete GPL text is in the repository root `LICENSE`.

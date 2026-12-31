# Third-party notices

## TinyASR

- Project: [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr)
- Runtime: `web/tinyasr.wasm`, pinned to commit `39021c5372df3d311c9968583c60331e03ab097b`.
- Cantonese model and Silero VAD: [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR), pinned to revision `0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239` (`models/yue.tzf.gz` and `models/silero_vad.onnx.gz`).
- License: GNU GPL-3.0-or-later. The upstream model card also lists an additional permission for app stores; see the [upstream license](https://huggingface.co/TelegramMessenger/TinyASR/tree/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/LICENSE) and [model card](https://huggingface.co/TelegramMessenger/TinyASR).
- The runtime and model are downloaded by the user on first use and are not stored in this repository. Only the selected model/runtime assets are downloaded; microphone audio is processed locally.

The project license is GPL-3.0-or-later. The complete GPL text is in the repository root `LICENSE`.

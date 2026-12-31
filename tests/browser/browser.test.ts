import { afterAll, beforeAll, test } from "vite-plus/test";
import { createServer } from "vite-plus";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { runAudioFeatureBrowserChecks } from "./audio_features_checks.ts";
import { runCaptionSpacingBrowserChecks } from "./caption_spacing_checks.ts";
import { runCloudRecognitionChecks } from "./cloud_recognition_checks.ts";
import { runPresetMigrationBrowserChecks } from "./confirmed_migration_checks.ts";
import { runPreviewBackgroundChecks } from "./preview_background_checks.ts";
import { runInterimCaptionBrowserChecks } from "./interim_caption_checks.ts";
import { runMicrophoneBrowserChecks } from "./mic_checks.ts";
import { runSoftPauseBrowserChecks } from "./soft_checks.ts";
import { runSpeechFontBrowserChecks } from "./speech_font_checks.ts";
import { runTabAudioBrowserChecks } from "./tab_audio_checks.ts";
import { runTinyAsrFocusBrowserChecks } from "./tinyasr_focus_checks.ts";
import { runTrackStallBrowserChecks } from "./track_stall_checks.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const originalRoot = process.env.JIMAKU_ROOT;
let server: Awaited<ReturnType<typeof createServer>> | undefined;

beforeAll(async () => {
  server = await createServer({
    configFile: resolve(root, "vite.config.ts"),
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string")
    throw new Error("Vite test server did not expose a TCP port.");
  process.env.JIMAKU_ROOT = `http://127.0.0.1:${address.port}/`;
}, 60_000);

afterAll(async () => {
  if (originalRoot === undefined) delete process.env.JIMAKU_ROOT;
  else process.env.JIMAKU_ROOT = originalRoot;
  if (server) await server.close();
});

test("browser: interim speech and translation behavior", runInterimCaptionBrowserChecks, 60_000);
test("browser: saved preset migration behavior", runPresetMigrationBrowserChecks, 60_000);
test("browser: speech-to-translation spacing behavior", runCaptionSpacingBrowserChecks, 60_000);
test("browser: cloud recognition recovery guidance", runCloudRecognitionChecks, 60_000);
test("browser: transparent preview background behavior", runPreviewBackgroundChecks, 60_000);
test("browser: TinyASR missing-model focus behavior", runTinyAsrFocusBrowserChecks, 60_000);
test("browser: microphone and audio processing behavior", runAudioFeatureBrowserChecks, 120_000);
test("browser: stalled microphone recovery behavior", runTrackStallBrowserChecks, 120_000);
test("browser: microphone selection and meter behavior", runMicrophoneBrowserChecks, 60_000);
test("browser: Chrome tab audio input behavior", runTabAudioBrowserChecks, 120_000);
test(
  "browser: pause fallback and confirmed continuation behavior",
  runSoftPauseBrowserChecks,
  60_000,
);
test(
  "browser: recognition font and overlay rendering behavior",
  runSpeechFontBrowserChecks,
  60_000,
);

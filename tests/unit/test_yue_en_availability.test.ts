import { test } from "vite-plus/test";
import { runCantoneseAvailabilityChecks } from "./yue_en_availability_checks.ts";

test("TinyTranslate normalizes supported Cantonese and Chinese pairs", runCantoneseAvailabilityChecks);

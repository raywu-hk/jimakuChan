import { test } from "vite-plus/test";
import { runCantoneseAvailabilityChecks } from "./yue_en_availability_checks.ts";

test("Cantonese translation availability behavior", runCantoneseAvailabilityChecks);

import { test } from "vite-plus/test";
import { runLanguageCodeChecks } from "./language_codes_checks.ts";

test("language code migration behavior", runLanguageCodeChecks);

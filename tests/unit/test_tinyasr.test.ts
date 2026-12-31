import { test } from "vite-plus/test";
import { runTinyAsrChecks } from "./tinyasr_checks.ts";

test("TinyASR routing, timing, result, and cleanup behavior", runTinyAsrChecks);

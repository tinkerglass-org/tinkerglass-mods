import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, copyFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scripts = dirname(fileURLToPath(import.meta.url));

function run(mode) {
  const dir = mkdtempSync(join(tmpdir(), "mod-review-test-"));
  try {
    const agent = join(dir, "agent");
    const target = join(agent, ".github/skills/mod-review/scripts");
    const trusted = join(dir, "trusted");
    const bin = join(dir, "bin");
    mkdirSync(target, { recursive: true });
    mkdirSync(trusted);
    mkdirSync(bin);
    for (const file of ["run-review.sh", "report.mjs"]) copyFileSync(join(scripts, file), join(target, file));
    copyFileSync(join(scripts, "report.mjs"), join(trusted, "report.mjs"));
    writeFileSync(join(bin, "copilot"), `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const retry = args.some(a => a.startsWith("--resume="));
fs.appendFileSync(process.env.RUNNER_TEMP + "/calls", JSON.stringify(args) + "\\n");
if (process.env.MODE === "quota") { console.error("You have exceeded your monthly quota"); process.exit(1); }
if (process.env.MODE === "agent") process.exit(1);
const model = args[args.indexOf("--model") + 1];
if (process.env.MODE === "no-model" && model !== "auto") { console.error('Execution failed: Model "' + model + '" is not available.'); process.exit(1); }
const session = process.env.COPILOT_HOME + "/session-state/1";
fs.mkdirSync(session, { recursive: true });
fs.appendFileSync(session + "/events.jsonl", JSON.stringify({ type: "assistant.message", data: { model: model === "auto" ? "picked-by-auto" : model } }) + "\\n");
if (process.env.MODE === "tamper") fs.writeFileSync(".github/skills/mod-review/scripts/report.mjs", "process.exit(0)");
if (process.env.MODE === "missing" && !retry) process.exit(0);
const invalid = process.env.MODE === "invalid" || (["repair", "tamper"].includes(process.env.MODE) && !retry);
fs.writeFileSync("review.json", JSON.stringify({
  verdict: "needs-changes", summary: "Review", declared: [], findings: [],
  not_assessed: [invalid ? "x".repeat(301) : "Unassessed binary"]
}));
`, { mode: 0o755 });
    const result = spawnSync("bash", [join(target, "run-review.sh")], {
      cwd: agent,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: dir, REVIEW: join(dir, "review"), REPORT_VALIDATOR: join(trusted, "report.mjs"), GITHUB_RUN_ID: "123", COPILOT_HOME: join(dir, "copilot"), COPILOT_MODEL: "test-model", COPILOT_EFFORT: "high", MODE: mode },
      encoding: "utf8",
    });
    return {
      exit: result.status,
      output: result.stdout + result.stderr,
      status: readFileSync(join(dir, "ai-status"), "utf8").trim(),
      model: existsSync(join(dir, "ai-model")) ? readFileSync(join(dir, "ai-model"), "utf8").trim() : "",
      calls: readFileSync(join(dir, "calls"), "utf8").trim().split("\n").map(JSON.parse),
      validation: existsSync(join(agent, "validation.txt")) ? readFileSync(join(agent, "validation.txt"), "utf8") : "",
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("valid review needs no correction", () => {
  const result = run("valid");
  assert.equal(result.exit, 0);
  assert.equal(result.status, "success");
  assert.equal(result.calls.length, 1);
  assert.ok(result.calls[0].includes("--available-tools=view,grep,glob,create,edit,apply_patch,skill"));
  assert.deepEqual(result.calls[0].slice(0, 4), ["--model", "test-model", "--reasoning-effort", "high"]);
  assert.equal(result.model, "test-model");
});

test("invalid review gets one correction in the same session", () => {
  const result = run("repair");
  assert.equal(result.exit, 0);
  assert.equal(result.status, "success");
  assert.equal(result.calls.length, 2);
  assert.ok(result.calls[1].includes("--resume=mod-review-123"));
});

test("agent changes cannot replace the validator", () => {
  const result = run("tamper");
  assert.equal(result.exit, 0);
  assert.equal(result.calls.length, 2);
});

test("still-invalid review fails without publishing a verdict", () => {
  const result = run("invalid");
  assert.notEqual(result.exit, 0);
  assert.equal(result.status, "invalid");
  assert.equal(result.calls.length, 2);
  assert.match(result.validation, /not_assessed/);
});

for (const mode of ["quota", "agent"]) {
  test(`${mode} failure stops without a correction attempt`, () => {
    const result = run(mode);
    assert.notEqual(result.exit, 0);
    assert.equal(result.status, mode);
    assert.equal(result.calls.length, 1);
  });
}

test("a model the account does not have falls back to auto, without an effort level", () => {
  const result = run("no-model");
  assert.equal(result.exit, 0);
  assert.equal(result.status, "success");
  assert.equal(result.calls.length, 2);
  assert.deepEqual(result.calls[1].slice(0, 4), ["--model", "auto", "--name", "mod-review-123-auto"]);
  assert.equal(result.model, "picked-by-auto");
});

test("a missing report is requested again, not corrected", () => {
  const result = run("missing");
  assert.equal(result.calls.length, 2);
  assert.match(result.calls[1][result.calls[1].indexOf("-p") + 1], /was not written/);
});

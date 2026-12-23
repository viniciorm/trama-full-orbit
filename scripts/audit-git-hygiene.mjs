#!/usr/bin/env node
/**
 * verify-no-secrets.mjs
 * Scans Git commit history, tracked file list, and working tree (excluding .env, node_modules, .next)
 * to ensure zero private keys, API keys, or production credentials exist in repository history.
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

const SECRET_PATTERNS = [
  {
    name: "Stellar Secret Seed (S...)",
    regex: /\bS[A-Z2-7]{55}\b/g,
    allowList: [
      // Placeholder examples only if explicitly synthetic all-A / all-Z
      "SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    ],
  },
  {
    name: "Non-empty TRUSTLESS_WORK_API_KEY assignment",
    regex: /TRUSTLESS_WORK_API_KEY\s*=\s*["']?[A-Za-z0-9_\-.]{12,}["']?/g,
    allowList: ["tw_unit_test_dummy_key"],
  },
  {
    name: "Non-empty OZ_RELAYER_API_KEY assignment",
    regex: /OZ_RELAYER_API_KEY\s*=\s*["']?[A-Za-z0-9_\-.]{12,}["']?/g,
    allowList: [],
  },
  {
    name: "Non-empty KOYWE_CLIENT_SECRET assignment",
    regex: /KOYWE_CLIENT_SECRET\s*=\s*["']?[A-Za-z0-9_\-.]{12,}["']?/g,
    allowList: [],
  },
  {
    name: "Neon / Managed Postgres URL with credentials",
    regex: /postgres(?:ql)?:\/\/[^/\s"']+:[^@\s"']+@(?!127\.0\.0\.1|localhost|postgres:)[^\s"']+/gi,
    allowList: [
      "postgresql://USER:PASSWORD@HOST/DATABASE",
      "postgresql://user:password@ep-example.us-east-2.aws.neon.tech/neondb",
    ],
  },
  {
    name: "Private Key PEM Block",
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    allowList: [],
  },
];

const FORBIDDEN_TRACKED_FILES = [
  /^\.env$/,
  /^\.env\.(?!example$)[^/]+$/,
  /\.pem$/i,
  /\.key$/i,
  /id_rsa/i,
];

function scanContent(label, text, findings) {
  for (const rule of SECRET_PATTERNS) {
    const matches = text.match(rule.regex) ?? [];
    for (const m of matches) {
      if (rule.allowList.some((allowed) => m.includes(allowed))) continue;
      findings.push({
        scope: label,
        rule: rule.name,
        preview: `${m.slice(0, 6)}...[REDACTED len=${m.length}]`,
      });
    }
  }
}

function main() {
  const findings = [];

  // 1. Check tracked filenames
  const trackedRaw = execSync("git ls-files", { cwd: ROOT, encoding: "utf8" });
  const trackedFiles = trackedRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const relPath of trackedFiles) {
    for (const forbidden of FORBIDDEN_TRACKED_FILES) {
      if (forbidden.test(path.basename(relPath)) || forbidden.test(relPath)) {
        findings.push({
          scope: "git-ls-files",
          rule: "Forbidden tracked secret/env file",
          preview: relPath,
        });
      }
    }

    const fullPath = path.join(ROOT, relPath);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      const content = fs.readFileSync(fullPath, "utf8");
      scanContent(`working-tree:${relPath}`, content, findings);
    }
  }

  // 2. Check untracked non-ignored files (to ensure no accidental secret files are about to be staged)
  const untrackedRaw = execSync("git ls-files --others --exclude-standard", {
    cwd: ROOT,
    encoding: "utf8",
  });
  const untrackedFiles = untrackedRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const relPath of untrackedFiles) {
    for (const forbidden of FORBIDDEN_TRACKED_FILES) {
      if (forbidden.test(path.basename(relPath)) || forbidden.test(relPath)) {
        findings.push({
          scope: "untracked-unignored",
          rule: "Forbidden unignored secret/env file",
          preview: relPath,
        });
      }
    }
    const fullPath = path.join(ROOT, relPath);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      const content = fs.readFileSync(fullPath, "utf8");
      scanContent(`untracked:${relPath}`, content, findings);
    }
  }

  // 3. Scan full Git commit patch history across all local branches
  const gitLogPatch = execSync("git log --all -p", {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  });
  scanContent("git-log-all-patches", gitLogPatch, findings);

  if (findings.length > 0) {
    console.error("SECRET SCAN FAILED — Findings detected:");
    console.error(JSON.stringify(findings, null, 2));
    process.exit(1);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        trackedFilesScanned: trackedFiles.length,
        untrackedFilesScanned: untrackedFiles.length,
        gitLogBytesScanned: Buffer.byteLength(gitLogPatch, "utf8"),
        findings: 0,
      },
      null,
      2,
    ),
  );
}

main();

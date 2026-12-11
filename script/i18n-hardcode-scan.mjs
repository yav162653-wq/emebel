import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = process.cwd();
const sourceRoot = join(root, "client", "src");
const allowedText = new Set([
  "SPACE.",
  "Oʻzbekcha",
  "UZS",
  "USD",
  "KZT",
  "RUB",
]);

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(path));
    else if (/\.(tsx?|jsx?)$/.test(entry.name) && !entry.name.includes(".test.")) files.push(path);
  }
  return files;
}

const files = await listFiles(sourceRoot);
const findings = [];
for (const file of files) {
  if (file.startsWith(join(sourceRoot, "locales"))) continue;
  const text = await readFile(file, "utf8");
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const jsxText = line.match(/>\s*([A-Za-zА-Яа-я][^<{]*?)\s*</u);
    if (jsxText) {
      const value = jsxText[1].trim();
      if (value && !allowedText.has(value) && !value.startsWith("{")) {
        findings.push({ file: relative(root, file), line: index + 1, kind: "jsx-text", value });
      }
    }
    const toastLiteral = line.match(/(?:title|description|placeholder|label|aria-label)\s*[:=]\s*["']([^"']{3,})["']/);
    if (toastLiteral) {
      const value = toastLiteral[1].trim();
      if (!allowedText.has(value)) {
        findings.push({ file: relative(root, file), line: index + 1, kind: "literal-prop", value });
      }
    }
  });
}

console.log(`i18n hardcoded-text scan: ${findings.length} findings`);
for (const finding of findings.slice(0, 100)) {
  console.log(`${finding.file}:${finding.line} [${finding.kind}] ${finding.value}`);
}

if (process.argv.includes("--strict") && findings.length > 0) process.exitCode = 1;

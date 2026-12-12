import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import ts from "typescript";

const root = process.cwd();
const sourceRoot = join(root, "client", "src");
const excludedFiles = /(?:\.test|\.spec)\.[cm]?[jt]sx?$/i;
const excludedDirectories = new Set(["test", "tests", "__tests__", "__mocks__"]);
const translatableAttributes = new Set([
  "alt",
  "aria-description",
  "aria-label",
  "aria-roledescription",
  "placeholder",
  "title",
]);
const nonUiLiterals = new Set([
  "Google",
  "GitHub",
  "Telegram",
  "Apple",
  "SPACE.",
  "Space Furniture",
  "SP-",
  "UZS",
  "USD",
  "KZT",
  "RUB",
]);

function isUiText(value) {
  const text = value.trim();
  return text.length > 1
    && /[\p{L}]/u.test(text)
    && !/^&[a-z]+;$/i.test(text)
    && !/^(?:nav|common|auth|account|admin|cart|checkout|landing|product|shop|storeSetup|wishlist)\.[\w.]+$/.test(text)
    && !nonUiLiterals.has(text)
    && !/^(?:[A-Z]{2,5}|[A-Z][a-z]+(?:[A-Z][a-z]+)+)$/.test(text);
}

function literalText(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ");
  }
  return undefined;
}

export function analyzeSource(source, filePath) {
  if (excludedFiles.test(filePath)
    || filePath.split(/[\\/]/).some((part) => excludedDirectories.has(part))) return [];

  const sourceFile = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true,
    filePath.endsWith(".tsx") || filePath.endsWith(".jsx")
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS);
  const findings = [];
  const seen = new Set();
  const add = (node, kind, value) => {
    if (!isUiText(value)) return;
    const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    const marker = `${position}:${kind}:${value}`;
    if (seen.has(marker)) return;
    seen.add(marker);
    findings.push({ file: filePath, line: position, kind, value: value.trim() });
  };
  const inspectExpression = (node, kind) => {
    const value = literalText(node);
    if (value !== undefined) add(node, kind, value);
    else if (ts.isConditionalExpression(node)) {
      inspectExpression(node.whenTrue, kind);
      inspectExpression(node.whenFalse, kind);
    }
  };

  function visit(node) {
    if (ts.isJsxText(node)) add(node, "jsx-text", node.text);

    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText(sourceFile);
      if (translatableAttributes.has(name)) {
        if (ts.isStringLiteralLike(node.initializer)) {
          add(node.initializer, "jsx-attribute", node.initializer.text);
        } else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) {
          inspectExpression(node.initializer.expression, "jsx-attribute");
        }
      } else if (name === "children" && ts.isStringLiteralLike(node.initializer)) {
        add(node.initializer, "jsx-attribute", node.initializer.text);
      }
    }

    if (ts.isJsxExpression(node) && node.expression) {
      const parent = node.parent;
      if (ts.isJsxElement(parent) || ts.isJsxFragment(parent) || ts.isJsxSelfClosingElement(parent)) {
        inspectExpression(node.expression, "jsx-expression");
      }
    }

    if (ts.isPropertyAssignment(node)) {
      const propertyName = node.name.getText(sourceFile).replace(/^["']|["']$/g, "");
      if (["description", "label", "placeholder", "title"].includes(propertyName)) {
        inspectExpression(node.initializer, "ui-property");
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(sourceFile);
      if (/(?:setErrorMessage|setValidationError|confirm|alert)$/.test(callee)) {
        for (const argument of node.arguments) inspectExpression(argument, "ui-message");
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return findings;
}

export function exitCodeForFindings(findings, strict) {
  return strict && findings.length > 0 ? 1 : 0;
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!excludedDirectories.has(entry.name)) files.push(...await listFiles(path));
    } else if (/\.[cm]?[jt]sx?$/i.test(entry.name) && !excludedFiles.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

async function scan() {
  const findings = [];
  for (const file of await listFiles(sourceRoot)) {
    if (file.split(sep).includes("locales")) continue;
    const text = await readFile(file, "utf8");
    findings.push(...analyzeSource(text, relative(root, file)));
  }

  console.log(`i18n hardcoded-text scan: ${findings.length} findings`);
  for (const finding of findings) {
    console.log(`${finding.file}:${finding.line} [${finding.kind}] ${finding.value}`);
  }
  process.exitCode = exitCodeForFindings(findings, process.argv.includes("--strict"));
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, "/")}`).href) {
  await scan();
}

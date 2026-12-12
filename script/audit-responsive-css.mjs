import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const sourceRoot = join(projectRoot, "client", "src");
const stylesheet = readFileSync(join(sourceRoot, "index.css"), "utf8");
const tailwindConfig = readFileSync(join(projectRoot, "tailwind.config.ts"), "utf8");
const issues = [];

function listSourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return listSourceFiles(path);
    return /\.(?:css|tsx|ts)$/.test(entry.name) ? [path] : [];
  });
}

const headerFontTokens = new Map(
  Array.from(stylesheet.matchAll(/(--header-[\w-]*font-size)\s*:\s*([^;]+);/g), (match) => [
    match[1],
    match[2].trim(),
  ]),
);
for (const match of stylesheet.matchAll(/(?:^|[;{])\s*font-size\s*:\s*([^;}]+)/gim)) {
  const value = match[1].trim();
  const headerToken = value.match(/var\((--header-[\w-]*font-size)\)/);
  if (headerToken) {
    if (!headerFontTokens.get(headerToken[1])?.includes("clamp(")) {
      issues.push(`Static CSS font-size: ${value}`);
    }
  } else if (!value.includes("clamp(")) {
    issues.push(`Static CSS font-size: ${value}`);
  }
}

const typeTokens = new Map(
  Array.from(stylesheet.matchAll(/--type-([\w-]+)\s*:\s*([^;]+);/g), (match) => [
    match[1],
    match[2].trim(),
  ]),
);
for (const [name, value] of typeTokens) {
  if (!value.includes("clamp(")) issues.push(`Typography token --type-${name} is not clamp-based.`);
}

for (const path of listSourceFiles(sourceRoot)) {
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(/\btext-\[([^\]]+)\]/g)) {
    const value = match[1];
    const tokenMatch = value.match(/var\(--type-([\w-]+)\)/);
    const hasClamp = value.includes("clamp(");
    const containsStaticLength = /(?:^|:)-?(?:\d|\.\d+)(?:px|rem|em|vw|vh)\b/.test(value);
    if (tokenMatch && !typeTokens.has(tokenMatch[1])) {
      issues.push(`${path}: unknown typography token ${tokenMatch[1]}.`);
    } else if (containsStaticLength && !hasClamp && !tokenMatch) {
      issues.push(`${path}: static arbitrary text size ${value}.`);
    }
  }
}

const fontSizeBlock = tailwindConfig.match(/const responsiveFontSizes = \{([\s\S]*?)\n\};/);
if (!fontSizeBlock) {
  issues.push("Tailwind responsive font-size scale is missing.");
} else {
  for (const match of fontSizeBlock[1].matchAll(/(?:"([^"]+)"|(\w+)):\s*"([^"]+)"/g)) {
    const name = match[1] ?? match[2];
    const value = match[3];
    const tokenMatch = value.match(/var\(--type-([\w-]+)\)/);
    if (!tokenMatch || !typeTokens.has(tokenMatch[1])) {
      issues.push(`Tailwind text-${name} does not use a defined responsive token.`);
    }
  }
}

for (const [name, value] of [
  ["md", "600px"],
  ["lg", "840px"],
  ["xl", "1200px"],
  ["2xl", "1600px"],
]) {
  const screenName = name === "2xl" ? '"2xl"' : `\\b${name}`;
  if (!new RegExp(`${screenName}:\\s*"${value}"`).test(tailwindConfig)) {
    issues.push(`Tailwind ${name} breakpoint must be ${value}.`);
  }
}

for (const [name, value] of [
  ["compact", "0"],
  ["medium", "600px"],
  ["expanded", "840px"],
  ["large", "1200px"],
  ["xl", "1600px"],
]) {
  if (!new RegExp(`--bp-${name}:\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")};`).test(stylesheet)) {
    issues.push(`CSS breakpoint token --bp-${name} must be ${value}.`);
  }
}

if (issues.length > 0) {
  console.error(`Responsive CSS audit failed with ${issues.length} finding(s):`);
  for (const issue of issues) console.error(`- ${issue}`);
  process.exitCode = 1;
} else {
  console.log(
    `Responsive CSS audit passed: ${typeTokens.size} clamp-based typography tokens, 0 static font-size declarations, and required breakpoints verified.`,
  );
}

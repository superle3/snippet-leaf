/// <reference types="node" />

import { readFileSync, writeFileSync } from "fs";
import { execInherit } from "./utils";

execInherit("npm run lint");
execInherit("npm run build:greasemonkey");
execInherit("npm run web:build");
execInherit("npm test");
execInherit("npm -w snippetleaf run lint");

const semanticBump = process.env.npm_package_version;

const files = [
    "package.json",
    "browser_extension/manifest.json",
    "browser_extension/package.json",
    "package-lock.json",
];
const versions: string[] = [];
for (const file of files) {
    const content = readFileSync(file, "utf-8");
    const version = JSON.parse(content).version;
    versions.push(version);
}
const maxVersion = versions.reduce((a, b) => {
    const aParts = a.split(".").map(Number);
    const bParts = b.split(".").map(Number);
    for (let i = 0; i < 3; i++) {
        if (aParts[i] > bParts[i]) return a;
        if (aParts[i] < bParts[i]) return b;
    }
    return a;
});

const [major, minor, patch] = maxVersion.split(".").map(Number);
/** @type {string} */
console.log(semanticBump, major, minor, patch);

for (const file of files) {
    const content = readFileSync(file, "utf-8");
    const json = JSON.parse(content);
    json.version = semanticBump;
    writeFileSync(file, JSON.stringify(json, null, 4) + "\n", "utf-8");
    console.log(`Bumped version in ${file} to ${semanticBump}`);
}

execInherit("npm run format");
execInherit("git add .");

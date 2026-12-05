/// <reference types="node" />

import { execInherit } from "./utils";

const UPSTREAM_REMOTE = process.env.GITHUB_UPSTREAM_REMOTE ?? "upstream";
const tagVersion = "v" + process.env.npm_package_version;
if (!tagVersion) {
    console.error("Error: npm_package_version is not defined.");
    process.exit(1);
}

execInherit(`git push "${UPSTREAM_REMOTE}" "${tagVersion}"`);
execInherit(`git push "${UPSTREAM_REMOTE}" HEAD~1:main`);

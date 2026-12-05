/// <reference types="node" />
const config = {
    /** @type {import('web-ext-option-types').BuildOptions} */
    build: {
        overwriteDest: true,
    },
    artifactsDir: "artifacts",
    /** @type {import('web-ext-option-types').SignOptions} */
    sign: {
        channel: "unlisted",
    },
    sourceDir: "./dist",
};

export default config;

import { main } from "../src/extension";
import { DEFAULT_SETTINGS } from "src/settings/default_settings";
import { getSettingsSnippets } from "src/settings/settings_parser";
import { getSettingsSnippetVariables } from "src/settings/settings_parser";
import { SETTINGS_EXPLANATIONS } from "src/settings/setting_docs";
import { DEFAULT_SETTINGS_RAW } from "src/settings/default_raw_settings";
import {
    DEFAULT_SNIPPETS,
    DEFAULT_SNIPPETS_str,
} from "src/utils/default_snippets";
import {
    DEFAULT_SNIPPET_VARIABLES,
    DEFAULT_SNIPPET_VARIABLES_str,
} from "src/utils/default_snippet_variables";
import { parseSnippets, parseSnippetsSync } from "src/snippets/parse";
import {
    parseSnippetVariables,
    parseSnippetVariablesSync,
} from "src/snippets/intermediate-parse";

export {
    DEFAULT_SETTINGS,
    SETTINGS_EXPLANATIONS,
    getSettingsSnippetVariables,
    getSettingsSnippets,
    DEFAULT_SETTINGS_RAW,
    DEFAULT_SNIPPETS_str,
    DEFAULT_SNIPPETS,
    DEFAULT_SNIPPET_VARIABLES,
    DEFAULT_SNIPPET_VARIABLES_str,
    parseSnippetsSync,
    parseSnippets,
    parseSnippetVariablesSync,
    parseSnippetVariables,
    main as latex_suite,
};

export type { RawSnippet, SnippetVariables } from "../src/extension";
export type {
    LatexSuitePluginSettingsRaw,
    LatexSuiteCMSettings,
    LatexSuitePluginSettings,
} from "../src/settings/raw_settings";
export type { LatexSuitePluginSettingsExplanations } from "../src/settings/raw_settings";
export type { Snippet } from "../src/snippets/snippets.ts";
export type { LatexSuiteFacet } from "src/settings/settings";

import { type Extension } from "@codemirror/state";
import { keymap, type KeyBinding } from "@codemirror/view";
import type { LatexSuitePluginSettings } from "codemirror_extension/codemirror_extensions";

const toggleAllFeatures = (
    settings: LatexSuitePluginSettings,
    setEditorExtensions: (settings: LatexSuitePluginSettings) => void,
): boolean => {
    const featuresToToggle = [
        "snippetsEnabled",
        "autofractionEnabled",
        "matrixShortcutsEnabled",
        "taboutEnabled",
        "autoEnlargeBrackets",
    ] as const satisfies Array<keyof LatexSuitePluginSettings>;
    const on = !featuresToToggle.some((feature) => settings[feature]);
    featuresToToggle.forEach((val) => {
        settings[val] = on;
    });
    setEditorExtensions(settings);
    return true;
};

export const getKeymaps = (
    settings: LatexSuitePluginSettings,
    setEditorExtensions: (settings: LatexSuitePluginSettings) => void,
): Extension => {
    const keymaps: KeyBinding[] = [];
    if (settings.concealToggleKey) {
        keymaps.push({
            key: settings.concealToggleKey,
            run: () => {
                settings.concealEnabled = !settings.concealEnabled;
                setEditorExtensions(settings);
                return true;
            },
        });
    }
    if (settings.toggleAllFeaturesKey) {
        keymaps.push({
            key: settings.toggleAllFeaturesKey,
            run: () => toggleAllFeatures(settings, setEditorExtensions),
        });
    }
    return keymap.of(keymaps);
};

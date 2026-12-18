import type { LatexSuitePluginSettingsRaw } from "src/settings/raw_settings";
import { DEFAULT_SETTINGS_RAW } from "src/settings/default_raw_settings";
import { EditorView, type ViewUpdate } from "@codemirror/view";
import { basicSetup } from "./ui/snippets_editor/codemirror_setup";
import type { Extension } from "@codemirror/state";
import { EditorState } from "@codemirror/state";
import { compiler } from "./typescript";
import type { SnippetVersion } from "src/snippets/parse";
import { parseSnippetVariables } from "src/snippets/intermediate-parse";
import {
    get_default_snippets,
    get_settings,
    store_settings,
} from "./browser_storage_wrapper";
import { debounce } from "./debounce";
import type { Diagnostic } from "typescript";
import * as v from "valibot";
import { MappingSchema } from "src/editor_extensions/conceal_maps";
import { mathlessArgsSchema } from "src/editor_context/default_text_areas";
import json5 from "json5";

HTMLElement.prototype.toggleClass = function (
    className: string,
    force?: boolean,
) {
    this.classList.toggle(className, force);
};
declare global {
    interface HTMLElement {
        toggleClass(className: string, force?: boolean): void;
    }
}

class Setting {
    container_element: HTMLElement;
    setting_info: HTMLElement;
    setting_control: HTMLElement;
    setting_name: HTMLElement;
    setting_desc: HTMLElement;

    setClass(className: string) {
        this.container_element.classList.add(className);
        return this;
    }
    constructor(container_element: HTMLElement) {
        const setting_div = document.createElement("div");
        setting_div.classList.add("setting-item");
        container_element.appendChild(setting_div);
        this.container_element = setting_div;

        this.setting_info = document.createElement("div");
        this.setting_info.classList.add("setting-item-info");
        this.container_element.appendChild(this.setting_info);

        this.setting_control = document.createElement("div");
        this.setting_control.classList.add("setting-item-control");
        this.container_element.appendChild(this.setting_control);

        this.setting_name = document.createElement("div");
        this.setting_name.classList.add("setting-item-name");
        this.setting_info.appendChild(this.setting_name);

        this.setting_desc = document.createElement("div");
        this.setting_desc.classList.add("setting-item-description");
        this.setting_info.appendChild(this.setting_desc);
    }

    setName(name: string) {
        this.setting_name.textContent = name;
        return this;
    }

    setHeading() {
        this.container_element.classList.add("setting-item-heading");
        return this;
    }

    setDesc(desc: string | DocumentFragment) {
        if (desc instanceof DocumentFragment) {
            this.setting_desc.appendChild(desc);
        } else {
            this.setting_desc.textContent = desc;
        }
        return this;
    }

    addToggle(callback: (toggle: ToggleComponent) => void) {
        const toggle = new ToggleComponent(this.setting_control);
        callback(toggle);
        return this;
    }

    addText(callback: (text: TextComponent) => void) {
        const text = new TextComponent(this.setting_control);
        callback(text);
        return this;
    }

    addTextArea(callback: (textArea: TextAreaComponent) => void) {
        const textArea = new TextAreaComponent(this.setting_control);
        callback(textArea);
        return this;
    }

    addDropdown(callback: (dropdown: DropDownComponent) => void) {
        callback(new DropDownComponent(this.setting_control));
        return this;
    }
}

class TextComponent {
    inputEl: HTMLInputElement;
    constructor(container_element: HTMLElement) {
        this.inputEl = document.createElement("input");
        this.inputEl.type = "text";
        container_element.appendChild(this.inputEl);
    }

    setPlaceholder(placeholder: string) {
        this.inputEl.placeholder = placeholder;
        return this;
    }
    setValue(value: string) {
        this.inputEl.value = value;
        return this;
    }
    onChange(callback: (value: string) => void) {
        this.inputEl.addEventListener("input", (event) => {
            const value = (event.target as HTMLInputElement).value;
            callback(value);
        });
        return this;
    }
}

class DropDownComponent {
    container_element: HTMLSelectElement;

    constructor(container_element: HTMLElement) {
        this.container_element = document.createElement("select");
        this.container_element.classList.add("dropdown");
        container_element.appendChild(this.container_element);
    }

    addOption(value: string, label: string) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        this.container_element.appendChild(option);
        return this;
    }

    setValue(value: string) {
        const option = this.container_element.querySelector(
            `option[value="${value}"]`,
        );

        if (!option) {
            return this;
        }
        this.container_element.value = value;
        return this;
    }

    onChange(callback: (value: string) => void) {
        this.container_element.addEventListener("change", (event) => {
            callback((event.target as HTMLSelectElement).value);
        });
        return this;
    }
}

class ToggleComponent {
    container_element: HTMLLabelElement;
    input: HTMLInputElement;
    constructor(container_element: HTMLElement) {
        this.container_element = document.createElement("label");
        this.container_element.classList.add("switch");

        const input = document.createElement("input");
        input.type = "checkbox";
        input.className = "switch-input";

        const slider = document.createElement("span");
        slider.className = "switch-slider";

        this.container_element.appendChild(input);
        this.container_element.appendChild(slider);

        container_element.appendChild(this.container_element);

        this.input = input;
    }

    setValue(value: boolean) {
        this.input.checked = value;
        return this;
    }

    onChange(callback: (value: boolean) => void) {
        this.input.addEventListener("change", (event) => {
            callback((event.target as HTMLInputElement).checked);
        });
        return this;
    }
}

class TextAreaComponent {
    container_element: HTMLTextAreaElement;
    constructor(container_element: HTMLElement) {
        this.container_element = document.createElement("textarea");
        this.container_element.spellcheck = false;
        this.container_element.className = "setting-textarea";
        this.container_element.rows = 4;
        container_element.appendChild(this.container_element);
    }

    setPlaceholder(placeholder: string) {
        this.container_element.placeholder = placeholder;
        return this;
    }

    setValue(value: string) {
        this.container_element.value = value;
        return this;
    }

    onChange(callback: (value: string) => void) {
        this.container_element.addEventListener("input", (event) => {
            const target = event.target as typeof event.target & {
                value: string;
            };
            const value = target.value;
            callback(value);
        });
        return this;
    }
}

class ExtraButtonComponent {
    container_element: HTMLElement;
    constructor(container_element: HTMLElement) {
        this.container_element = document.createElement("button");
        container_element.appendChild(this.container_element);
    }

    setIcon(icon: "checkmark" | "cross" | "trash" | "repeat") {
        switch (icon) {
            case "checkmark":
                this.container_element.innerHTML =
                    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-check"><path d="M20 6 9 17l-5-5"></path></svg>';
                break;
            case "cross":
                this.container_element.innerHTML =
                    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-x"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>';
                break;
            case "trash":
                this.container_element.innerHTML =
                    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-trash-2"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>';
                break;
            case "repeat":
                this.container_element.innerHTML =
                    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-repeat"><path d="m17 2 4 4-4 4"></path><path d="M3 11v-1a4 4 0 0 1 4-4h14"></path><path d="m7 22-4-4 4-4"></path><path d="M21 13v1a4 4 0 0 1-4 4H3"></path></svg>';
                break;
            default:
                break;
        }
        return this;
    }
    onClick(callback: () => void) {
        this.container_element.addEventListener("click", callback);
        return this;
    }
}

const settings_div_temp = document.getElementById("settings-editor");
if (!settings_div_temp) {
    throw new Error("Settings editor not found");
}
const settings_div = settings_div_temp;

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
function Ok<T>(value: T): Result<T, never> {
    return { ok: true, value };
}
function Err<E>(error: E): Result<never, E> {
    return { ok: false, error };
}

class LatexSuiteSettingTab {
    containerEl: HTMLElement;
    plugin: {
        settings: LatexSuitePluginSettingsRaw;
        saveSettings: () => Promise<void>;
    };
    constructor(
        containerEl: HTMLElement,
        plugin: {
            settings: LatexSuitePluginSettingsRaw;
            saveSettings: () => Promise<void>;
        },
    ) {
        this.containerEl = containerEl;
        this.plugin = plugin;
    }

    addHeading(containerEl: HTMLElement, name: string, _icon = "math") {
        return new Setting(containerEl).setName(name).setHeading();
    }

    display() {
        try {
            this.displaySnippetSettings();
        } finally {
            this.displayConcealSettings();
            this.displayColorHighlightBracketsSettings();
            this.displayPopupPreviewSettings();
            this.displayAutofractionSettings();
            this.displayMatrixShortcutsSettings();
            this.displayTaboutSettings();
            this.displayAutoEnlargeBracketsSettings();
            this.displayKeymapSettings();
            this.displayAdvancedSnippetSettings();
            this.displayExperimentalSettings();
            this.displayImportExportSettings();
        }
    }

    displayImportExportSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Import/Export Settings", "download");

        // Import from Obsidian
        const obsidianSetting = new Setting(containerEl)
            .setName("Import from Obsidian")
            .setDesc(
                "Import settings from Obsidian LaTeX Suite. Upload your Obsidian `data.json` file. Can be found in your vault's `.obsidian/plugins/obsidian-latex-suite` folder.",
            );

        const obsidianImportDiv = document.createElement("div");
        obsidianImportDiv.style.display = "flex";
        obsidianImportDiv.style.gap = "10px";
        obsidianImportDiv.style.alignItems = "center";

        const obsidianFileInput = document.createElement("input");
        obsidianFileInput.type = "file";
        obsidianFileInput.accept = ".json";
        obsidianFileInput.style.flex = "1";

        const obsidianImportButton = document.createElement("button");
        obsidianImportButton.textContent = "Import";
        obsidianImportButton.disabled = true;

        obsidianFileInput.addEventListener("change", (event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            obsidianImportButton.disabled = !file;
        });

        obsidianImportButton.addEventListener("click", async () => {
            const file = obsidianFileInput.files?.[0];
            if (!file) return;

            try {
                const text = await file.text();
                const obsidianSettings = JSON.parse(text);

                const convertedSettings = this.convertObsidianSettings(
                    obsidianSettings,
                    this.plugin.settings,
                );

                Object.assign(this.plugin.settings, convertedSettings);
                await this.plugin.saveSettings();

                alert("Settings imported successfully from Obsidian!");
                location.reload();
            } catch (error) {
                console.error("Failed to import Obsidian settings:", error);
                alert(
                    "Failed to import settings. Please check the file format.",
                );
            }
        });

        obsidianImportDiv.appendChild(obsidianFileInput);
        obsidianImportDiv.appendChild(obsidianImportButton);
        obsidianSetting.setting_control.appendChild(obsidianImportDiv);

        const exportSetting = new Setting(containerEl)
            .setName("Export current settings")
            .setDesc(
                "Export your current settings to a JSON file that can be imported later.",
            );

        const exportButton = document.createElement("button");
        exportButton.textContent = "Export Settings";
        exportButton.addEventListener("click", () => {
            this.exportSettings();
        });
        exportSetting.setting_control.appendChild(exportButton);

        const importSetting = new Setting(containerEl)
            .setName("Import settings")
            .setDesc("Import settings from a previously exported file.");

        const importDiv = document.createElement("div");
        importDiv.style.display = "flex";
        importDiv.style.gap = "10px";
        importDiv.style.alignItems = "center";

        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = ".json";
        fileInput.style.flex = "1";

        const importButton = document.createElement("button");
        importButton.textContent = "Import";
        importButton.disabled = true;

        fileInput.addEventListener("change", (event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            importButton.disabled = !file;
        });

        importButton.addEventListener("click", async () => {
            const file = fileInput.files?.[0];
            if (!file) return;

            try {
                const text = await file.text();
                const importedSettings = JSON.parse(text);

                if (!this.validateSettingsStructure(importedSettings)) {
                    throw new Error("Invalid settings file structure");
                }

                Object.assign(this.plugin.settings, importedSettings);
                await this.plugin.saveSettings();

                alert("Settings imported successfully!");
                location.reload();
            } catch (error) {
                console.error("Failed to import settings:", error);
                alert(
                    "Failed to import settings. Please check the file format.",
                );
                location.reload();
            }
        });

        importDiv.appendChild(fileInput);
        importDiv.appendChild(importButton);
        importSetting.setting_control.appendChild(importDiv);
    }

    convertObsidianSettings(
        obsidianSettings: Record<string, unknown>,
        oldSettings: LatexSuitePluginSettingsRaw = DEFAULT_SETTINGS_RAW,
    ): LatexSuitePluginSettingsRaw {
        // The main difference is that Obsidian uses defaultSnippetVersion 1, while this app uses 2
        // When importing from Obsidian, we keep the Obsidian defaultSnippetVersion (1) intact
        for (const key of Object.keys(obsidianSettings)) {
            if (!(key in oldSettings) && key in obsidianSettings) {
                delete obsidianSettings[key];
            }
            if (key === "snippets" && key in obsidianSettings) {
                obsidianSettings[key] =
                    "export default " + obsidianSettings[key];
            }
        }
        return { ...oldSettings, ...obsidianSettings };
    }

    validateSettingsStructure(settings: unknown): boolean {
        // Basic validation to ensure the imported object has the expected structure
        if (typeof settings !== "object" || settings === null) {
            return false;
        }

        const settingsObj = settings as Record<string, unknown>;

        // Check for some key properties that should exist in both Obsidian and this app
        const requiredKeys = [
            "snippetsEnabled",
            "snippetsTrigger",
            "concealEnabled",
        ];
        for (const key of requiredKeys) {
            if (!(key in settingsObj)) {
                console.warn(`Missing required setting: ${key}`);
                return false;
            }
        }

        // Additional validation for critical types
        if (typeof settingsObj.snippetsEnabled !== "boolean") {
            console.warn("snippetsEnabled must be boolean");
            return false;
        }

        if (typeof settingsObj.concealEnabled !== "boolean") {
            console.warn("concealEnabled must be boolean");
            return false;
        }

        return true;
    }

    exportSettings() {
        const settingsToExport = {
            ...this.plugin.settings,
            exportedAt: new Date().toISOString(),
            exportedFrom: "Snippet Leaf Browser Extension",
        };

        const dataStr = JSON.stringify(settingsToExport, null, 2);
        const dataUri =
            "data:application/json;charset=utf-8," +
            encodeURIComponent(dataStr);

        const exportFileDefaultName = `snippet-leaf-settings-${new Date().toISOString().split("T")[0]}.json`;

        const linkElement = document.createElement("a");
        linkElement.setAttribute("href", dataUri);
        linkElement.setAttribute("download", exportFileDefaultName);
        linkElement.click();
    }

    displaySnippetSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Snippets", "ballpen");

        new Setting(containerEl)
            .setName("Enabled")
            .setDesc("Whether snippets are enabled.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.snippetsEnabled)
                    .onChange(async (value) => {
                        this.plugin.settings.snippetsEnabled = value;
                        await this.plugin.saveSettings();
                    }),
            );

        const snippetsSetting = new Setting(containerEl)
            .setName("Snippets")
            .setDesc(
                'Enter snippets here.  Remember to add a comma after each snippet, and escape all backslashes with an extra \\. Lines starting with "//" will be treated as comments and ignored.',
            )
            .setClass("snippets-text-area");

        this.createSnippetsEditor(snippetsSetting, {
            type: "snippets",
            default: get_default_snippets,
            empty: () => "export default [\n\n]\n",
            transform: validateSnippets,
        });

        new Setting(containerEl)
            .setName("Key trigger for non-auto snippets")
            .setDesc("What key to press to expand non-auto snippets.")
            .addDropdown((dropdown) =>
                dropdown
                    .addOption("Tab", "Tab")
                    .addOption(" ", "Space")
                    .setValue(this.plugin.settings.snippetsTrigger)
                    .onChange(async (value: string) => {
                        this.plugin.settings.snippetsTrigger = value as
                            | "Tab"
                            | " ";
                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Default snippet version")
            .setDesc(
                "The default snippet version to use for the snippet syntax. Version 2 is recommended for most users.",
            )
            .addDropdown((dropdown) =>
                dropdown
                    .addOption("1", "Version 1")
                    .addOption("2", "Version 2")
                    .setValue(
                        String(this.plugin.settings.defaultSnippetVersion),
                    )
                    .onChange(async (value: string) => {
                        this.plugin.settings.defaultSnippetVersion = parseInt(
                            value,
                        ) as SnippetVersion;
                        await this.plugin.saveSettings();
                    }),
            );
    }

    displayConcealSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Conceal", "math-integral-x");

        const descFragment = document.createDocumentFragment();

        const line1 = document.createElement("div");
        line1.textContent =
            "Make equations more readable by hiding LaTeX syntax and instead displaying it in a pretty format.";
        descFragment.appendChild(line1);

        const line2 = document.createElement("div");
        line2.innerHTML = `
            e.g. <code>\\dot{x}^{2} + \\dot{y}^{2}</code> will display as ẋ² + ẏ², and <code>\\sqrt{ 1-\\beta^{2} }</code> will display as √{ 1-β² }.
        `;
        descFragment.appendChild(line2);

        const line3 = document.createElement("div");
        line3.textContent = "LaTeX beneath the cursor will be revealed.";
        descFragment.appendChild(line3);

        descFragment.appendChild(document.createElement("br"));

        const line4 = document.createElement("div");
        line4.textContent =
            "Disabled by default to not confuse new users. However, I recommend turning this on once you are comfortable with the plugin!";
        descFragment.appendChild(line4);

        new Setting(containerEl)
            .setName("Enabled")
            .setDesc(descFragment)
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.concealEnabled)
                    .onChange(async (value) => {
                        this.plugin.settings.concealEnabled = value;
                        await this.plugin.saveSettings();
                    }),
            );

        // Second description fragment for reveal delay
        const delayDescFragment = document.createDocumentFragment();

        const delayLine1 = document.createElement("div");
        delayLine1.textContent =
            "How long to delay the reveal of LaTeX for, in milliseconds, when the cursor moves over LaTeX. Defaults to 0 (LaTeX under the cursor is revealed immediately).";
        delayDescFragment.appendChild(delayLine1);

        delayDescFragment.appendChild(document.createElement("br"));

        const delayLine2 = document.createElement("div");
        delayLine2.textContent =
            "Can be set to a positive number, e.g. 300, to delay the reveal of LaTeX, making it much easier to navigate equations using arrow keys.";
        delayDescFragment.appendChild(delayLine2);

        delayDescFragment.appendChild(document.createElement("br"));

        const delayLine3 = document.createElement("div");
        delayLine3.textContent = "Must be an integer ≥ 0.";
        delayDescFragment.appendChild(delayLine3);

        new Setting(containerEl)
            .setName("Reveal delay (ms)")
            .setDesc(delayDescFragment)
            .addText((text) =>
                text
                    .setPlaceholder(
                        String(DEFAULT_SETTINGS_RAW.concealRevealTimeout),
                    )
                    .setValue(String(this.plugin.settings.concealRevealTimeout))
                    .onChange((value) => {
                        // Make sure the value is a non-negative integer
                        const ok = /^\d+$/.test(value);
                        if (ok) {
                            this.plugin.settings.concealRevealTimeout =
                                Number(value);
                            this.plugin.saveSettings();
                        }
                    }),
            );
        new Setting(containerEl)
            .setName("Reveal linewise")
            .setDesc(
                "Whether to reveal entire lines when the cursor is on that line.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.concealLinewise)
                    .onChange(async (value) => {
                        this.plugin.settings.concealLinewise = value;
                        await this.plugin.saveSettings();
                    }),
            );
        const concealMapsSetting = new Setting(containerEl)
            .setName("Conceal maps")
            .setDesc(
                this.renderHtml(
                    'Conceal maps to add or remove macro/symbol concealments<br>For example if you don\'t like that <code>\\quad</code> is concealed as a space, or have a custom macro like <code>\\euro</code> you can add <code>€</code> to the <code>cmd_symbols</code> conceal map.<br><br>\nEvery map except <code>operators</code> and <code>function_macros</code> follows a scheme like <code>"euro": "€"</code> to add a conceal map and <code>"quad": null</code> to remove a conceal map.<br><code>operators</code> follows <code>"sin": false</code> to either enable or disable the concealment of <code>\\sin</code> to <code>sin</code>.<br><br>See <a href=\'https://github.com/artisticat1/obsidian-latex-suite/blob/main/DOCS.md#conceal-maps\'>Conceal Maps</a> for more information.',
                ),
            );
        this.createSnippetsEditor(concealMapsSetting, {
            type: "concealMaps",
            transform: async (value) => {
                const parsed = v.safeParse(
                    v.pipe(
                        v.string(),
                        v.transform((obj): unknown => json5.parse(obj)),
                        MappingSchema,
                    ),
                    value,
                );
                if (parsed.success) {
                    return Ok(JSON.stringify(json5.parse(value), null, "\t"));
                }
                return Err(
                    parsed.issues.map((issue) => issue.message).join("\n"),
                );
            },
            default: () => DEFAULT_SETTINGS_RAW.concealMaps,
            empty: () => "{\n\n}",
        });
    }

    displayColorHighlightBracketsSettings() {
        const containerEl = this.containerEl;
        this.addHeading(
            containerEl,
            "Highlight and color brackets",
            "parentheses",
        );

        new Setting(containerEl)
            .setName("Color paired brackets")
            .setDesc("Whether to colorize matching brackets.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.colorPairedBracketsEnabled)
                    .onChange(async (value) => {
                        this.plugin.settings.colorPairedBracketsEnabled = value;
                        await this.plugin.saveSettings();
                    }),
            );
        new Setting(containerEl)
            .setName("Highlight matching bracket beneath cursor")
            .setDesc(
                "When the cursor is adjacent to a bracket, highlight the matching bracket.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(
                        this.plugin.settings.highlightCursorBracketsEnabled,
                    )
                    .onChange(async (value) => {
                        this.plugin.settings.highlightCursorBracketsEnabled =
                            value;
                        await this.plugin.saveSettings();
                    }),
            );
    }

    private displayPopupPreviewSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Math popup preview", "superscript");

        const popup_fragment = new DocumentFragment();
        const popup_line1 = document.createElement("div");
        popup_line1.textContent =
            "When inside an equation, show a popup preview window of the rendered math.";
        const popup_space = document.createElement("br");
        const popup_line2 = document.createElement("div");
        popup_line2.textContent =
            "The popup preview will be shown for all inline math equations, as well as for block math equations in Source mode.";
        popup_fragment.append(popup_line1, popup_space, popup_line2);

        const mathPreviewSetting = new Setting(containerEl)
            .setName("Enabled")
            .setDesc(popup_fragment);

        const positionSetting = new Setting(containerEl)
            .setName("Position")
            .setDesc(
                "Where to display the popup preview relative to the equation source.",
            )
            .addDropdown((dropdown) =>
                dropdown
                    .addOption("Above", "Above")
                    .addOption("Below", "Below")
                    .setValue(
                        this.plugin.settings.mathPreviewPositionIsAbove
                            ? "Above"
                            : "Below",
                    )
                    .onChange(async (value) => {
                        this.plugin.settings.mathPreviewPositionIsAbove =
                            value === "Above";
                        await this.plugin.saveSettings();
                    }),
            );
        const cursorSetting = new Setting(containerEl)
            .setName("Cursor symbol")
            .setDesc(
                `The symbol to use as the cursor in the popup preview such as ${DEFAULT_SETTINGS_RAW.mathPreviewCursor}. Leave it blank to turn it off.`,
            )
            .addText((text) => {
                text.setPlaceholder(DEFAULT_SETTINGS_RAW.mathPreviewCursor)
                    .setValue(this.plugin.settings.mathPreviewCursor)
                    .onChange(async (value) => {
                        this.plugin.settings.mathPreviewCursor = value;
                        await this.plugin.saveSettings();
                    });

                const datalist = document.createElement("datalist");
                datalist.setAttribute("id", "math-preview-cursor-list");

                ["▶", "┃", "|", "\\_", "{\\mid}", "{\\triangle}"].forEach(
                    (s) => {
                        const option = document.createElement("option");
                        option.value = s;
                    },
                );
                text.inputEl.setAttribute("list", "math-preview-cursor-list");
                return text;
            });

        const highlightSetting = new Setting(containerEl)
            .setName("Highlight brackets in preview")
            .setDesc(
                "Whether to highlight the area within the nearest pair of brackets around the cursor in the popup preview.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(
                        this.plugin.settings.mathPreviewBracketHighlighting,
                    )
                    .onChange(async (value) => {
                        this.plugin.settings.mathPreviewBracketHighlighting =
                            value;
                        await this.plugin.saveSettings();
                    }),
            );

        const livePreviewDisplay = new Setting(containerEl)
            .setName("Display live preview")
            .setDesc(
                "Whether to display the tooltip in live preview mode. " +
                    "The cursor and bracket highlighting will only be shown in this preview and not in obsidian's preview. ",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(
                        this.plugin.settings.mathPreviewLivePreviewDisplay,
                    )
                    .onChange(async (value) => {
                        this.plugin.settings.mathPreviewLivePreviewDisplay =
                            value;
                        await this.plugin.saveSettings();
                    }),
            );

        const mathPreviewDependentSettings: Setting[] = [
            positionSetting,
            cursorSetting,
            highlightSetting,
            livePreviewDisplay,
        ];
        mathPreviewDependentSettings.forEach((setting) =>
            setting.container_element.toggleClass(
                "hidden",
                !this.plugin.settings.mathPreviewEnabled,
            ),
        );

        mathPreviewSetting.addToggle((toggle) =>
            toggle
                .setValue(this.plugin.settings.mathPreviewEnabled)
                .onChange(async (value) => {
                    this.plugin.settings.mathPreviewEnabled = value;
                    mathPreviewDependentSettings.forEach((setting) =>
                        setting.container_element.toggleClass("hidden", !value),
                    );
                    await this.plugin.saveSettings();
                }),
        );
    }

    displayAutofractionSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Auto-fraction", "math-x-divide-y-2");

        new Setting(containerEl)
            .setName("Enabled")
            .setDesc("Whether auto-fraction is enabled.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.autofractionEnabled)
                    .onChange(async (value) => {
                        this.plugin.settings.autofractionEnabled = value;
                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Fraction symbol")
            .setDesc(
                "The fraction symbol to use in the replacement. e.g. \\frac, \\dfrac, \\tfrac",
            )
            .addText((text) =>
                text
                    .setPlaceholder(DEFAULT_SETTINGS_RAW.autofractionSymbol)
                    .setValue(this.plugin.settings.autofractionSymbol)
                    .onChange(async (value) => {
                        this.plugin.settings.autofractionSymbol = value;

                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Excluded environments")
            .setDesc(
                'A list of environments to exclude auto-fraction from running in. For example, to exclude auto-fraction from running while inside an exponent, such as e^{...}, use  ["^{", "}"]',
            )
            .addTextArea((text) =>
                text
                    .setPlaceholder(
                        DEFAULT_SETTINGS_RAW.autofractionExcludedEnvs,
                    )
                    .setValue(this.plugin.settings.autofractionExcludedEnvs)
                    .onChange(async (value) => {
                        try {
                            JSON.parse(value);
                            this.plugin.settings.autofractionExcludedEnvs =
                                value;
                            await this.plugin.saveSettings();
                        } catch (e) {
                            console.error(
                                "Failed to parse excluded environments:",
                                e,
                            );
                        }
                    }),
            );

        new Setting(containerEl)
            .setName("Breaking characters")
            .setDesc(
                'A list of characters that denote the start/end of a fraction. e.g. if + is included in the list, "a+b/c" will expand to "a+\\frac{b}{c}". If + is not in the list, it will expand to "\\frac{a+b}{c}".',
            )
            .addText((text) =>
                text
                    .setPlaceholder(
                        DEFAULT_SETTINGS_RAW.autofractionBreakingChars,
                    )
                    .setValue(this.plugin.settings.autofractionBreakingChars)
                    .onChange(async (value) => {
                        this.plugin.settings.autofractionBreakingChars = value;

                        await this.plugin.saveSettings();
                    }),
            );
        new Setting(containerEl)
            .setName("Space symbols")
            .setDesc(
                this.renderHtml(
                    "A list of macros delimited by , that denote a space can exist after the macro, e.g. if <code>cdot</code> is included, then <code>a\\cdot b/</code> expands to <code>\\frac{a \\cdot b}{}</code>",
                ),
            )
            .addText((text) =>
                text
                    .setPlaceholder(
                        DEFAULT_SETTINGS_RAW.autofractionSpaceSymbols,
                    )
                    .setValue(this.plugin.settings.autofractionSpaceSymbols)
                    .onChange(async (value) => {
                        this.plugin.settings.autofractionSpaceSymbols = value;

                        await this.plugin.saveSettings();
                    }),
            );
    }

    displayMatrixShortcutsSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Matrix shortcuts", "brackets-contain");

        new Setting(containerEl)
            .setName("Enabled")
            .setDesc("Whether matrix shortcuts are enabled.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.matrixShortcutsEnabled)
                    .onChange(async (value) => {
                        this.plugin.settings.matrixShortcutsEnabled = value;
                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Environments")
            .setDesc(
                "A list of environment names to run the matrix shortcuts in, separated by commas.",
            )
            .addText((text) =>
                text
                    .setPlaceholder(
                        DEFAULT_SETTINGS_RAW.matrixShortcutsEnvNames,
                    )
                    .setValue(this.plugin.settings.matrixShortcutsEnvNames)
                    .onChange(async (value) => {
                        this.plugin.settings.matrixShortcutsEnvNames = value;

                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Macros")
            .setDesc(
                "A list of macro names to run the matrix shortcuts in, separated by commas.",
            )
            .addText((text) =>
                text
                    .setPlaceholder(
                        DEFAULT_SETTINGS_RAW.matrixShortcutsMacroNames,
                    )
                    .setValue(this.plugin.settings.matrixShortcutsMacroNames)
                    .onChange(async (value) => {
                        this.plugin.settings.matrixShortcutsMacroNames = value;

                        await this.plugin.saveSettings();
                    }),
            );
    }

    displayTaboutSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Tabout", "tabout");

        new Setting(containerEl)
            .setName("Enabled")
            .setDesc("Whether tabout is enabled.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.taboutEnabled)
                    .onChange(async (value) => {
                        this.plugin.settings.taboutEnabled = value;
                        await this.plugin.saveSettings();
                    }),
            );
        new Setting(containerEl)
            .setName("Closing brackets")
            .setDesc(
                "A list of closing brackets for tabout, separated by commas.",
            )
            .addText((text) =>
                text
                    .setPlaceholder(DEFAULT_SETTINGS_RAW.taboutClosingSymbols)
                    .setValue(this.plugin.settings.taboutClosingSymbols)
                    .onChange(async (value) => {
                        this.plugin.settings.taboutClosingSymbols = value;

                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Exit equation only on EOL")
            .setDesc(
                "Whether to exit the equation only when the cursor is at the end of the line.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.taboutExitEquationOnlyOnEOL)
                    .onChange(async (value) => {
                        this.plugin.settings.taboutExitEquationOnlyOnEOL =
                            value;
                        await this.plugin.saveSettings();
                    }),
            );
    }

    displayAutoEnlargeBracketsSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Auto-enlarge brackets", "parentheses");

        new Setting(containerEl)
            .setName("Enabled")
            .setDesc(
                "Whether to automatically enlarge brackets containing e.g. sum, int, frac.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.autoEnlargeBrackets)
                    .onChange(async (value) => {
                        this.plugin.settings.autoEnlargeBrackets = value;
                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Triggers")
            .setDesc(
                "A list of symbols that should trigger auto-enlarge brackets, separated by commas.",
            )
            .addText((text) =>
                text
                    .setPlaceholder(
                        DEFAULT_SETTINGS_RAW.autoEnlargeBracketsTriggers,
                    )
                    .setValue(this.plugin.settings.autoEnlargeBracketsTriggers)
                    .onChange(async (value) => {
                        this.plugin.settings.autoEnlargeBracketsTriggers =
                            value;

                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Space")
            .setDesc(
                "Whether to add a space after \\left( and before \\right) or not",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.autoEnlargeBracketsSpace)
                    .onChange(async (value) => {
                        this.plugin.settings.autoEnlargeBracketsSpace = value;
                        await this.plugin.saveSettings();
                    }),
            );
    }

    displayKeymapSettings() {
        const containerEl = this.containerEl;
        this.addHeading(
            containerEl,
            "Keymap settings. Use codemirror keymap syntax, e.g. Mod-shift-c for Ctrl/Cmd + Shift + C.",
            "keyboard",
        );

        new Setting(containerEl)
            .setName("Toggle conceal")
            .setDesc("The keybinding to toggle conceal on and off.")
            .addText((text) =>
                text
                    .setValue(this.plugin.settings.concealToggleKey)
                    .onChange(async (value) => {
                        this.plugin.settings.concealToggleKey = value;
                        await this.plugin.saveSettings();
                    }),
            );
        new Setting(containerEl)
            .setName("Toggle all features")
            .setDesc(
                "The keybinding to toggle all features of the plugin on and off.",
            )
            .addText((text) =>
                text
                    .setValue(this.plugin.settings.toggleAllFeaturesKey)
                    .onChange(async (value) => {
                        this.plugin.settings.toggleAllFeaturesKey = value;
                        await this.plugin.saveSettings();
                    }),
            );
        const name_map = {
            snippet: "Expand manual snippets",
            "next-tabstop": "Next tabstop",
            "prev-tabstop": "Previous tabstop",
            tabout: "Tabout",
            "reverse-tabout": "Reverse tabout",
            "matrix-newline": 'Matrix: insert newline and "\\\\"',
            "matrix-cell": 'Matrix: insert " & "',
            "matrix-exit": "Matrix: move to the next line",
            "auto-fraction": "Expand fraction",
        };
        const settings = [
            ["snippet", "snippetsTrigger"],
            ["next-tabstop", "snippetNextTabstopTrigger"],
            ["prev-tabstop", "snippetPreviousTabstopTrigger"],
            ["auto-fraction", "autofractionTrigger"],
            ["matrix-newline", "matrixShortcutsNewlineTrigger"],
            ["matrix-cell", "matrixShortcutsCellTrigger"],
            ["matrix-exit", "matrixShortcutsExitTrigger"],
            ["tabout", "taboutTrigger"],
            ["reverse-tabout", "reverseTaboutTrigger"],
        ] as const;
        for (const [name, key] of settings) {
            new Setting(containerEl).setName(name_map[name]).addText((text) =>
                text
                    .setPlaceholder(DEFAULT_SETTINGS_RAW[key])
                    .setValue(this.plugin.settings[key])
                    .onChange(async (value) => {
                        this.plugin.settings[key] = value;
                        await this.plugin.saveSettings();
                    }),
            );
        }
    }

    displayAdvancedSnippetSettings() {
        const containerEl = this.containerEl;
        this.addHeading(containerEl, "Advanced snippet settings");

        const snippetVariablesSetting = new Setting(containerEl)
            .setName("Snippet variables")
            .setDesc(
                "Assign snippet variables that can be used as shortcuts when writing snippets.",
            );

        this.createSnippetsEditor(snippetVariablesSetting, {
            type: "snippetVariables",
            default: () => DEFAULT_SETTINGS_RAW.snippetVariables,
            empty: () => "{\n\n}",
            transform: async (value) => {
                try {
                    parseSnippetVariables(value);
                    return Ok(value);
                } catch (e) {
                    console.error("Snippet variable validation failed:", e);
                    return Err(String(e));
                }
            },
        });

        new Setting(containerEl)
            .setName("Word delimiters")
            .setDesc(
                'Symbols that will be treated as word delimiters, for use with the "w" snippet option.',
            )
            .addText((text) =>
                text
                    .setPlaceholder(DEFAULT_SETTINGS_RAW.wordDelimiters)
                    .setValue(this.plugin.settings.wordDelimiters)
                    .onChange(async (value) => {
                        this.plugin.settings.wordDelimiters = value;

                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Remove trailing whitespaces in snippets in inline math")
            .setDesc(
                "Whether to remove trailing whitespaces when expanding snippets at the end of inline math blocks.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.removeSnippetWhitespace)
                    .onChange(async (value) => {
                        this.plugin.settings.removeSnippetWhitespace = value;
                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName(
                "Remove closing $,\\),\\] when backspacing inside blank math",
            )
            .setDesc(
                "Whether to also remove the closing $,\\),\\] when you delete the opening $,\\(,\\[ symbol inside blank math.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.autoDelete$)
                    .onChange(async (value) => {
                        this.plugin.settings.autoDelete$ = value;
                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Don't trigger snippets when IME is active")
            .setDesc(
                "Whether to suppress snippets triggering when an IME is active.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.suppressSnippetTriggerOnIME)
                    .onChange(async (value) => {
                        this.plugin.settings.suppressSnippetTriggerOnIME =
                            value;
                        await this.plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("Snippet debug mode")
            .setDesc(
                'Set the level of debug information to log about snippet expansion. Set to "info" or "verbose" to help identify issues with snippet syntax or why a snippet is not expanding. Verbose mode will log most information to the developer console on debug level.',
            )
            .addDropdown((dropdown) =>
                dropdown
                    .addOption("off", "Off")
                    .addOption("info", "Info")
                    .addOption("verbose", "Verbose")
                    .setValue(this.plugin.settings.snippetDebug)
                    .onChange(async (value) => {
                        this.plugin.settings.snippetDebug = value as
                            | "off"
                            | "info"
                            | "verbose";
                        await this.plugin.saveSettings();
                    }),
            );

        const textMacrosSetting = new Setting(containerEl)
            .setName("Text macros")
            .setDesc(
                this.renderHtml(
                    'A list of macros that should be treated as text. <ul><li>"text" macros will be treated as latex text mode, and thus snippets with option <code>T</code> will be expanded.</li><li> "restricted" macros will be treated like <code>\\begin</code> and <code>\\end</code> macros. Thus snippets will only expand in these if they have the <code>includedMacros</code> option set to include these macros.</li></ul><br>They follow the same format as <code>includedMacros</code> in snippets, see <a href="https://github.com/artisticat1/obsidian-latex-suite/blob/main/DOCS.md#macro-scopes">here</a> for more info.',
                ),
            );
        this.createSnippetsEditor(textMacrosSetting, {
            type: "textMacros",
            default: () => DEFAULT_SETTINGS_RAW.textMacros,
            empty: () => "{\n\n}",
            transform: async (value) => {
                const result = validateTextMacros(value);
                if (!result.success) {
                    const message = result.issues.map((issue) => issue.message);
                    console.error(
                        "Text macro validation failed:",
                        message.join("\n"),
                    );
                    return Err(message.join("\n"));
                }
                return Ok(value);
            },
        });
        //The toggle both hides the settings and makes the plugin not load the vim commands on startup.
        // the vim toggle is loaded before the rest since expanding down looks better.
    }

    private displayExperimentalSettings() {
        const containerEl = this.containerEl;
        this.addHeading(
            containerEl,
            "Experimental features",
            "experiment",
        ).setDesc(
            "Features that are still in testing and may need user feedback. Backwards compatibility may break for these features/ these settings can be overriden.",
        );
        const fragment = new DocumentFragment();
        const span = document.createElement("span");
        span.textContent =
            "How many times to run snippets in a row. Set to 0 disable recursion. ";
        fragment.appendChild(span);
        const link = document.createElement("a");
        link.href =
            "https://github.com/artisticat1/obsidian-latex-suite/pull/536";
        link.textContent = "Related pr/feedback.";
        link.target = "_blank";
        fragment.appendChild(link);
        new Setting(containerEl)
            .setName("Snippet recursion")
            .setDesc(fragment)
            .addText((text) =>
                text
                    .setPlaceholder(
                        String(DEFAULT_SETTINGS_RAW.snippetRecursion),
                    )
                    .setValue(String(this.plugin.settings.snippetRecursion))
                    .onChange(async (value) => {
                        try {
                            const snippetRecursion = parseInt(value, 10);
                            if (snippetRecursion < 0) {
                                console.error(
                                    "Snippet recursion must be a non-negative integer.",
                                );
                                return;
                            }
                            this.plugin.settings.snippetRecursion =
                                snippetRecursion;
                        } catch {
                            return;
                        }
                        await this.plugin.saveSettings();
                    }),
            );
        new Setting(containerEl)
            .setName("IME support for automatic snippets")
            .setDesc(
                "Whether to expand automatic snippets when a key is pressed after IME composition is completed. This may solve some issues with IME/Chinese keyboards.",
            )
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.snippetIMEVersion)
                    .onChange(async (value) => {
                        this.plugin.settings.snippetIMEVersion = value;
                        await this.plugin.saveSettings();
                    }),
            );
        new Setting(containerEl)
            .setName("Conceal log level")
            .setDesc(
                this.renderHtml(
                    'Temporary setting for issue <a href="https://github.com/artisticat1/obsidian-latex-suite/issues/549">#549</a>.',
                ),
            )
            .addDropdown((dropdown) =>
                dropdown
                    .addOption("off", "Off")
                    .addOption("verbose", "Verbose")
                    .setValue(this.plugin.settings.concealLogLevel)
                    .onChange(async (value) => {
                        this.plugin.settings.concealLogLevel = value as
                            | "off"
                            | "verbose";
                        await this.plugin.saveSettings();
                    }),
            );
    }

    createSnippetsEditor(
        snippetsSetting: Setting,
        config: {
            type:
                | "snippets"
                | "snippetVariables"
                | "concealMaps"
                | "textMacros";
            transform: (
                content: string,
                view: EditorView,
            ) => Promise<Result<string, string>>;
            default: () => string;
            empty: () => string;
        },
    ) {
        const customCSSWrapper = document.createElement("div");
        customCSSWrapper.classList.add("snippets-editor-wrapper");
        const snippets_footer = document.createElement("div");
        snippets_footer.classList.add("snippets-editor-footer");
        const validity = document.createElement("div");
        validity.classList.add("snippets-editor-validity-wrapper");
        snippets_footer.appendChild(validity);

        const validityIndicator = new ExtraButtonComponent(validity);
        validityIndicator.container_element.classList.add(
            "snippets-editor-validity-indicator",
        );

        const validityText = document.createElement("div");
        validityText.classList.add("snippets-editor-validity-text");
        validityText.classList.add("setting-item-description");
        validityText.style.padding = "0";
        validity.appendChild(validityIndicator.container_element);
        validity.appendChild(validityText);
        validityText.textContent = "Saved";
        function updateValidityIndicator(
            success: ValidityIndicator,
            error: string,
        ) {
            if (success === ValidityIndicator.INVALID) {
                validityIndicator.setIcon("cross");
                const errors = error.split("\n");
                errors.unshift("Invalid Syntax. Changes not saved");
                const children = errors.map((err) => {
                    const div = document.createElement("div");
                    div.textContent = err;
                    return div;
                });
                validityText.replaceChildren(...children);
            } else if (success === ValidityIndicator.VALID) {
                validityIndicator.setIcon("checkmark");
                validityText.textContent = "Saved";
            } else if (success === ValidityIndicator.PENDING) {
                validityIndicator.setIcon("repeat");
                validityText.textContent = "Save pending...";
            }
        }

        snippetsSetting.setting_control.appendChild(customCSSWrapper);
        snippetsSetting.setting_control.appendChild(snippets_footer);

        const extensions = basicSetup(
            this.plugin.settings[config.type],
            config.type === "snippets",
        );
        updateValidityIndicator(ValidityIndicator.VALID, "");

        const delayedSave = debounce(async (view: ViewUpdate) => {
            const value = view.state.doc.toString();
            const result = await config.transform(value, view.view);

            const success = result.ok
                ? ValidityIndicator.VALID
                : ValidityIndicator.INVALID;
            const error = result.ok ? "" : result.error;
            updateValidityIndicator(success, error);
            if (success !== ValidityIndicator.VALID || !result.ok) return;
            this.plugin.settings[config.type] = result.value;
            await this.plugin.saveSettings();
        }, 1000);
        validityIndicator.onClick(() => {
            delayedSave.now();
        });
        const change = EditorView.updateListener.of(async (v) => {
            if (v.docChanged) {
                delayedSave.cancel();
                updateValidityIndicator(ValidityIndicator.PENDING, "");
                delayedSave(v);
            }
        });

        extensions.push(change);

        const view = createCMEditor(
            this.plugin.settings[config.type],
            extensions,
        );
        if (config.type === "snippets") {
            compiler(this.plugin.settings.snippets);
        }
        customCSSWrapper.appendChild(view.dom);
        snippetsSetting.setting_info.style.marginBottom = "20px";
        snippetsSetting.container_element.style.flexDirection = "column";
        snippetsSetting.container_element.style.justifyContent = "flex-start";
        snippetsSetting.setting_info.style.width = "100%";
        snippetsSetting.setting_control.style.width = "100%";
        snippetsSetting.setting_control.style.display = "flex";
        snippetsSetting.setting_control.style.flexDirection = "column";
        snippetsSetting.setting_control.style.gap = "10px";

        const buttonsDiv = document.createElement("div");
        snippets_footer.appendChild(buttonsDiv);
        const reset = new ExtraButtonComponent(buttonsDiv);
        reset.setIcon("repeat").onClick(async () => {
            const default_value = config.default();
            view.setState(
                EditorState.create({
                    doc: default_value,
                    extensions: extensions,
                }),
            );
            updateValidityIndicator(ValidityIndicator.VALID, "");
            this.plugin.settings[config.type] = default_value;
            await this.plugin.saveSettings();
        });

        const trash = new ExtraButtonComponent(buttonsDiv);
        trash.setIcon("trash").onClick(async () => {
            const doc = config.empty();
            view.setState(EditorState.create({ doc, extensions }));
            updateValidityIndicator(ValidityIndicator.VALID, "");
            this.plugin.settings[config.type] = doc;
            await this.plugin.saveSettings();
        });
    }

    renderHtml(html: string): DocumentFragment | string {
        if (!html.includes("</")) {
            return html;
        }
        const fragment = document.createDocumentFragment();
        fragment.appendChild(
            document.createRange().createContextualFragment(html),
        );
        return fragment;
    }
}

enum ValidityIndicator {
    VALID,
    PENDING,
    INVALID,
}

function createCMEditor(content: string, extensions: Extension[]) {
    const view = new EditorView({
        state: EditorState.create({ doc: content, extensions }),
    });

    return view;
}

async function main() {
    // await browser.storage.sync.clear();
    const settings = await get_settings();
    new LatexSuiteSettingTab(settings_div, {
        settings,
        saveSettings: async function () {
            await store_settings(this.settings);
        },
    }).display();
}

main();

async function validateSnippets(
    snippets: string,
    view: EditorView,
): Promise<Result<string, string>> {
    let success = ValidityIndicator.VALID;
    let error = "";
    const diagnostics = compiler(snippets);
    const parsedDiagnostics = diagnostics.flatMap((d) => {
        function getDiagnosticMessageText(d: Diagnostic): string {
            let result: string;
            if (typeof d.messageText !== "string") {
                result = d.messageText.messageText;
            } else {
                result = d.messageText;
            }
            if (typeof d.start === "number") {
                const start_line = view.state.doc.lineAt(d.start);
                const start_line_number = start_line.number;
                const start_char = start_line.from - d.start;
                result += ` at Ln ${start_line_number}, Col ${start_char}`;
            }
            return result;
        }
        if (Array.isArray(d)) {
            return d.map(getDiagnosticMessageText);
        }
        return [getDiagnosticMessageText(d)];
    });
    if (parsedDiagnostics.length > 0) {
        console.error("Snippet syntax error:", diagnostics);
        success = ValidityIndicator.INVALID;
        error = "\n" + parsedDiagnostics.join("\n\n");
    }
    if (success === ValidityIndicator.VALID) {
        return Ok(snippets);
    } else {
        return Err(error);
    }
}

function validateTextMacros(textMacros: string) {
    return v.safeParse(
        v.pipe(
            v.string(),
            v.transform((str): unknown => json5.parse(str)),
            v.check(
                (obj) => !Array.isArray(obj),
                "Expected an object with 'text' and 'restricted' properties, but got an array.",
            ),
            mathlessArgsSchema,
        ),
        textMacros,
    );
}

import type { EditorState, Text } from "@codemirror/state";
import { Compartment, StateField, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { latex } from "codemirror-lang-latex";
import { basicSetup } from "codemirror";
import {
    DEFAULT_SETTINGS,
    type LatexSuitePluginSettings,
} from "codemirror_extension/codemirror_extensions";
import { conceal } from "src/editor_extensions/conceal_fns";
import { contextPlugin } from "src/editor_context/context";
import { debounce } from "src/editor_extensions/obsidian_utils";
import { getLatexSuiteConfig } from "src/snippets/codemirror/config";
import { main, type LatexSuiteCMSettings } from "src/extension";

declare global {
    interface Uint8Array {
        toBase64(options: { alphabet: "base64" | "base64url" }): string;
    }
    interface Uint8ArrayConstructor {
        fromBase64: (
            source: string,
            options: {
                alphabet: "base64" | "base64url";
            },
        ) => Uint8Array;
    }
}

const setUrl = debounce(
    (text: Text) => {
        const compression = new CompressionStream("gzip");
        const doc = text.toString();
        new Response(new Blob([doc]).stream().pipeThrough(compression))
            .bytes()
            .then((blob) => {
                const hash = blob.toBase64({ alphabet: "base64url" });
                history.replaceState(null, "", `#${hash}`);
            });
    },
    1000,
    true,
);
const latex_suite_compartment = new Compartment();
const extensions: Extension[] = [
    latex(),
    basicSetup,
    latex_suite_compartment.of([]),
    StateField.define({
        create(state) {
            setUrl(state.doc);
        },
        update(_, tr) {
            setUrl(tr.state.doc);
        },
    }),
];
let doc = `
\\begin{align}

\\end{align}
`;

if (window.location.hash.length > 1) {
    try {
        const rawHash = window.location.hash.slice(1);

        // Convert base64url string back to Uint8Array
        const compressedBytes = Uint8Array.fromBase64(rawHash, {
            alphabet: "base64url",
        }) as unknown as number[];

        // Decompress the stream directly into text
        doc = await new Response(
            // @ts-ignore
            new Blob([compressedBytes])
                .stream()
                .pipeThrough(new DecompressionStream("gzip")),
        ).text();
    } catch (err) {
        console.error("Failed to decode document from URL hash:", err);
    }
}

const parent = document.getElementById("editor")!;
const view = new EditorView({
    parent,
    extensions,
    doc,
});

const latex_suite_settings = DEFAULT_SETTINGS;
function createLatexSuiteExtension(view: EditorView) {
    let latex_suite_extension: Extension = [];
    const updateOptions = () => {
        view.dispatch({
            effects: latex_suite_compartment.reconfigure(latex_suite_extension),
        });
    };

    latex_suite_extension = main(latex_suite_settings, updateOptions);
    updateOptions();
}
createLatexSuiteExtension(view);

function setSettings(settings: Partial<LatexSuitePluginSettings>) {
    for (const [key, value] of Object.entries(settings)) {
        const rec = latex_suite_settings as Record<string, unknown>;
        rec[key] = value;
    }
    createLatexSuiteExtension(view);
}

function createNormalView(doc: string) {
    const view = new EditorView({
        extensions,
        doc,
    });
    createLatexSuiteExtension(view);
    return view;
}

declare module "@codemirror/view" {
    interface EditorView {
        setDoc(doc: string, pos?: number): void;
    }
}
view.setDoc = function (doc: string, pos?: number) {
    this.dispatch({
        changes: { from: 0, to: this.state.doc.length, insert: doc },
        selection: pos !== undefined ? { anchor: pos } : undefined,
    });
};

view.focus();
window.view = view;
window.test = {
    conceal: (view) =>
        conceal(view, {}, getLatexSuiteConfig(view.state).concealMaps),
    createNormalView: createNormalView,
};

window.setSettings = setSettings;
window.getLatexSuiteSettings = (state: EditorState) =>
    getLatexSuiteConfig(state);
window.contextPlugin = contextPlugin;
const ctx = view.plugin(contextPlugin)!;
window.ctx = ctx;

window.dispatchEvent(
    new CustomEvent("latex-suite-ready", { detail: { view } }),
);

declare global {
    interface Window {
        view: EditorView;
        test: {
            conceal: (view: EditorView) => ReturnType<typeof conceal>;
            createNormalView: (doc: string) => EditorView;
        };
        setSettings: typeof setSettings;
        getLatexSuiteSettings: (state: EditorState) => LatexSuiteCMSettings;
        contextPlugin: typeof contextPlugin;
        ctx: typeof ctx;
    }
}

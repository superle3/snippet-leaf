import type { EditorView, ViewUpdate } from "@codemirror/view";
import { ViewPlugin, type KeyBinding, keymap } from "@codemirror/view";
import { runSnippets } from "./features/run_snippets";
import { runAutoFraction } from "./features/autofraction";
import {
    tabout,
    shouldTaboutByCloseBracket,
    reversetabout,
} from "./features/tabout";
import {
    addCellMatrixShortcut,
    exitMatrixShortCut,
    newlineMatrixShortcut,
    priorityTaboutMatrixShortcut,
} from "./features/matrix_shortcuts";

import { getContextPlugin } from "./editor_context/context";
import { setSelectionToNextTabstop } from "./snippets/snippet_management";
import { getLatexSuiteConfig } from "./snippets/codemirror/config";
import { clearSnippetQueue } from "./snippets/codemirror/snippet_queue_state_field";
import { handleUndoRedo } from "./snippets/codemirror/history";

import { isComposing, forceEndComposition } from "./utils/editor_utils";
import { autoDelete$ } from "./editor_extensions/autoDelete$";
import {
    getFilePathFromState,
    notice,
} from "./editor_extensions/obsidian_utils";
import { serializeSnippetLike, type Snippet } from "./snippets/snippets";
import type {
    GroupedSnippets,
    LatexSuiteCMSettings,
} from "./settings/raw_settings";
import { StateField, type EditorState } from "@codemirror/state";
import Fuse from "fuse.js";

export const handleUpdate = (update: ViewUpdate) => {
    if (handleUndoRedo(update)) {
        return;
    }
};

export const keyboardEventPlugin = ViewPlugin.fromClass(
    class {
        lastKeyboardEvent: KeyboardEvent | null = null;

        onKeydown(event: KeyboardEvent, view: EditorView) {
            if (
                event.key == "Unidentified" ||
                event.key == "Process" ||
                event.key == "Dead"
            ) {
                this.lastKeyboardEvent = event;
                return;
            }
            // don't process dead keys as they are composing but they don't act like it.
            if (this.lastKeyboardEvent?.key === "Dead") {
                this.lastKeyboardEvent = new KeyboardEvent("keydown", {
                    ...this.lastKeyboardEvent,
                    key: "Process",
                });
                return;
            } else if (
                !["Shift", "Control", "Alt", "Meta"].includes(event.key)
            ) {
                this.lastKeyboardEvent = null;
            }

            const success = handleKeydown(
                event.key,
                event.ctrlKey || event.metaKey,
                isComposing(view, event),
                view,
            );

            if (success) event.preventDefault();
        }
    },
    {
        eventHandlers: {
            keydown(event, view) {
                view.plugin(keyboardEventPlugin)!.onKeydown(event, view);
            },
            compositionend(event, view) {
                const settings = getLatexSuiteConfig(view);
                if (!settings.snippetIMEVersion) return;
                if (handleKeydown("", false, false, view)) {
                    event.preventDefault();
                    return true;
                }
            },
        },
    },
);

export const onInput = (
    view: EditorView,
    _from: number,
    _to: number,
    text: string,
): boolean => {
    const lastKeyboardEvent =
        view.plugin(keyboardEventPlugin)?.lastKeyboardEvent;
    if (text === "\0\0") return true;
    if (text.length == 1 && lastKeyboardEvent) {
        if (text === "\t") text = "Tab";
        const success = handleKeydown(
            text,
            lastKeyboardEvent.ctrlKey || lastKeyboardEvent.metaKey,
            isComposing(view, lastKeyboardEvent),
            view,
        );
        if (success) {
            forceEndComposition(view);
            return true;
        }
    }
    return false;
};

export const handleKeydown = (
    key: string,
    ctrlKey: boolean,
    isIME: boolean,
    view: EditorView,
) => {
    if (key.length > 1) {
        return false;
    }

    const settings = getLatexSuiteConfig(view);

    if (
        !settings.snippetsEnabled ||
        // Prevent IME from triggering keydown events.
        (settings.suppressSnippetTriggerOnIME && isIME) ||
        // Allows Ctrl + z for undo, instead of triggering a snippet ending with z
        ctrlKey
    ) {
        return false;
    }
    const snippets = view.state.field(snippetStateField).snippets.automatic;
    try {
        const options = {
            recursive: settings.snippetRecursion,
            debug: settings.snippetDebug,
        };
        if (runSnippets(view, { snippets, key }, options)) return true;
    } catch (e) {
        clearSnippetQueue(view);
        console.error(e);
    }
    return false;
};

/**
 * Get the keymaps specific for Latex Suite. These keymaps only run in scope `latex-suite`.
 * @param settings The settings with the keybindings to use
 * @param snippets The snippets to use for generating keymaps
 * @returns The keymaps for the LaTeX suite based on the provided settings
 */
export function getKeymaps(
    settings: LatexSuiteCMSettings,
    snippets: Snippet[] = settings.snippets.all,
): KeyBinding[] {
    // Order matters for keybindings,
    // as they are checked in order from the beginning of the array to the end
    const keybindings: KeyBinding[] = [];

    /*
     * When backspace is pressed, if the cursor is inside an empty inline math,
     * delete both $ symbols, not just the first one.
     */
    if (settings.autoDelete$) {
        keybindings.push({
            key: "Backspace",
            run: autoDelete$,
        });
    }

    const snippet_triggers = new Set(
        snippets.map((s) => s.triggerKey).filter((s) => s !== ""),
    );
    snippet_triggers.add(settings.snippetsTrigger);
    const runMaker = (key: string) => {
        const filtered_snippets = snippets.filter(
            (s) =>
                s.triggerKey === key ||
                (!s.triggerKey &&
                    !s.options.automatic &&
                    key === settings.snippetsTrigger),
        );
        return (view: EditorView) => {
            const settings = getLatexSuiteConfig(view);
            // Prevent IME from triggering keydown events.
            if (settings.suppressSnippetTriggerOnIME && view.composing)
                return false;
            try {
                const options = {
                    recursive: settings.snippetRecursion,
                    debug: settings.snippetDebug,
                };
                return runSnippets(
                    view,
                    { snippets: filtered_snippets },
                    options,
                );
            } catch (e) {
                clearSnippetQueue(view);
                console.error(e);
                return false;
            }
        };
    };

    if (settings.snippetsEnabled) {
        keybindings.push(
            ...Array.from(snippet_triggers, (key) => {
                return {
                    key,
                    run: runMaker(key),
                };
            }),
        );
    }

    keybindings.push({
        key: settings.snippetNextTabstopTrigger,
        run: function nextTabstop(view: EditorView) {
            return setSelectionToNextTabstop(view, false);
        },
    });

    keybindings.push({
        key: settings.snippetPreviousTabstopTrigger,
        run: function previousTabstop(view: EditorView) {
            return setSelectionToNextTabstop(view, true);
        },
    });
    if (settings.autofractionEnabled) {
        keybindings.push({
            key: settings.autofractionTrigger,
            run: function autofraction(view: EditorView) {
                if (!getLatexSuiteConfig(view).autofractionEnabled)
                    return false;
                const ctx = getContextPlugin(view);
                if (!ctx.mode.strictlyInMath()) return false;
                return runAutoFraction(view);
            },
        });
    }

    // Matrix shortcuts are intentionally put before tabout shortcuts,
    const matrixShortcuts = [
        {
            key: settings.matrixShortcutsNewlineTrigger,
            run: newlineMatrixShortcut,
        },
        {
            key: settings.matrixShortcutsCellTrigger,
            run: addCellMatrixShortcut,
        },
        {
            key: settings.matrixShortcutsExitTrigger,
            run: exitMatrixShortCut,
        },
    ];
    if (
        settings.taboutEnabled &&
        settings.taboutTrigger === settings.matrixShortcutsCellTrigger
    ) {
        matrixShortcuts.unshift({
            key: settings.taboutTrigger,
            run: priorityTaboutMatrixShortcut,
        });
    }
    if (settings.matrixShortcutsEnabled) {
        keybindings.push(...matrixShortcuts);
    }

    const taboutShortcuts = [
        {
            key: settings.taboutTrigger,
            run: tabout,
        },
        ...[")", "}", "]"].map((key) => ({
            key,
            run: function nextClosingBracket(view: EditorView) {
                if (!shouldTaboutByCloseBracket(view, key)) return false;
                return tabout(view);
            },
        })),
        {
            key: settings.reverseTaboutTrigger,
            run: reversetabout,
        },
    ];
    if (settings.taboutEnabled) {
        keybindings.push(...taboutShortcuts);
    }
    keybindings.push({
        key: "c-p",
        run: () => {
            (async () => {
                const start = performance.now();
                await getOverleafFiles();
                const end = performance.now();
                console.log(
                    `getOverleafFiles took ${end - start} milliseconds`,
                );
            })();
            return true;
        },
    });

    return keybindings.map((keybinding) => ({
        ...keybinding,
    }));
}

function filterSnippetsByFile(
    snippets: Snippet[],
    path: string | null,
    state: EditorState,
): GroupedSnippets {
    const filtered_snippets =
        path !== null
            ? snippets.filter((snippet) => {
                  try {
                      return snippet.options.includedPaths({ path, state });
                  } catch (e) {
                      const error_message = `Included paths crashed, skipping snippet: \n${serializeSnippetLike(snippet)}\n\n`;
                      state.field(notice)(
                          `${error_message}\n\n with error ${e as string}`,
                          5000,
                      );
                      console.error(error_message);
                      console.error(e);
                      return false;
                  }
              })
            : snippets;

    return {
        automatic: filtered_snippets.filter((s) => s.options.automatic),
        all: filtered_snippets,
    };
}

type SnippetState = {
    snippets: GroupedSnippets;
    path: string | null;
    keymaps: KeyBinding[];
};

function createSnippetState(state: EditorState): SnippetState {
    const settings = getLatexSuiteConfig(state);
    const snippets = settings.snippets;
    const path = getFilePathFromState(state);
    const filtered_snippets = filterSnippetsByFile(snippets.all, path, state);
    const keymaps = getKeymaps(settings, filtered_snippets.all);
    return { snippets: filtered_snippets, path, keymaps };
}

export const snippetStateField = StateField.define<SnippetState>({
    create: createSnippetState,
    update: (value, tr) => {
        const path = getFilePathFromState(tr.state);
        if (!tr.reconfigured && path === value.path) {
            return value;
        }
        return createSnippetState(tr.state);
    },
    provide: (f) => keymap.compute([f], (state) => state.field(f).keymaps),
});

async function getOverleafFiles() {
    type File = {
        element: HTMLElement;
        filename: string;
    };
    async function walk(element: HTMLElement): Promise<File[] | null> {
        const rootFolder = element.querySelector<HTMLElement>(
            "div.file-tree-folder-list-inner",
        );
        if (!rootFolder) {
            console.error("Could not find root folder element");
            return null;
        }
        const files: { element: HTMLElement; filename: string }[] = [];
        for (const file of rootFolder.querySelectorAll<HTMLElement>(
            ":scope > li",
        )) {
            const isFolderExpanded = file.getAttribute("aria-expanded");
            const isFolder = isFolderExpanded !== null;
            const name = file.getAttribute("aria-label");
            if (!name) {
                console.error("Could not find file name for element", file);
                continue;
            }
            if (isFolder) {
                const element = file.querySelector<HTMLElement>(".item-name");
                if (isFolderExpanded !== "true") {
                    console.log("Expanding folder", name);
                    element?.click();
                    await new Promise((resolve) => setTimeout(resolve, 0));
                }
                const sibling = file.nextElementSibling;
                if (!sibling) {
                    console.error(
                        "Could not find sibling element for folder",
                        file,
                    );
                    continue;
                }
                const folderFiles = await walk(sibling as HTMLElement);
                if (folderFiles) {
                    files.push(
                        ...folderFiles.map((f) => ({
                            element: f.element,
                            filename: `${name}/${f.filename}`,
                        })),
                    );
                }
                if (isFolderExpanded !== "true") {
                    element?.click();
                }
            } else {
                const element = file.querySelector<HTMLElement>(".item-name");
                if (element) {
                    files.push({ element, filename: name });
                }
            }
        }
        return files;
    }
    const files = await walk(document.body);
    if (!files) {
        return;
    }
    // create a file picker
    const filePickerContainer = document.createElement("div");
    const filePicker = document.createElement("input");
    filePickerContainer.appendChild(filePicker);
    filePickerContainer.style.position = "fixed";
    filePickerContainer.style.top = "10px";
    filePickerContainer.style.right = "10px";
    filePickerContainer.style.zIndex = "10000";
    filePickerContainer.style.backgroundColor = "white";
    filePickerContainer.style.border = "1px solid black";
    filePickerContainer.style.padding = "5px";
    const fileList = document.createElement("div");
    filePickerContainer.appendChild(fileList);
    const fuse = new Fuse(files, {
        keys: ["filename"],
        threshold: 0.4,
        includeMatches: true,
        ignoreLocation: true,
    });

    const renderFiles = (results: ReturnType<typeof fuse.search>) => {
        const maxResults = 10;
        fileList.replaceChildren(
            ...results
                .filter((_, i) => i < maxResults)
                .map((result) => {
                    const filenameContainer = document.createElement("div");
                    const matches = new Set(
                        result.matches
                            ?.find((match) => match.key === "filename")
                            ?.indices.flatMap(([start, end]) =>
                                Array.from(
                                    { length: end - start + 1 },
                                    (_, index) => start + index,
                                ),
                            ) ?? [],
                    );

                    for (let index = 0; index < result.item.filename.length; ) {
                        const matched = matches.has(index);
                        const text = document.createElement(
                            matched ? "strong" : "span",
                        );
                        let end = index;
                        while (
                            end < result.item.filename.length &&
                            matches.has(end) === matched
                        ) {
                            end++;
                        }
                        text.textContent = result.item.filename.slice(
                            index,
                            end,
                        );
                        filenameContainer.appendChild(text);
                        index = end;
                    }

                    filenameContainer.addEventListener("click", () => {
                        result.item.element.click();
                        filePickerContainer.remove();
                    });
                    return filenameContainer;
                }),
        );
    };

    renderFiles(fuse.search(""));

    document.body.appendChild(filePickerContainer);
    let selectedIndex = -1;
    let selectedElement: HTMLElement | null = null;
    filePicker.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            filePickerContainer.remove();
        } else if (event.key === "Enter" && !event.shiftKey) {
            const selectedFile = fuse.search(filePicker.value)[0]?.item;
            if (selectedFile) {
                selectedFile.element.click();
                filePickerContainer.remove();
            }
        } else if (
            ["n", "p"].includes(event.key.toLowerCase()) &&
            event.ctrlKey
        ) {
            const direction = event.key.toLowerCase() === "n" ? 1 : -1;

            selectedIndex =
                (selectedIndex + direction + fileList.children.length) %
                fileList.children.length;
            const element = fileList.children[selectedIndex] as HTMLElement;
            element.scrollIntoView({ block: "nearest" });
            element.style.backgroundColor = "lightblue";
            selectedElement?.style.removeProperty("background-color");
            selectedElement = element;
            event.preventDefault();
            event.stopPropagation();
        }
    });
    filePicker.addEventListener("input", (event) => {
        const value = (event.target as HTMLInputElement).value;
        renderFiles(fuse.search(value));
    });

    filePicker.focus();
    filePickerContainer.addEventListener("focusout", () => {
        document.body.removeChild(filePickerContainer);
    });
}

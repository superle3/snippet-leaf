import { Facet, StateField, type EditorState } from "@codemirror/state";
import type { Snippet, SnippetType } from "src/snippets/snippets";
import { EditorView, ViewPlugin } from "@codemirror/view";

declare global {
    interface String {
        contains: typeof String.prototype.includes;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface Array<T> {
        contains: typeof Array.prototype.includes;
    }
}

String.prototype.contains = String.prototype.includes;
Array.prototype.contains = Array.prototype.includes;
export function createElement<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    options?: Partial<HTMLElement> & {
        cls?: string | string[];
        text?: string;
        children?: HTMLElement[];
    },
    callback?: (el: HTMLElementTagNameMap[K]) => void,
): HTMLElementTagNameMap[K];
export function createElement(
    tag: string,
    options?: Partial<HTMLElement> & {
        cls?: string | string[];
        text?: string;
        children?: HTMLElement[];
    },
    callback?: (el: HTMLElement) => void,
): HTMLElement;
export function createElement(
    tag: string,
    options?: Partial<HTMLElement> & {
        cls?: string | string[];
        text?: string;
        children?: HTMLElement[];
    },
    callback?: (el: HTMLElement) => void,
): HTMLElement {
    const el = document.createElement(tag);
    if (options) {
        const { cls, text, children, ...rest } = options;
        Object.assign(el, rest);
        if (cls) {
            if (Array.isArray(cls)) {
                el.classList.add(...cls);
            } else {
                el.classList.add(cls);
            }
        }
        if (text) {
            el.textContent = text;
        }
        if (children) {
            children.forEach((child) => el.appendChild(child));
        }
    }
    callback?.(el);
    return el;
}

/**
 * A standard debounce function.
 *
 * @param cb - The function to call.
 * @param timeout - The timeout to wait.
 * @param resetTimer - Whether to reset the timeout when the debouncer is called again.
 * @returns a debounced function that takes the same parameter as the original function.
 * @public
 */
export function debounce<T extends unknown[], V>(
    cb: (...args: [...T]) => V,
    timeout: number = 0,
    resetTimer?: boolean,
): Debouncer<T, void> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cached_args: [...T] | null = null;

    const debounced = (...args: [...T]): void => {
        if (timer) {
            if (resetTimer) clearTimeout(timer);
            else return;
        }
        cached_args = args;

        timer = setTimeout(() => {
            cb(...args);
            timer = null;
        }, debounced.timeout);
    };
    debounced.timeout = timeout;

    debounced.cancel = () => {
        if (timer) clearTimeout(timer);
        timer = null;
        cached_args = null;
        return debounced;
    };

    debounced.now = () => {
        if (timer && cached_args) {
            clearTimeout(timer);
            cb(...cached_args);
            timer = null;
            cached_args = null;
        }
        return debounced;
    };

    return debounced;
}

/** @public */
export interface Debouncer<T extends unknown[], V> {
    /** @public */
    (...args: [...T]): V;
    /** @public */
    cancel(): this;
    now(): this;
    timeout: number;
}

class Notice {
    constructor(
        public content: string | DocumentFragment,
        public timeout: number,
    ) {}

    hide() {}
}
abstract class NoticeLike {
    abstract hide(): void;
}

type NoticeCallback = (
    content: string | DocumentFragment,
    timeout: number,
) => void;
function createNoticeManager(): NoticeCallback {
    let lastNotice: NoticeLike | null = null;

    const lastNoticeFunc = (
        content: string | DocumentFragment,
        timeout: number,
    ) => {
        lastNotice?.hide();
        lastNotice = new Notice(content, timeout);
    };
    return lastNoticeFunc;
}

export const notice = StateField.define<NoticeCallback>({
    create() {
        return createNoticeManager();
    },
    update(value) {
        return value;
    },
});
export function showSnippetInfo(
    state: EditorState,
    snippet: Snippet<SnippetType>,
    replacement: string,
    containsTrigger: boolean,
) {
    const fragment = new DocumentFragment();
    const message_items: (HTMLElement | string)[][] = [
        [`Description: ${snippet.description}`],
        [
            "Parsed trigger: ",
            createElement("code", { text: snippet.trigger.toString() }),
        ],
        snippet.triggerKey
            ? [
                  "Trigger key: ",
                  createElement("code", { text: snippet.triggerKey }),
              ]
            : [],
        ["Replacement", createElement("code", { text: replacement })],
        [`Auto-enlarge brackets: ${containsTrigger}`],
    ];
    const div = createElement("div", {}, (div) => {
        const textNode = document.createTextNode("Latex Suite: ");
        const br = document.createElement("br");
        div.append(textNode);
        div.appendChild(br);
        const ul = createElement("ul");
        div.appendChild(ul);
        for (const item of message_items) {
            if (item.length === 0) continue;
            const li = createElement("li");
            ul.appendChild(li);
            for (const message of item) {
                if (typeof message === "string") {
                    const textNode = document.createTextNode(message);
                    li.appendChild(textNode);
                } else {
                    li.appendChild(message);
                }
            }
        }
    });
    state.field(notice)(fragment, 5000);
    console.debug(div.textContent);
}

export function isMobile(): boolean {
    //todo
    return false;
}

export function isMacOS(): boolean {
    //todo
    return false;
}

export const cmLightClass = "&light ";
export const cmDarkClass = "&dark ";

export const livePreviewState = ViewPlugin.fromClass(
    class {
        mousedown: boolean = false;
        _symbol: symbol = Symbol("livePreviewState");
    },
    {
        eventObservers: {
            mousedown() {
                this.mousedown = true;
            },
            mouseup() {
                this.mousedown = false;
            },
        },
    },
);

export const fileConfig = Facet.define<
    { getFile: () => string | null },
    { getFile: () => string | null }
>({
    combine: (input) => {
        return input[0] ?? { getFile: () => null };
    },
});

export function getFileConfig(viewOrState: EditorView | EditorState) {
    const state =
        viewOrState instanceof EditorView ? viewOrState.state : viewOrState;
    return state.facet(fileConfig);
}

export function getFileConfigExtension(getFile: () => string | null) {
    return fileConfig.of({ getFile });
}

export function getFilePathFromState(_state: EditorState): string | null {
    //todo: obsidian
    return null;
    // const fileInfo = state.field(editorInfoField, false);
    // if (fileInfo === undefined) {
    //     return getFileConfig(state).getFile()?.path ?? null;
    // }
    // return fileInfo.file?.path ?? null;
}

export function getTargetHTMLElementFromMouseEvent(
    event: MouseEvent,
): HTMLElement | null {
    const target = event.target as Node | null;
    return target && isNodeHtmlElement(target) ? target : null;
}

function isNodeElement(node: Node): node is Element {
    return node.nodeType === node.ELEMENT_NODE;
}

export function isNodeHtmlElement(node: Node): node is HTMLElement {
    if (isNodeElement(node)) {
        const win = node.ownerDocument.defaultView;
        return !!win && node instanceof win.HTMLElement;
    }
    return false;
}

export function getTargetElementFromMouseEvent(
    event: MouseEvent,
): Element | null {
    const target = event.target as Node | null;
    return target && isNodeElement(target) ? target : null;
}

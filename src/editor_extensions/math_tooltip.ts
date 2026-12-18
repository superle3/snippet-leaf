import {
    EditorView,
    type Tooltip,
    type ViewUpdate,
    type Rect,
    type PluginValue,
    ViewPlugin,
    showTooltip,
} from "@codemirror/view";
import {
    Compartment,
    EditorSelection,
    StateField,
    type EditorState,
    StateEffect,
} from "@codemirror/state";
import {
    type Bounds,
    type CMBound,
    type Context,
    getContextPlugin,
} from "src/editor_context/context";
import { getLatexSuiteConfig } from "src/snippets/codemirror/config";
import { syntaxTree } from "@codemirror/language";
import { cmDarkClass, cmLightClass, createElement } from "./obsidian_utils";
import { isBoundMultiline } from "src/utils/editor_utils";
import { isTempKeypressUpdate } from "src/snippets/snippet_management";

export type MathTooltip = {
    equation: string;
    bounds: Bounds;
    pos: number;
    tooltip: Tooltip;
    domObject: {
        dom: HTMLElement | null;
    };
};
const HIGHLIGHT_CLASS = "mjx-latex-suite-math-preview-highlight";
const CURSOR_CLASS = "mjx-latex-suite-cursor";
function clamp(x: number, min: number, max: number) {
    return Math.max(min, Math.min(x, max));
}

export const updateTooltipEffect = StateEffect.define<MathTooltip[]>();

function getParentDocumentCoords(
    view: EditorView,
    pos: number,
    above: boolean,
    dom: HTMLElement,
): Rect {
    const coords = view.coordsAtPos(pos);
    if (!coords) return view.dom.getBoundingClientRect();
    const frame = view.dom.ownerDocument.defaultView?.frameElement;
    if (!frame) {
        const copyCoords = {
            left: coords.left,
            right: coords.right,
            top: coords.top,
            bottom: coords.bottom,
        };
        const domRect = document.body.getBoundingClientRect();
        const topRel = coords.top - domRect.top;
        const lineHeight = 6 * view.defaultLineHeight;
        if (above && topRel < lineHeight) {
            const cursorCoords =
                view.coordsAtPos(view.state.selection.main.head) ?? coords;
            const bodyRect = document.body.getBoundingClientRect();
            const domHeight = dom.scrollHeight;
            // keep the tooltip as close to the cursor but not further than 6 lines or above the equation
            const newBottom = clamp(
                cursorCoords.bottom - lineHeight,
                copyCoords.top,
                bodyRect.top + domHeight,
            );
            copyCoords.bottom = newBottom;
            copyCoords.top = newBottom;
        }
        return copyCoords;
    }

    const frameRect = frame.getBoundingClientRect();
    const scaleX = frame.clientWidth ? frameRect.width / frame.clientWidth : 1;
    const scaleY = frame.clientHeight
        ? frameRect.height / frame.clientHeight
        : 1;
    const frameLeft = frameRect.left + frame.clientLeft * scaleX;
    const frameTop = frameRect.top + frame.clientTop * scaleY;
    const frameBottom =
        frameRect.bottom -
        (frame.clientHeight - frame.clientTop - frame.clientHeight) * scaleY;
    // const coordTop = above ? Math.max(coords.top, 0) : coords.top < 0 ? frameRect.bottom : coords.top;
    const coordTop = Math.max(coords.top, 0) * scaleY;
    const coordBottom = Math.max(coords.bottom, 0) * scaleY;
    const top = frameTop + coordTop;
    const bottom = frameTop + coordBottom;

    const left = frameLeft + coords.left * scaleX;
    const right = frameLeft + coords.right * scaleX;
    // dont scroll down beyond the top and bottom of the frame goes to back top/bottom depending on above.
    if (above) {
        const above_top = coords.top < 0 || top > frameBottom ? frameTop : top;
        return {
            right,
            left,
            top: above_top,
            bottom: top,
        };
    } else {
        const below_top =
            coords.bottom < 0 || bottom > frameBottom ? frameBottom : bottom;
        return {
            right,
            left,
            top: below_top,
            bottom: below_top,
        };
    }
}

export const cursorTooltipField = StateField.define<readonly MathTooltip[]>({
    create: () => [],

    update(tooltips, tr) {
        for (const effect of tr.effects) {
            if (effect.is(updateTooltipEffect)) return effect.value;
        }

        return tooltips;
    },

    provide: (f) =>
        showTooltip.computeN([f], (state) =>
            state.field(f).map((t) => t.tooltip),
        ),
});

const findMatchingBrackets = (
    text: string,
    cursorPos: number,
    openBracket: string,
    closeBracket: string,
): { left: number; right: number } => {
    const aux = (
        text: string,
        start: number,
        openBracket: string,
        closeBracket: string,
        direction: -1 | 1,
    ): number => {
        let depth = 0;
        for (let i = start; i >= 0 && i < text.length; i += direction) {
            if (text[i] === openBracket) depth++;
            if (text[i] === closeBracket) {
                if (depth === 0) return i;
                depth--;
            }
        }
        return -1;
    };

    // If the cursor is right before a close bracket, that doesn't count to balancing the brackets.
    const leftStart =
        text[cursorPos] === closeBracket ? cursorPos - 1 : cursorPos;
    const left = aux(text, leftStart, closeBracket, openBracket, -1);
    const right = aux(text, cursorPos, openBracket, closeBracket, 1);
    return { left, right };
};

class MathTooltipPlugin implements PluginValue {
    hasFocus: boolean;
    prevFocus: boolean;
    view: EditorView;
    nextSelection: CMBound | null = null;
    constructor(view: EditorView) {
        this.prevFocus = view.hasFocus;
        this.hasFocus = view.hasFocus;
        this.view = view;
    }

    update(update: ViewUpdate) {
        const nextSelection = this.nextSelection;
        if (nextSelection && update.selectionSet) {
            this.nextSelection = null;
            window.setTimeout(() => {
                update.view.dispatch({
                    selection: {
                        anchor: nextSelection.from,
                        head: nextSelection.to,
                    },
                });
            }, 0);
        }

        this.prevFocus = this.hasFocus;
        this.hasFocus = update.view.hasFocus;
    }
}

const HIDE_ZINDEX = "-1";

const mathTooltipPlugin = ViewPlugin.fromClass(MathTooltipPlugin, {
    eventObservers: {
        drag: (event, view) => {
            const tooltip = view.state.field(cursorTooltipField)[0];
            if (!tooltip) return;
            const dom = tooltip.domObject.dom;
            if (!dom) return;
            const domRect = dom.getBoundingClientRect();
            const rect = {
                left: domRect.left * 0.9,
                top: domRect.top * 0.9,
                right: domRect.right * 1.1,
                bottom: domRect.bottom * 1.1,
            };
            const zIndex = dom.style.zIndex;
            if (
                event.clientX >= rect.left &&
                event.clientX <= rect.right &&
                event.clientY >= rect.top &&
                event.clientY <= rect.bottom
            ) {
                if (zIndex === HIDE_ZINDEX) return;
                dom.setAttribute("data-dragging-z-index", zIndex);
                dom.style.setProperty("z-index", HIDE_ZINDEX);
            } else if (dom.getAttribute("data-dragging-z-index") !== null) {
                const dataZindex = dom.getAttribute("data-dragging-z-index")!;
                dom.style.setProperty("z-index", dataZindex);
            }
        },
    },
});
type RenderMathFunction = (equation: string, display: boolean) => HTMLElement;

export function handleMathTooltip(
    update: ViewUpdate,
    renderMath: RenderMathFunction,
) {
    // update the tooltip by dispatching an updateTooltipEffect
    const view = update.view;
    const { prevFocus, hasFocus } = view.plugin(mathTooltipPlugin)!;
    const shouldUpdate =
        update.docChanged || update.selectionSet || hasFocus !== prevFocus;
    if (!shouldUpdate) return;
    const settings = getLatexSuiteConfig(update.state);

    // We don't need to update the tooltip every time the cursor moves.
    // Only update when we leaf or enter a LaTeX block. High impact.
    const ctx = getContextPlugin(view);
    const eqnBounds = shouldShowTooltip(update.state, ctx);

    if (!eqnBounds || (prevFocus && !hasFocus)) {
        const currTooltips = update.state.field(cursorTooltipField);
        // a little optimization:
        // If the tooltip is not currently shown and there is no need to show it,
        // we don't dispatch an transaction.
        if (currTooltips.length > 0) {
            view.dispatch({
                effects: [
                    updateTooltipEffect.of([]),
                    tooltipCompartment.reconfigure([]),
                ],
            });
        }
        return;
    }

    /*
     * process when there is a need to show the tooltip: from here
     */

    const eqn = update.state.sliceDoc(
        eqnBounds.inner_start,
        eqnBounds.inner_end,
    );
    const pos = ctx.pos;

    const tree = syntaxTree(update.state);
    const cursor = tree.cursor();
    cursor.moveTo(pos, -1);
    let normalizedPos: number;
    if (
        cursor.name.includes("CtrlSeq") &&
        cursor.from < pos &&
        cursor.to >= pos
    ) {
        normalizedPos = cursor.from;
    } else {
        normalizedPos = pos;
    }
    const eqnPos = normalizedPos - eqnBounds.inner_start;

    let eqnWithDecorations: string;
    // skip \{\} as thats not an argument to a macro
    const tempEscapedEqn = eqn.replaceAll(/\\[\\{}]/g, "\\R");
    const { left, right } =
        settings.mathPreviewBracketHighlighting && !ctx.mode.snippetlessEnv
            ? findMatchingBrackets(tempEscapedEqn, eqnPos, "{", "}")
            : { left: -1, right: -1 };
    const mathPreviewCursor =
        !ctx.mode.snippetlessEnv && settings.mathPreviewCursor !== ""
            ? ` \\class{${CURSOR_CLASS}}{}` + settings.mathPreviewCursor
            : "";

    if (right !== -1 && left !== -1) {
        const highlight_class_open = `\\class{${HIGHLIGHT_CLASS}}{`;
        // If the cursor is next to a bracket, move it inside the bracket pair
        // case when eqnPos === left
        const maxPosOrLeft = Math.max(left + 1, eqnPos);
        eqnWithDecorations =
            eqn.slice(0, left + 1) +
            highlight_class_open +
            eqn.slice(left + 1, maxPosOrLeft) +
            mathPreviewCursor +
            eqn.slice(maxPosOrLeft, right) +
            "}" +
            eqn.slice(right);
    } else {
        eqnWithDecorations =
            eqn.slice(0, eqnPos) + mathPreviewCursor + eqn.slice(eqnPos);
    }
    const oldTooltips = update.state.field(cursorTooltipField);
    // a little optimization: if the tooltip is currently shown and the equation with decorations is the same as the one in the tooltip, we don't need to update it.
    if (
        oldTooltips.length === 1 &&
        oldTooltips[0]!.equation === eqnWithDecorations &&
        oldTooltips[0]!.bounds.inner_start === eqnBounds.inner_start &&
        oldTooltips[0]!.bounds.inner_end === eqnBounds.inner_end
    ) {
        return;
    }
    const isEqnMultiline = isBoundMultiline(view, eqnBounds);

    const above = settings.mathPreviewPositionIsAbove;
    const domObject: { dom: HTMLElement | null } = { dom: null };
    const create: Tooltip["create"] = (view) => {
        const dom = createElement("div");
        domObject.dom = dom;
        dom.classList.add("cm-tooltip-cursor");
        dom.classList.add(above ? "cm-tooltip-above" : "cm-tooltip-below");
        // there is a plugin that can hide > in block math mode in the output.
        if (ctx.mode.blockMath) {
            // check if every newline is followed by the same amount of > as the line of the opening delimiters
            // if so hide them. A maximum  of 3 spaces can be at the beginning of the line before its not a block-quote.
            const blockQuoteCount = update.state.doc
                .lineAt(eqnBounds.inner_start)
                .text.match(/^ {0,3}(>+)/)?.[1]!.length;
            if (blockQuoteCount) {
                const regex = new RegExp(`^ {0,3}>{${blockQuoteCount}}`, "gm");
                if (regex.test(eqn)) {
                    eqnWithDecorations = eqnWithDecorations.replaceAll(
                        regex,
                        "",
                    );
                }
            }
        }
        let mount: ReturnType<Tooltip["create"]>["mount"] = () => {};
        let renderedEqn: HTMLElement;
        try {
            renderedEqn = renderMath(eqnWithDecorations, ctx.mode.blockMath);
            const cursor = renderedEqn.querySelector(`.${CURSOR_CLASS}`);
            dom.appendChild(renderedEqn);
            mount = () =>
                window.requestAnimationFrame(() => {
                    if (!cursor?.isConnected) return;
                    const cRect = cursor.getBoundingClientRect();
                    const rRect = renderedEqn.getBoundingClientRect();
                    if (cRect.top > rRect.top && cRect.bottom < rRect.bottom)
                        return;
                    const top =
                        cRect.top - rRect.top - renderedEqn.clientHeight / 2;
                    renderedEqn.scrollTop = top;
                });
        } catch (e) {
            console.error("Error rendering math in tooltip:", e);
            dom.textContent = eqn;
        }

        return {
            dom,
            mount,
            getCoords: (pos) =>
                getParentDocumentCoords(view, pos, above, renderedEqn),
        };
    };

    let newTooltip: Tooltip;

    if (isEqnMultiline) {
        newTooltip = {
            pos: above ? eqnBounds.inner_start : eqnBounds.inner_end,
            above: above,
            strictSide: true,
            arrow: true,
            clip: false,
            create: create,
        };
    } else if (!isEqnMultiline && above) {
        newTooltip = {
            pos: eqnBounds.inner_start,
            above: true,
            strictSide: true,
            arrow: true,
            clip: false,
            create: create,
        };
    } else if (!isEqnMultiline && !above) {
        const endRange = EditorSelection.range(
            eqnBounds.inner_end,
            eqnBounds.inner_end,
        );

        newTooltip = {
            pos: Math.max(
                eqnBounds.inner_start,
                // the beginning position of the visual line where eqnBounds.end is
                // located
                view.moveToLineBoundary(endRange, false).anchor,
            ),
            above: false,
            strictSide: true,
            arrow: true,
            clip: false,
            create: create,
        };
    } else {
        // appease ts
        return;
    }
    const currTooltips = update.state.field(cursorTooltipField);
    const effects: StateEffect<unknown>[] = [
        updateTooltipEffect.of(
            [newTooltip].map((t) => ({
                equation: eqnWithDecorations,
                bounds: eqnBounds,
                pos: t.pos,
                tooltip: t,
                domObject,
            })),
        ),
    ];
    if (currTooltips.length === 0) {
        // effects.push(tooltipCompartment.reconfigure(createTooltipConfig(getOuterDocument(view))));
    }

    view.dispatch({
        effects,
    });
}

function shouldShowTooltip(state: EditorState, ctx: Context): Bounds | null {
    if (!ctx.mode.inMath()) return null;
    const settings = getLatexSuiteConfig(state);
    const isLivePreview = false;
    //TODO: check visual mode state.field(editorLivePreviewField);
    if (
        ctx.mode.blockMath &&
        isLivePreview &&
        !settings.mathPreviewLivePreviewDisplay
    )
        return null;

    const eqnBounds = ctx.getBounds();
    if (!eqnBounds) return null;

    // Don't render an empty equation
    const eqn = state
        .sliceDoc(eqnBounds.inner_start, eqnBounds.inner_end)
        .trim();
    if (eqn === "") return null;

    return eqnBounds;
}

export const cursorTooltipBaseTheme = EditorView.baseTheme({
    ".cm-tooltip.cm-tooltip-cursor": {
        backgroundColor: "var(--background-secondary)",
        color: "var(--text-normal)",
        border: "1px solid var(--background-modifier-border-hover)",
        padding: "4px 6px",
        borderRadius: "6px",
        fontSize: "var(--font-preferred-size)",
        "& .cm-tooltip-arrow:before": {
            borderTopColor: "var(--background-modifier-border-hover)",
            borderBottomColor: "var(--background-modifier-border-hover)",
        },
        "& .cm-tooltip-arrow:after": {
            borderTopColor: "var(--background-secondary)",
            borderBottomColor: "var(--background-secondary)",
        },
        "& p": {
            margin: "0px",
        },
        "& mjx-container": {
            padding: "2px !important",
        },

        // CM6 puts the top of the tooltip higher than what's viewable (negative top value),
        // so to compensate for this, we align the content to the bottom of the tooltip container,
        // and limit the height.
        "&.cm-tooltip-above": {
            display: "flex",
        },
        "&.cm-tooltip-above > .MathJax": {
            overflowY: "auto",
            scrollbarWidth: "none",
            // maxHeight: "80%",
            // display: "inline-block",
            // alignSelf: "flex-end",
        },
        "&.cm-tooltip-below > .MathJax": {
            overflowY: "auto",
            maxHeight: "90%",
            scrollbarWidth: "none",
        },
    },
    [`.${HIGHLIGHT_CLASS}`]: {
        backgroundColor: "var(--text-selection)",
    },
    [`${cmDarkClass} .cm-tooltip.cm-tooltip-cursor`]: {
        boxShadow:
            "0 1px 2px rgb(0 0 0 / 10%), 0 3.4px 6.7px rgb(0 0 0 / 15%), 0 0 30px rgb(0 0 0 / 27%)",
    },
    [`${cmLightClass} .cm-tooltip.cm-tooltip-cursor`]: {
        boxShadow:
            "0 1px 2px rgb(0 0 0 / 2.8%), 0 3.4px 6.7px rgb(0 0 0 / 4.2%), 0 5px 20px rgb(0 0 0 / 7%)",
    },
});

// Due to #745, only install the workaround tooltip config
// for canvas and table when we use it, otherwise remove it.
const tooltipCompartment = new Compartment();

type MathTooltipConfig = {
    renderMath: RenderMathFunction;
};

export const createMathTooltipExtension = (options: MathTooltipConfig) => [
    cursorTooltipField,
    // cursorTooltipBaseTheme,
    // tooltipCompartment.of([]),
    mathTooltipPlugin,
    EditorView.updateListener.of((update) => {
        const settings = getLatexSuiteConfig(update.state);

        // The math tooltip handler is driven by view updates because it utilizes
        // information about visual line, which is not available in EditorState
        if (settings.mathPreviewEnabled && !isTempKeypressUpdate(update)) {
            handleMathTooltip(update, options.renderMath);
        }
    }),
];

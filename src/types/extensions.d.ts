import type {} from "@codemirror/view";

declare module "@codemirror/view" {
    interface EditorView {
        cm?: {
            state?: {
                vim?: {
                    visualMode: boolean;
                    visualLine: boolean;
                };
            };
        };
    }
}

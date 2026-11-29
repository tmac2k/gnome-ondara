// Shell modules not covered by @girs/gnome-shell (types only). Kept apart from
// env.d.ts: a file with imports would turn these into module augmentations.

declare module 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js' {
    export const WorkspaceSwitcherPopup: unknown;
}

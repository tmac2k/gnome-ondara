// A theme as its colors.toml writes it. The bundled ones come from the themes
// submodule (ondara-themes) through scripts/gen-themes.mjs.

export interface RawTheme {
    id: string;
    name: string;
    /** colors.toml keys as written; core/menu/palette.ts fills in the rest. */
    values: Record<string, string>;
}

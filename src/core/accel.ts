// Accelerator string helpers (pure). Used to detect keybinding conflicts (§12.2).

const MOD_ALIASES: Record<string, string> = {
    control: 'control',
    ctrl: 'control',
    ctl: 'control',
    primary: 'control',
    shift: 'shift',
    alt: 'alt',
    mod1: 'alt',
    super: 'super',
    mod4: 'super',
    meta: 'meta',
    hyper: 'hyper',
};

/**
 * Normalize an accelerator like "<Ctrl><Super>Left" into a canonical form
 * ("control+super+left") so two spellings of the same keys compare equal.
 */
export function normalizeAccel(accel: string): string {
    const mods = new Set<string>();
    const re = /<([^>]+)>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(accel)) !== null) {
        const name = m[1].toLowerCase();
        mods.add(MOD_ALIASES[name] ?? name);
    }
    const key = accel.replace(/<[^>]+>/g, '').trim().toLowerCase();
    return [...[...mods].sort(), key].join('+');
}

export function sameAccel(a: string, b: string): boolean {
    return normalizeAccel(a) === normalizeAccel(b);
}

/** Remove from `values` any accelerator in `ours`. Returns null when nothing would change. */
export function withoutAccels(values: string[], ours: string[]): string[] | null {
    const set = new Set(ours.map(normalizeAccel));
    const filtered = values.filter(v => !set.has(normalizeAccel(v)));
    return filtered.length === values.length ? null : filtered;
}

/** Append accelerators that aren't already present. Returns the ones actually added. */
export function appendMissing(values: string[], wanted: string[]): {values: string[]; added: string[]} {
    const present = new Set(values.map(normalizeAccel));
    const added = wanted.filter(w => !present.has(normalizeAccel(w)));
    return {values: [...values, ...added], added};
}

/** Remove exactly the accelerators we added (by normalized match). */
export function removeAdded(values: string[], added: string[]): string[] {
    const set = new Set(added.map(normalizeAccel));
    return values.filter(v => !set.has(normalizeAccel(v)));
}

// Accelerator labels for the Keybinds reference (pure): "<Super><Shift>f" -> "Super Shift F".

const MOD_ORDER = ['Super', 'Ctrl', 'Shift', 'Alt', 'Hyper'];

const MOD_NAMES: Record<string, string> = {
    control: 'Ctrl', ctrl: 'Ctrl', ctl: 'Ctrl', primary: 'Ctrl',
    shift: 'Shift',
    alt: 'Alt', mod1: 'Alt',
    super: 'Super', mod4: 'Super', meta: 'Super', hyper: 'Hyper',
};

const KEY_NAMES: Record<string, string> = {
    left: '←', right: '→', up: '↑', down: '↓',
    space: 'Space', return: 'Enter', enter: 'Enter', escape: 'Esc', tab: 'Tab',
    backspace: 'Backspace', delete: 'Delete', home: 'Home', end: 'End',
    page_up: 'PgUp', page_down: 'PgDn', prior: 'PgUp', next: 'PgDn',
    equal: '=', plus: '+', minus: '−', period: '.', comma: ',', slash: '/',
    kp_add: 'Keypad +', kp_subtract: 'Keypad −',
    print: 'Print',
};

export function formatAccel(accel: string): string {
    const mods = new Set<string>();
    const re = /<([^>]+)>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(accel)) !== null)
        mods.add(MOD_NAMES[m[1].toLowerCase()] ?? m[1]);
    const raw = accel.replace(/<[^>]+>/g, '').trim();
    const lower = raw.toLowerCase();
    const key = KEY_NAMES[lower] ?? (raw.length === 1 ? raw.toUpperCase() : raw.replace(/_/g, ' '));
    const ordered = [...mods].sort((a, b) => MOD_ORDER.indexOf(a) - MOD_ORDER.indexOf(b));
    return [...ordered, key].join(' ');
}

/**
 * The label for a list of accelerators: the first one, since alternates
 * (Super+equal / Super+plus) are spellings of one key. Empty when unbound.
 */
export function formatAccels(accels: string[]): string {
    return accels.length > 0 ? formatAccel(accels[0]) : '';
}

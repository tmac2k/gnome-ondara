// Keep the lock screen visible for a while before the screen goes black.
//
// GNOME has no setting for this. Stock GNOME Shell fades to black 0.3 s after
// the lock screen slides in (ScreenShield._lockScreenShown), and when the
// session goes idle it fades to black first and locks behind the black. Once
// the shield reports itself active over D-Bus, gnome-settings-daemon turns the
// display off after a hardcoded 30 s of idle (SCREENSAVER_TIMEOUT_BLANK).
//
// While the lock screen is showing, this keeps the shield "inactive" (the
// session is still locked: the locked hint is separate) and runs its own timer.
// After `delay` seconds without input it does the stock fade, which marks the
// shield active, and gnome-settings-daemon then turns the display off. Input
// on the black screen brings the lock screen back and restarts the timer.
// Going idle while unlocked locks right away (when lock-delay is 0) instead of
// fading first, so the same rule applies. Before suspend it blanks at once, so
// GNOME's "needs to lock the screen" sleep inhibitor is released on time.

import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Shield = Record<string, any>;

const MANUAL_FADE_TIME = 300; // ms, GNOME's own value
const PRESENCE_IDLE = 3; // GnomeSession.PresenceStatus.IDLE
const PATCHED = ['_lockScreenShown', '_setActive', '_onStatusChanged', '_onUserBecameActive', 'deactivate'];

export class LockScreenDelay {
    private _shield: Shield | null = null;
    private _saved = new Map<string, PropertyDescriptor | undefined>();
    private _delay = 0;
    /** Lock screen is showing and we're withholding "active" from the shield. */
    private _holding = false;
    /** Suspend is under way: blank immediately, don't hold. */
    private _suspending = false;
    private _timerId = 0;
    private _activeWatchId = 0;
    private _sleepId = 0;

    /** Start, or change the delay of a running instance. 0 turns it off. */
    enable(delaySeconds: number): void {
        if (delaySeconds <= 0) {
            this.disable();
            return;
        }
        this._delay = delaySeconds;
        if (this._shield) {
            if (this._holding)
                this._arm();
            return;
        }

        const shield = (Main as unknown as {screenShield?: Shield | null}).screenShield;
        if (!shield || !shield._shortLightbox || !shield.idleMonitor ||
            typeof shield._activateFade !== 'function' ||
            PATCHED.some(name => typeof shield[name] !== 'function'))
            return; // a Shell whose lock screen we don't know; leave it alone
        this._shield = shield;

        // eslint-disable-next-line @typescript-eslint/no-this-alias
        const self = this;
        const orig = (name: string) => shield[name] as (...args: unknown[]) => unknown;
        const lockScreenShown = orig('_lockScreenShown');
        const setActive = orig('_setActive');
        const onStatusChanged = orig('_onStatusChanged');
        const onUserBecameActive = orig('_onUserBecameActive');
        const deactivate = orig('deactivate');

        this._patch('_lockScreenShown', function (this: Shield, params?: {fadeToBlack?: boolean}) {
            if (!params?.fadeToBlack || self._suspending)
                return lockScreenShown.call(this, params);
            self._holding = true;
            // The non-fading path calls _setActive(true), which is held back below.
            lockScreenShown.call(this, {...params, fadeToBlack: false});
            self._arm();
            return undefined;
        });

        this._patch('_setActive', function (this: Shield, active: boolean) {
            if (active && self._holding)
                return undefined;
            return setActive.call(this, active);
        });

        this._patch('_onStatusChanged', function (this: Shield, status: number) {
            if (status === PRESENCE_IDLE) {
                if (self._holding)
                    return undefined; // our timer decides when to blank
                const s = this._settings;
                if (!this._isLocked && s?.get_boolean('lock-enabled') && s.get_uint('lock-delay') === 0) {
                    this._maybeCancelDialog?.();
                    this.lock(true);
                    return undefined;
                }
            }
            return onStatusChanged.call(this, status);
        });

        this._patch('_onUserBecameActive', function (this: Shield) {
            onUserBecameActive.call(this);
            // Woken from black while still locked: show the lock screen for
            // the full delay again before blanking.
            if (this._isLocked && !self._holding && !self._suspending) {
                self._holding = true;
                setActive.call(this, false);
                self._arm();
            }
        });

        this._patch('deactivate', function (this: Shield, ...args: unknown[]) {
            self._disarm();
            return deactivate.apply(this, args);
        });

        const loginManager = shield._loginManager;
        if (loginManager?.connect) {
            this._sleepId = loginManager.connect('prepare-for-sleep', (_lm: unknown, aboutToSuspend: boolean) => {
                this._suspending = aboutToSuspend;
                if (aboutToSuspend && this._holding)
                    this._blankNow();
            });
        }
    }

    disable(): void {
        const shield = this._shield;
        if (!shield)
            return;
        const wasHolding = this._holding;
        this._disarm();
        if (this._sleepId) {
            shield._loginManager?.disconnect(this._sleepId);
            this._sleepId = 0;
        }
        for (const [name, desc] of this._saved) {
            delete shield[name];
            if (desc)
                Object.defineProperty(shield, name, desc);
        }
        this._saved.clear();
        this._shield = null;
        this._suspending = false;
        // Don't leave a locked screen that never blanks.
        if (wasHolding && shield._isLocked)
            shield._activateFade(shield._shortLightbox, MANUAL_FADE_TIME);
    }

    private _patch(name: string, fn: unknown): void {
        const shield = this._shield!;
        this._saved.set(name, Object.getOwnPropertyDescriptor(shield, name));
        shield[name] = fn;
    }

    /** (Re)start the countdown, and restart it on the next input. */
    private _arm(): void {
        const shield = this._shield;
        if (!shield)
            return;
        if (this._timerId)
            GLib.source_remove(this._timerId);
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this._delay, () => {
            this._timerId = 0;
            this._blankNow();
            return GLib.SOURCE_REMOVE;
        });
        if (!this._activeWatchId) {
            // User-active watches fire once and remove themselves.
            this._activeWatchId = shield.idleMonitor.add_user_active_watch(() => {
                this._activeWatchId = 0;
                if (this._holding)
                    this._arm();
            });
        }
    }

    private _blankNow(): void {
        const shield = this._shield;
        if (!shield || !this._holding)
            return;
        this._disarm();
        // Stock fade; when the lightbox is fully on, the shield goes active
        // and gnome-settings-daemon turns the display off.
        shield._activateFade(shield._shortLightbox, MANUAL_FADE_TIME);
    }

    private _disarm(): void {
        this._holding = false;
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
        if (this._activeWatchId) {
            this._shield?.idleMonitor.remove_watch(this._activeWatchId);
            this._activeWatchId = 0;
        }
    }
}

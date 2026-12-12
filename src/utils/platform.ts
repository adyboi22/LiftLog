import { Capacitor } from '@capacitor/core';

export type AppPlatform = 'android' | 'ios' | 'web';

export function getAppPlatform(): AppPlatform {
  try {
    const platform = Capacitor.getPlatform();
    if (platform === 'android' || platform === 'ios') {
      return platform;
    }
  } catch {
    // Fallback to web outside Capacitor bridge
  }
  return 'web';
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isAndroidNativeApp(): boolean {
  return isNativeApp() && getAppPlatform() === 'android';
}

export function isStandaloneDisplayMode(): boolean {
  if (isNativeApp()) return true;
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(display-mode: standalone)')?.matches) {
      return true;
    }
  } catch {
    // Ignore unsupported matchMedia
  }
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { standalone?: boolean }) : undefined;
  return Boolean(nav?.standalone);
}

export function isAppleTouchBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export type AndroidBackDecision =
  | 'close-editing-session'
  | 'close-duplicate'
  | 'close-summary'
  | 'close-pending-start'
  | 'close-delete-confirm'
  | 'close-workout-form'
  | 'minimize-active-workout'
  | 'close-tab-overlay'
  | 'go-home'
  | 'exit-app';

export interface AndroidBackState {
  hasEditingSession: boolean;
  hasDuplicateTarget: boolean;
  hasSummarySession: boolean;
  hasPendingStart: boolean;
  hasDeleteTarget: boolean;
  hasFormOpen: boolean;
  isActiveWorkoutOpen: boolean;
  hasTabOverlayOpen?: boolean;
  activeTab: string;
}

/**
 * Resolves logical Android hardware back behavior so modals close first, active
 * workouts minimize cleanly without data loss, tab-level forms/dialogs close without
 * losing active tab context, non-Home tabs return to Home, and only Home at root
 * exits the Android app.
 */
export function resolveAndroidBackDecision(state: AndroidBackState): AndroidBackDecision {
  if (state.hasEditingSession) return 'close-editing-session';
  if (state.hasDuplicateTarget) return 'close-duplicate';
  if (state.hasSummarySession) return 'close-summary';
  if (state.hasPendingStart) return 'close-pending-start';
  if (state.hasDeleteTarget) return 'close-delete-confirm';
  if (state.hasFormOpen) return 'close-workout-form';
  if (state.isActiveWorkoutOpen) return 'minimize-active-workout';
  if (state.hasTabOverlayOpen) return 'close-tab-overlay';
  if (state.activeTab !== 'Home') return 'go-home';
  return 'exit-app';
}

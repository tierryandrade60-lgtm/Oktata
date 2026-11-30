/**
 * Unified HTML5 Web Portal SDK Bridge (CrazyGames SDK v3/v2, Poki SDK v2, and Standalone).
 * Safely auto-attaches when a portal wrapper provides `window.CrazyGames` or `window.PokiSDK`,
 * and operates cleanly as a zero-overhead no-op in standalone / offline browsers.
 */

export type PortalPlatform = 'poki' | 'crazygames' | 'standalone';

interface PokiSdkGlobal {
  init?: () => Promise<unknown>;
  gameLoadingFinished?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  commercialBreak?: (onStart?: () => void) => Promise<void>;
  rewardedBreak?: (onStart?: () => void) => Promise<boolean>;
  isAdBlocked?: () => boolean;
}

interface CrazyGamesV3Sdk {
  init?: () => Promise<void>;
  environment?: string;
  game?: {
    loadingStart?: () => void;
    loadingStop?: () => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
    settings?: {
      muteAudio?: boolean;
    };
    addSettingsChangeListener?: (listener: (settings: { muteAudio?: boolean }) => void) => void;
    removeSettingsChangeListener?: (listener: (settings: { muteAudio?: boolean }) => void) => void;
  };
  ad?: {
    requestAd?: (
      adType: 'midgame' | 'rewarded',
      callbacks?: {
        adStarted?: () => void;
        adFinished?: () => void;
        adError?: (error: unknown) => void;
      },
    ) => void;
  };
}

declare global {
  interface Window {
    PokiSDK?: PokiSdkGlobal;
    CrazyGames?: {
      SDK?: CrazyGamesV3Sdk;
    };
  }
}

type MuteListener = (muted: boolean) => void;

let detectedPlatform: PortalPlatform = 'standalone';
let initialized = false;
let initPromise: Promise<void> | null = null;
let loadingStarted = false;
let loadingStopped = false;
let gameplayActive = false;
let portalSettingsMuted = false;
let portalAdRunning = false;
let cgSettingsListener: ((settings: { muteAudio?: boolean }) => void) | null = null;

const muteListeners = new Set<MuteListener>();

function emitMuteState(): void {
  const muted = portalSettingsMuted || portalAdRunning;
  for (const listener of muteListeners) {
    try {
      listener(muted);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function detectPlatform(): PortalPlatform {
  if (typeof window === 'undefined') return 'standalone';
  if (window.CrazyGames?.SDK) return 'crazygames';
  if (window.PokiSDK) return 'poki';
  return 'standalone';
}

export function getPortalPlatform(): PortalPlatform {
  return detectedPlatform;
}

export function isPortalAudioMuted(): boolean {
  return portalSettingsMuted || portalAdRunning;
}

export function isPortalAdActive(): boolean {
  return portalAdRunning;
}

export function subscribePortalMute(listener: MuteListener): () => void {
  muteListeners.add(listener);
  listener(isPortalAudioMuted());
  return () => {
    muteListeners.delete(listener);
  };
}

export async function initPortalSdk(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    detectedPlatform = detectPlatform();

    if (detectedPlatform === 'crazygames') {
      const sdk = window.CrazyGames?.SDK;
      try {
        await sdk?.init?.();
      } catch {
        // Standalone or blocked environment — continue safely
      }
      if (sdk?.game?.settings && typeof sdk.game.settings.muteAudio === 'boolean') {
        portalSettingsMuted = sdk.game.settings.muteAudio;
      }
      if (sdk?.game?.addSettingsChangeListener && !cgSettingsListener) {
        cgSettingsListener = (next) => {
          if (typeof next?.muteAudio === 'boolean') {
            portalSettingsMuted = next.muteAudio;
            emitMuteState();
          }
        };
        try {
          sdk.game.addSettingsChangeListener(cgSettingsListener);
        } catch {
          // Ignore unsupported listener registration
        }
      }
      emitMuteState();
    } else if (detectedPlatform === 'poki') {
      const sdk = window.PokiSDK;
      try {
        await sdk?.init?.();
      } catch {
        // Poki specifically notes adblockers may reject init(); game must still proceed
      }
    }

    initialized = true;
  })();

  return initPromise;
}

export function notifyPortalLoadingStart(): void {
  if (loadingStarted || loadingStopped) return;
  loadingStarted = true;
  detectedPlatform = detectPlatform();
  if (detectedPlatform === 'crazygames') {
    try {
      window.CrazyGames?.SDK?.game?.loadingStart?.();
    } catch {
      // Ignore portal SDK errors
    }
  }
}

export function notifyPortalLoadingStop(): void {
  if (loadingStopped) return;
  loadingStopped = true;
  detectedPlatform = detectPlatform();
  if (detectedPlatform === 'crazygames') {
    try {
      window.CrazyGames?.SDK?.game?.loadingStop?.();
    } catch {
      // Ignore portal SDK errors
    }
  } else if (detectedPlatform === 'poki') {
    try {
      window.PokiSDK?.gameLoadingFinished?.();
    } catch {
      // Ignore portal SDK errors
    }
  }
}

export function notifyPortalGameplayStart(): void {
  if (gameplayActive || portalAdRunning) return;
  gameplayActive = true;
  detectedPlatform = detectPlatform();
  if (detectedPlatform === 'crazygames') {
    try {
      window.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      // Ignore portal SDK errors
    }
  } else if (detectedPlatform === 'poki') {
    try {
      window.PokiSDK?.gameplayStart?.();
    } catch {
      // Ignore portal SDK errors
    }
  }
}

export function notifyPortalGameplayStop(): void {
  if (!gameplayActive) return;
  gameplayActive = false;
  detectedPlatform = detectPlatform();
  if (detectedPlatform === 'crazygames') {
    try {
      window.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      // Ignore portal SDK errors
    }
  } else if (detectedPlatform === 'poki') {
    try {
      window.PokiSDK?.gameplayStop?.();
    } catch {
      // Ignore portal SDK errors
    }
  }
}

export function notifyPortalHappyTime(): void {
  detectedPlatform = detectPlatform();
  if (detectedPlatform === 'crazygames') {
    try {
      window.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      // Ignore portal SDK errors
    }
  }
}

export async function requestPortalCommercialBreak(): Promise<void> {
  await initPortalSdk();
  const platform = detectPlatform();
  if (platform === 'standalone') return;

  const wasPlaying = gameplayActive;
  if (wasPlaying) {
    notifyPortalGameplayStop();
  }
  portalAdRunning = true;
  emitMuteState();

  try {
    if (platform === 'poki' && window.PokiSDK?.commercialBreak) {
      await window.PokiSDK.commercialBreak(() => {
        portalAdRunning = true;
        emitMuteState();
      });
    } else if (platform === 'crazygames' && window.CrazyGames?.SDK?.ad?.requestAd) {
      await new Promise<void>((resolve) => {
        window.CrazyGames?.SDK?.ad?.requestAd?.('midgame', {
          adStarted: () => {
            portalAdRunning = true;
            emitMuteState();
          },
          adFinished: () => resolve(),
          adError: () => resolve(),
        });
      });
    }
  } catch {
    // Never block gameplay on ad failure
  } finally {
    portalAdRunning = false;
    emitMuteState();
    if (wasPlaying) {
      notifyPortalGameplayStart();
    }
  }
}

export async function requestPortalRewardedBreak(): Promise<boolean> {
  await initPortalSdk();
  const platform = detectPlatform();
  if (platform === 'standalone') return false;

  const wasPlaying = gameplayActive;
  if (wasPlaying) {
    notifyPortalGameplayStop();
  }
  portalAdRunning = true;
  emitMuteState();

  let rewarded = false;
  try {
    if (platform === 'poki' && window.PokiSDK?.rewardedBreak) {
      rewarded = Boolean(
        await window.PokiSDK.rewardedBreak(() => {
          portalAdRunning = true;
          emitMuteState();
        }),
      );
    } else if (platform === 'crazygames' && window.CrazyGames?.SDK?.ad?.requestAd) {
      rewarded = await new Promise<boolean>((resolve) => {
        window.CrazyGames?.SDK?.ad?.requestAd?.('rewarded', {
          adStarted: () => {
            portalAdRunning = true;
            emitMuteState();
          },
          adFinished: () => resolve(true),
          adError: () => resolve(false),
        });
      });
    }
  } catch {
    rewarded = false;
  } finally {
    portalAdRunning = false;
    emitMuteState();
    if (wasPlaying) {
      notifyPortalGameplayStart();
    }
  }
  return rewarded;
}

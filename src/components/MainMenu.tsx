import { memo, useEffect, useState } from 'react';
import { getMapById, MapId } from '../game/maps';
import {
  preloadDynamicMapScreenshots,
  useMapScreenshots,
} from '../game/mapPreviewRenderer';
import { resolvePublicAssetUrl } from '../utils/assetUrl';
import { useIsPc } from '../utils/platform';

const PURPLE_DOT_PATTERN =
  'radial-gradient(circle, rgba(142, 145, 218, 0.34) 1.45px, transparent 1.55px), radial-gradient(circle, rgba(142, 145, 218, 0.34) 1.45px, transparent 1.55px)';

const YELLOW_DOT_PATTERN =
  'radial-gradient(circle, rgba(217, 134, 0, 0.34) 1.45px, transparent 1.55px), radial-gradient(circle, rgba(217, 134, 0, 0.34) 1.45px, transparent 1.55px)';

const STREET_CAUTION_TAPE =
  'repeating-linear-gradient(-45deg, #FACC15 0px, #FACC15 11px, #0B0D18 11px, #0B0D18 22px)';

interface MainMenuProps {
  selectedMapId: MapId;
  serverOwnerName?: string | null;
  mapsLocked?: boolean;
  onlineCount?: number | null;
  onPlay: () => void;
  onOpenMaps: () => void;
  onBlockedMapsClick?: () => void;
  onOpenCreatorServers: () => void;
}

export const MainMenu = memo(function MainMenu({
  selectedMapId,
  serverOwnerName = null,
  mapsLocked = false,
  onlineCount = null,
  onPlay,
  onOpenMaps,
  onBlockedMapsClick,
  onOpenCreatorServers,
}: MainMenuProps) {
  const isPc = useIsPc();
  const activeMap = getMapById(selectedMapId);
  const shots = useMapScreenshots(selectedMapId);
  const [shotIdx, setShotIdx] = useState(0);
  const [switchPulse, setSwitchPulse] = useState(0);
  const [mapsLockedNotice, setMapsLockedNotice] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(preloadDynamicMapScreenshots, 150);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    setShotIdx(0);
    setSwitchPulse((p) => p + 1);
  }, [selectedMapId]);

  useEffect(() => {
    if (!mapsLocked) {
      setMapsLockedNotice(false);
    }
  }, [mapsLocked]);

  useEffect(() => {
    if (!mapsLockedNotice) return;
    const timer = window.setTimeout(() => {
      setMapsLockedNotice(false);
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [mapsLockedNotice]);

  useEffect(() => {
    if (shots.length <= 1) return;
    const timer = window.setInterval(() => {
      setShotIdx((prev) => (prev + 1) % shots.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [shots.length, selectedMapId]);

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between overflow-hidden select-none"
      style={{
        backgroundColor: '#1B2D58',
        paddingTop: isPc
          ? 'max(36px, var(--stage-safe-top, 0px))'
          : 'max(14px, var(--stage-safe-top, 0px))',
        paddingBottom: isPc
          ? 'max(36px, var(--stage-safe-bottom, 0px))'
          : 'max(14px, var(--stage-safe-bottom, 0px))',
        paddingLeft: isPc
          ? 'max(46px, var(--stage-safe-left, 0px))'
          : 'max(18px, var(--stage-safe-left, 0px))',
        paddingRight: isPc
          ? 'max(42px, var(--stage-safe-right, 0px))'
          : 'max(16px, var(--stage-safe-right, 0px))',
        touchAction: 'manipulation',
      }}
    >
      {/* Dynamic Immersive 2-Screenshot Cycling Backdrop of Active Map with Slow Zoom */}
      {shots.map((src, idx) => {
        const isActive = idx === shotIdx % shots.length;
        return (
          <img
            key={`${activeMap.id}-${idx}-${isActive ? shotIdx : 'idle'}`}
            src={src}
            alt=""
            aria-hidden="true"
            draggable={false}
            referrerPolicy="no-referrer"
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ease-in-out ${
              isActive ? 'animate-map-shot-zoom opacity-100' : 'opacity-0'
            }`}
            style={{
              filter: 'saturate(1.08) contrast(1.04)',
              willChange: 'transform, opacity',
            }}
          />
        );
      })}

      {/* Subtle Black Fade when switching maps */}
      {switchPulse > 0 && (
        <div
          key={switchPulse}
          aria-hidden="true"
          className="animate-subtle-black-fade pointer-events-none absolute inset-0 z-[1] bg-black"
        />
      )}

      {/* Left-Weighted Cartoon Sky Scrim for Crisp Readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2]"
        style={{
          background:
            'linear-gradient(100deg, rgba(14, 24, 54, 0.88) 0%, rgba(20, 34, 74, 0.64) 36%, rgba(30, 56, 114, 0.18) 72%, rgba(16, 28, 60, 0.38) 100%)',
        }}
      />

      {/* Subtle Cartoon Halftone Accent Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3] opacity-30"
        style={{
          backgroundImage: PURPLE_DOT_PATTERN,
          backgroundSize: '18px 18px',
          backgroundPosition: '0 0, 9px 9px',
          maskImage: 'linear-gradient(95deg, rgba(0,0,0,0.85) 0%, transparent 55%)',
          WebkitMaskImage:
            'linear-gradient(95deg, rgba(0,0,0,0.85) 0%, transparent 55%)',
        }}
      />

      {/* Top Row: Game Logo & Play/Maps/Creator Servers Buttons (Top-Left) + Subtle Online Count (Top-Right) */}
      <div className="relative z-10 flex w-full items-start justify-between gap-3">
        {/* Top-Left: Logo + 3D Play, Maps & Creator Servers Buttons */}
        <div className="flex flex-col items-start">
          <div className="animate-menu-descend-left">
            <img
              src={resolvePublicAssetUrl('assets/logo-heroes-pixel.png')}
              alt="Heroes Pixel"
              draggable={false}
              referrerPolicy="no-referrer"
              className="pointer-events-none h-auto select-none object-contain"
              style={{
                width: isPc
                  ? 'clamp(340px, 34vw, 520px)'
                  : 'clamp(225px, 29vw, 330px)',
                filter: 'drop-shadow(0 6px 14px rgba(6, 10, 24, 0.65))',
              }}
            />
          </div>

          <nav
            aria-label="Main Menu"
            className={`flex flex-col items-start ${isPc ? 'mt-7 gap-5' : 'mt-4 gap-3.5'}`}
          >
            {/* Play Button: Right Tilt + 3D Black Offset Layer */}
            <div
              className="animate-menu-descend-right relative inline-block"
              style={{ animationDelay: '95ms' }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[9px]"
                style={{
                  backgroundColor: '#0B0D18',
                  transform: isPc ? 'translate(7px, 8px)' : 'translate(5px, 6px)',
                }}
              />
              <button
                type="button"
                onClick={onPlay}
                className={`group relative z-10 flex items-center justify-between rounded-[9px] font-cartoon font-bold italic uppercase tracking-wider text-[#0B0D18] transition-transform duration-150 ease-out hover:translate-x-0.5 hover:-translate-y-0.5 active:translate-x-[3px] active:translate-y-[4px] focus:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer ${
                  isPc ? 'px-7 py-4.5' : 'px-4.5 py-2.5'
                }`}
                style={{
                  width: isPc
                    ? 'clamp(300px, 26vw, 410px)'
                    : 'clamp(206px, 27vw, 276px)',
                  backgroundColor: '#FFCC33',
                  backgroundImage: YELLOW_DOT_PATTERN,
                  backgroundSize: '10px 10px',
                  backgroundPosition: '0 0, 5px 5px',
                  border: '2.5px solid #0B0D18',
                  boxShadow:
                    'inset 0 -3px 0 #D99B00, inset 0 2px 0 rgba(255, 248, 205, 0.72)',
                  fontSize: isPc
                    ? 'clamp(22px, 2.1vw, 29px)'
                    : 'clamp(15px, 2vw, 18.5px)',
                }}
              >
                <span className={`flex items-center ${isPc ? 'gap-3.5' : 'gap-2.5'}`}>
                  <svg
                    width={isPc ? '26' : '17'}
                    height={isPc ? '26' : '17'}
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M7 5L19 12L7 19V5Z"
                      fill="#0B0D18"
                      stroke="#0B0D18"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>Play</span>
                </span>
                <svg
                  width={isPc ? '26' : '17'}
                  height={isPc ? '26' : '17'}
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="transition-transform duration-150 group-hover:translate-x-0.5"
                >
                  <path
                    d="M9 6L15 12L9 18"
                    stroke="#0B0D18"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>

            {/* Maps Button: Left Tilt + 3D Black Offset Layer (Gray + Street Caution Tape when locked) */}
            <div
              className="animate-menu-descend-left relative inline-block"
              style={{ animationDelay: '185ms' }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[9px]"
                style={{
                  backgroundColor: '#0B0D18',
                  transform: isPc ? 'translate(7px, 8px)' : 'translate(5px, 6px)',
                }}
              />
              <button
                type="button"
                aria-disabled={mapsLocked}
                onClick={() => {
                  if (mapsLocked) {
                    setMapsLockedNotice(true);
                    onBlockedMapsClick?.();
                    return;
                  }
                  onOpenMaps();
                }}
                className={`group relative z-10 flex items-center justify-between overflow-hidden rounded-[9px] font-cartoon font-bold italic uppercase tracking-wider transition-transform duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  mapsLocked
                    ? 'text-slate-300 cursor-not-allowed active:translate-x-[1px] active:translate-y-[1px]'
                    : 'text-white hover:translate-x-0.5 hover:-translate-y-0.5 active:translate-x-[3px] active:translate-y-[4px] cursor-pointer'
                } ${isPc ? 'px-7 py-4.5' : 'px-4.5 py-2.5'}`}
                style={{
                  width: isPc
                    ? 'clamp(300px, 26vw, 410px)'
                    : 'clamp(206px, 27vw, 276px)',
                  backgroundColor: mapsLocked ? '#4B5563' : '#353875',
                  backgroundImage: mapsLocked ? 'none' : PURPLE_DOT_PATTERN,
                  backgroundSize: '10px 10px',
                  backgroundPosition: '0 0, 5px 5px',
                  border: '2.5px solid #0B0D18',
                  boxShadow: mapsLocked
                    ? 'inset 0 -3px 0 #374151, inset 0 2px 0 rgba(255, 255, 255, 0.16)'
                    : 'inset 0 -3px 0 #1F214C, inset 0 2px 0 rgba(185, 192, 250, 0.36)',
                  fontSize: isPc
                    ? 'clamp(21px, 2vw, 28px)'
                    : 'clamp(14.5px, 1.9vw, 18px)',
                  textShadow: '0 1.5px 0 #0B0D18',
                }}
              >
                {mapsLocked && (
                  <>
                    {/* Diagonal Yellow/Black Street Barricade Tape */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[-10%] right-[-10%] top-1/2 -translate-y-1/2 -rotate-[5deg] opacity-95"
                      style={{
                        height: isPc ? '14px' : '10px',
                        backgroundImage: STREET_CAUTION_TAPE,
                        borderTop: '2px solid #0B0D18',
                        borderBottom: '2px solid #0B0D18',
                        boxShadow: '0 2px 5px rgba(0, 0, 0, 0.55)',
                      }}
                    />
                  </>
                )}
                <span className={`relative z-10 flex items-center ${isPc ? 'gap-3.5' : 'gap-2.5'}`}>
                  <svg
                    width={isPc ? '26' : '17'}
                    height={isPc ? '26' : '17'}
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3.5 6.5L9 4L15 6.5L20.5 4V17.5L15 20L9 17.5L3.5 20V6.5Z"
                      stroke={mapsLocked ? '#CBD5E1' : '#FFD147'}
                      strokeWidth="2.1"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M9 4V17.5M15 6.5V20"
                      stroke={mapsLocked ? '#CBD5E1' : '#FFD147'}
                      strokeWidth="1.8"
                    />
                  </svg>
                  <span>Maps</span>
                </span>
                {mapsLocked ? (
                  <span
                    className="relative z-10 flex items-center justify-center rounded-[6px] px-1.5 py-0.5"
                    style={{
                      backgroundColor: '#FACC15',
                      border: '2px solid #0B0D18',
                      boxShadow: '1.5px 2px 0 #0B0D18',
                    }}
                  >
                    <svg
                      width={isPc ? '18' : '13'}
                      height={isPc ? '18' : '13'}
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <rect
                        x="5"
                        y="11"
                        width="14"
                        height="10"
                        rx="2"
                        fill="#0B0D18"
                      />
                      <path
                        d="M8 11V7.5C8 5.3 9.8 3.5 12 3.5C14.2 3.5 16 5.3 16 7.5V11"
                        stroke="#0B0D18"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                ) : (
                  <svg
                    width={isPc ? '26' : '17'}
                    height={isPc ? '26' : '17'}
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                    className="relative z-10 transition-transform duration-150 group-hover:translate-x-0.5"
                  >
                    <path
                      d="M9 6L15 12L9 18"
                      stroke="#FFD147"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
            </div>

            {/* Creator Servers Button: Below MAPS with Right Tilt + 3D Black Offset Layer */}
            <div
              className="animate-menu-descend-right relative inline-block"
              style={{ animationDelay: '265ms' }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[9px]"
                style={{
                  backgroundColor: '#0B0D18',
                  transform: isPc ? 'translate(7px, 8px)' : 'translate(5px, 6px)',
                }}
              />
              <button
                type="button"
                onClick={onOpenCreatorServers}
                className={`group relative z-10 flex items-center justify-between rounded-[9px] font-cartoon font-bold italic uppercase tracking-wider text-white transition-transform duration-150 ease-out hover:translate-x-0.5 hover:-translate-y-0.5 active:translate-x-[3px] active:translate-y-[4px] focus:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer ${
                  isPc ? 'px-7 py-4' : 'px-4.5 py-2.5'
                }`}
                style={{
                  width: isPc
                    ? 'clamp(300px, 26vw, 410px)'
                    : 'clamp(206px, 27vw, 276px)',
                  backgroundColor: '#1E7A8C',
                  backgroundImage: PURPLE_DOT_PATTERN,
                  backgroundSize: '10px 10px',
                  backgroundPosition: '0 0, 5px 5px',
                  border: '2.5px solid #0B0D18',
                  boxShadow:
                    'inset 0 -3px 0 #114D59, inset 0 2px 0 rgba(168, 240, 255, 0.42)',
                  fontSize: isPc
                    ? 'clamp(19px, 1.75vw, 25px)'
                    : 'clamp(13px, 1.7vw, 16.5px)',
                  textShadow: '0 1.5px 0 #0B0D18',
                }}
              >
                <span className={`flex items-center ${isPc ? 'gap-3.5' : 'gap-2.5'}`}>
                  <svg
                    width={isPc ? '24' : '16'}
                    height={isPc ? '24' : '16'}
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      cx="9"
                      cy="8.5"
                      r="3.2"
                      stroke="#FFD147"
                      strokeWidth="2.1"
                    />
                    <path
                      d="M3.5 18.5C3.5 15.6 6 13.8 9 13.8C12 13.8 14.5 15.6 14.5 18.5"
                      stroke="#FFD147"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="16.5"
                      cy="9.5"
                      r="2.4"
                      stroke="#FFFFFF"
                      strokeWidth="1.9"
                    />
                    <path
                      d="M15.5 14.2C18 14.4 20.5 16 20.5 18.5"
                      stroke="#FFFFFF"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>Servers</span>
                </span>
                <svg
                  width={isPc ? '24' : '16'}
                  height={isPc ? '24' : '16'}
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="transition-transform duration-150 group-hover:translate-x-0.5"
                >
                  <path
                    d="M9 6L15 12L9 18"
                    stroke="#FFD147"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </nav>
        </div>

        {/* Top-Right: Subtle Global Online Players Indicator */}
        <div
          aria-label="Players online"
          className={`pointer-events-none flex shrink-0 items-center gap-1.5 rounded-[7px] font-cartoon font-semibold tracking-wide select-none ${
            isPc ? 'px-2.5 py-1 text-[12px]' : 'px-2 py-0.5 text-[10px]'
          }`}
          style={{
            backgroundColor: 'rgba(11, 18, 38, 0.34)',
            border: '1px solid rgba(226, 232, 240, 0.14)',
            color: 'rgba(226, 232, 240, 0.78)',
            textShadow: '0 1px 2px rgba(6, 10, 24, 0.75)',
          }}
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{
              backgroundColor: onlineCount !== null ? '#34D399' : '#94A3B8',
              boxShadow:
                onlineCount !== null ? '0 0 6px rgba(52, 211, 153, 0.65)' : 'none',
            }}
          />
          <span className="tabular-nums">
            {onlineCount !== null ? `${onlineCount} online` : '...'}
          </span>
        </div>
      </div>

      {/* Blocked Maps Warning Notice */}
      {mapsLockedNotice && (
        <div
          role="alert"
          aria-live="assertive"
          className={`pointer-events-none fixed left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-[9px] font-cartoon font-bold uppercase tracking-wide text-[#0B0D18] animate-cartoon-pop-in ${
            isPc ? 'bottom-8 px-5 py-2.5 text-[14px]' : 'bottom-4 px-3.5 py-1.5 text-[11.5px]'
          }`}
          style={{
            backgroundColor: '#FACC15',
            border: '2.5px solid #0B0D18',
            boxShadow: '4px 5px 0 #0B0D18',
          }}
        >
          <svg
            width={isPc ? '20' : '16'}
            height={isPc ? '20' : '16'}
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M12 3L2.5 20H21.5L12 3Z"
              fill="#FFFFFF"
              stroke="#0B0D18"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <path
              d="M12 9.5V14"
              stroke="#0B0D18"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="12" cy="17" r="1.2" fill="#0B0D18" />
          </svg>
          <span>Map selection is locked on this official server! Cannot enter.</span>
        </div>
      )}

      {/* Bottom Row: Subtle Semi-Invisible Light-Gray Status Text (Bottom-Right) */}
      <div className="pointer-events-none relative z-10 flex w-full items-end justify-end">
        <span
          className="font-cartoon font-semibold tracking-wide select-none"
          style={{
            color: 'rgba(226, 232, 240, 0.36)',
            fontSize: isPc ? '13px' : '10.5px',
          }}
        >
          {serverOwnerName
            ? `In Server • ${serverOwnerName}`
            : 'Heroes Pixel'}
        </span>
      </div>
    </div>
  );
});

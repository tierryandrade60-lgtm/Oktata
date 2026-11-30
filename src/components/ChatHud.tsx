/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { NpcHudSnapshot } from '../game/npcSystem';
import { useIsPc } from '../utils/platform';

export interface ChatMessageItem {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  scope?: 'room' | 'global';
  timestampMs: number;
  showBubble?: boolean;
}

export interface SpeechBubbleItem {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface ChatHudHandle {
  addBubble: (msg: ChatMessageItem) => void;
  openChat: () => void;
}

interface ChatHudProps {
  visible: boolean;
  forcedLandscape?: boolean;
  selfPlayerId: string | null;
  roomMessages: ChatMessageItem[];
  globalMessages: ChatMessageItem[];
  unreadCount: number;
  onOpenChange?: (open: boolean) => void;
  onMarkRead: () => void;
  onSendMessage: (text: string, scope: 'room' | 'global') => void;
}

const PURPLE_DOT_PATTERN =
  'radial-gradient(circle, rgba(142, 145, 218, 0.28) 1.45px, transparent 1.55px), radial-gradient(circle, rgba(142, 145, 218, 0.28) 1.45px, transparent 1.55px)';

const PLAYER_NAME_COLORS = [
  '#FFD147',
  '#3CC6B8',
  '#60A5FA',
  '#F472B6',
  '#34D399',
  '#A78BFA',
  '#FB923C',
];

function getPlayerColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PLAYER_NAME_COLORS[Math.abs(hash) % PLAYER_NAME_COLORS.length];
}

interface VisualViewportMetrics {
  width: number;
  height: number;
  offsetTop: number;
}

function readVisualViewport(): VisualViewportMetrics {
  if (typeof window === 'undefined') {
    return { width: 800, height: 600, offsetTop: 0 };
  }
  const vv = window.visualViewport;
  return {
    width: vv?.width ?? window.innerWidth,
    height: vv?.height ?? window.innerHeight,
    offsetTop: vv?.offsetTop ?? 0,
  };
}

/**
 * Roblox-inspired semi-transparent compact chat system with Chat / Global tabs and instant frame-synced speech bubbles.
 */
export const ChatHud = memo(
  forwardRef<ChatHudHandle, ChatHudProps>(function ChatHud(
    {
      visible,
      forcedLandscape = false,
      selfPlayerId,
      roomMessages,
      globalMessages,
      unreadCount,
      onOpenChange,
      onMarkRead,
      onSendMessage,
    },
    ref,
  ) {
    const isPc = useIsPc();
    const [isOpen, setIsOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'room' | 'global'>('room');
    const [inputVal, setInputVal] = useState('');
    const [isInputFocused, setIsInputFocused] = useState(false);
    const [vvMetrics, setVvMetrics] = useState<VisualViewportMetrics>(() =>
      readVisualViewport(),
    );

    const visibleRef = useRef(visible);
    visibleRef.current = visible;

    const [bubbles, setBubbles] = useState<SpeechBubbleItem[]>([]);
    const bubblesRef = useRef<SpeechBubbleItem[]>([]);
    bubblesRef.current = bubbles;

    const bubbleNodeRefs = useRef<Record<string, HTMLDivElement | null>>({});

    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const setChatOpen = (next: boolean) => {
      setIsOpen(next);
      onOpenChange?.(next);
      if (next) {
        setActiveTab('room');
        onMarkRead();
      } else {
        inputRef.current?.blur();
        setIsInputFocused(false);
      }
    };

    useEffect(() => {
      if (!visible) {
        setIsOpen(false);
        setIsInputFocused(false);
        inputRef.current?.blur();
        onOpenChange?.(false);
        for (const node of Object.values(bubbleNodeRefs.current)) {
          if (node) node.style.display = 'none';
        }
      }
    }, [visible, onOpenChange]);

    useImperativeHandle(ref, () => ({
      addBubble(msg: ChatMessageItem) {
        if (msg.showBubble === false) {
          return;
        }
        const now = Date.now();
        const bubbleId = `bubble_${msg.id}`;
        const bubble: SpeechBubbleItem = {
          id: bubbleId,
          playerId: msg.playerId,
          playerName: msg.playerName,
          text: msg.text,
          createdAtMs: now,
          expiresAtMs: now + 5000,
        };

        setBubbles((prev) => {
          const active = prev.filter((b) => b.expiresAtMs > now);
          if (active.some((b) => b.id === bubbleId)) {
            return prev;
          }
          const playerBubbles = active.filter((b) => b.playerId === msg.playerId);
          const otherBubbles = active.filter((b) => b.playerId !== msg.playerId);

          if (playerBubbles.length >= 2) {
            playerBubbles.shift();
          }

          const next = [...otherBubbles, ...playerBubbles, bubble];
          bubblesRef.current = next;
          return next;
        });
      },
      openChat() {
        setChatOpen(true);
      },
    }));

    // Track mobile visualViewport so the chat drawer fits cleanly above the soft keyboard
    useEffect(() => {
      const updateVv = () => {
        setVvMetrics(readVisualViewport());
      };
      updateVv();
      const vv = window.visualViewport;
      vv?.addEventListener('resize', updateVv);
      vv?.addEventListener('scroll', updateVv);
      window.addEventListener('resize', updateVv);
      return () => {
        vv?.removeEventListener('resize', updateVv);
        vv?.removeEventListener('scroll', updateVv);
        window.removeEventListener('resize', updateVv);
      };
    }, []);

    const activeMessages = activeTab === 'global' ? globalMessages : roomMessages;

    useEffect(() => {
      if (isOpen && visible && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
    }, [activeMessages, isOpen, activeTab, visible]);

    // Cleanup expired bubbles every 250ms
    useEffect(() => {
      const interval = setInterval(() => {
        const now = Date.now();
        const active = bubblesRef.current.filter((b) => b.expiresAtMs > now);
        if (active.length !== bubblesRef.current.length) {
          bubblesRef.current = active;
          setBubbles([...active]);
        }
      }, 250);
      return () => clearInterval(interval);
    }, []);

    // Synchronous per-frame update for zero-lag character head tracking
    const updateSnapshots = (snapshots: NpcHudSnapshot[]) => {
      const currentBubbles = bubblesRef.current;
      if (!visibleRef.current) {
        for (const b of currentBubbles) {
          const node = bubbleNodeRefs.current[b.id];
          if (node) node.style.display = 'none';
        }
        return;
      }

      const now = Date.now();
      for (const b of currentBubbles) {
        const node = bubbleNodeRefs.current[b.id];
        if (!node) continue;
        if (b.expiresAtMs <= now) {
          node.style.display = 'none';
          continue;
        }

        const remoteTargetId = `rp:${b.playerId}`;
        const snap = snapshots.find(
          (s) => s.id === b.playerId || s.id === remoteTargetId,
        );
        if (!snap || !snap.visible) {
          node.style.display = 'none';
          continue;
        }

        const playerBubbles = currentBubbles.filter(
          (item) => item.playerId === b.playerId && item.expiresAtMs > now,
        );
        const bubbleIdx = playerBubbles.findIndex((item) => item.id === b.id);
        const stackOffset = bubbleIdx >= 0 ? bubbleIdx * 38 : 0;

        const baseOffset = snap.id.startsWith('rp:') ? 52 : 40;
        const left = snap.screenX;
        const top = snap.screenY - baseOffset - stackOffset;

        node.style.display = 'flex';
        node.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    };

    useEffect(() => {
      (window as unknown as Record<string, unknown>).__updateChatHudSnapshots = updateSnapshots;
      return () => {
        delete (window as unknown as Record<string, unknown>).__updateChatHudSnapshots;
      };
    }, []);

    const handleSend = (e: React.FormEvent) => {
      e.preventDefault();
      const text = inputVal.trim();
      if (!text) return;
      onSendMessage(text, activeTab);
      setInputVal('');
      inputRef.current?.blur();
      setIsInputFocused(false);
    };

    if (!visible) {
      return null;
    }

    const keyboardOpen =
      !isPc &&
      (isInputFocused ||
        (typeof window !== 'undefined' &&
          vvMetrics.height < window.innerHeight * 0.84));

    const drawerStyle: React.CSSProperties = isPc
      ? {
          top: 'calc(max(20px, var(--stage-safe-top, 0px)) + 12px)',
          left: 'calc(max(24px, var(--stage-safe-left, 0px)) + 60px)',
          width: '320px',
          maxWidth: '340px',
          height: '270px',
        }
      : keyboardOpen
        ? forcedLandscape
          ? {
              top: '8px',
              left: '8px',
              width: `${Math.min(330, Math.max(200, Math.floor(vvMetrics.height - 16)))}px`,
              maxWidth: '340px',
              height: `${Math.min(220, Math.max(114, Math.floor(vvMetrics.width - 16)))}px`,
            }
          : {
              top: `${Math.max(4, Math.round(vvMetrics.offsetTop + 4))}px`,
              left: '8px',
              width: `${Math.min(340, Math.max(220, Math.floor(vvMetrics.width - 16)))}px`,
              maxWidth: '340px',
              height: `${Math.min(224, Math.max(108, Math.floor(vvMetrics.height - 8)))}px`,
            }
        : {
            top: 'max(44px, var(--stage-safe-top, 0px))',
            left: 'max(10px, var(--stage-safe-left, 0px))',
            width: 'calc(100% - 20px)',
            maxWidth: '340px',
            height: '230px',
          };

    return (
      <>
        {/* Floating Roblox-style Chat Toggle Button */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setChatOpen(!isOpen)}
          aria-label="Abrir Chat"
          className="pointer-events-auto fixed z-30 flex items-center justify-center rounded-[8px] transition-transform hover:scale-105 active:scale-95 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white select-none"
          style={{
            top: isPc
              ? 'calc(max(20px, var(--stage-safe-top, 0px)) + 148px)'
              : 'calc(max(6px, var(--stage-safe-top, 0px)) + 66px)',
            left: isPc
              ? 'max(24px, var(--stage-safe-left, 0px))'
              : 'max(10px, var(--stage-safe-left, 0px))',
            width: isPc ? '48px' : '36px',
            height: isPc ? '48px' : '36px',
            backgroundColor: 'rgba(30, 34, 79, 0.9)',
            backgroundImage: PURPLE_DOT_PATTERN,
            backgroundSize: '10px 10px',
            backgroundPosition: '0 0, 5px 5px',
            border: '2.5px solid #0B0D18',
            boxShadow:
              '2px 3px 0 rgba(8, 10, 18, 0.85), inset 0 0 0 1.5px rgba(255, 215, 75, 0.3)',
          }}
        >
          <MessageSquare
            size={isPc ? 22 : 17}
            className="text-[#FFD147] drop-shadow-[0_1.5px_0_#0B0D18]"
          />
          {unreadCount > 0 && (
            <span
              className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#E5283B] px-1 font-cartoon font-extrabold text-[10px] text-white shadow-md animate-bounce"
              style={{ border: '2px solid #0B0D18' }}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {/* Compact Semi-Transparent Chat Drawer / Panel */}
        {isOpen && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto fixed z-40 flex flex-col overflow-hidden rounded-[12px] shadow-2xl animate-cartoon-pop-in select-none"
            style={{
              ...drawerStyle,
              backgroundColor: 'rgba(18, 20, 43, 0.86)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              backgroundImage: PURPLE_DOT_PATTERN,
              backgroundSize: '10px 10px',
              backgroundPosition: '0 0, 5px 5px',
              border: '2.5px solid #0B0D18',
              boxShadow: '3px 5px 0 rgba(8, 10, 18, 0.9)',
            }}
          >
            {/* Header with Tabs ("Chat" & "Global") */}
            <div
              className={`shrink-0 flex items-center justify-between ${
                keyboardOpen ? 'px-2.5 py-1.5' : 'px-3 py-2'
              }`}
              style={{
                backgroundColor: 'rgba(30, 34, 79, 0.88)',
                borderBottom: '2px solid #0B0D18',
              }}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('room')}
                  className={`rounded-[5px] px-2.5 py-1 font-cartoon font-extrabold italic uppercase tracking-wide text-[11.5px] transition-transform active:scale-95 cursor-pointer ${
                    activeTab === 'room'
                      ? 'bg-[#FFD147] text-[#0B0D18] shadow-sm'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  style={{
                    border: '1.5px solid #0B0D18',
                  }}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('global')}
                  className={`rounded-[5px] px-2.5 py-1 font-cartoon font-extrabold italic uppercase tracking-wide text-[11.5px] transition-transform active:scale-95 cursor-pointer ${
                    activeTab === 'global'
                      ? 'bg-[#3CC6B8] text-[#0B0D18] shadow-sm'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  style={{
                    border: '1.5px solid #0B0D18',
                  }}
                >
                  Global
                </button>
              </div>

              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-[#E5283B] text-white transition-transform active:scale-95 cursor-pointer"
                style={{
                  border: '1.5px solid #0B0D18',
                  boxShadow: '1px 1.5px 0 rgba(8, 10, 18, 0.9)',
                }}
                aria-label="Fechar Chat"
              >
                <X size={14} strokeWidth={2.5} />
              </button>
            </div>

            {/* Messages Scroll Area */}
            <div
              ref={scrollContainerRef}
              className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5 font-cartoon text-[12px]"
            >
              {activeMessages.length === 0 ? (
                <div className="flex h-full items-center justify-center text-white/55 italic font-medium text-center px-3">
                  {activeTab === 'global'
                    ? 'Sem mensagens globais.'
                    : 'Sem mensagens na sala.'}{' '}
                  Digite algo abaixo!
                </div>
              ) : (
                activeMessages.map((m) => {
                  const isSelf = m.playerId === selfPlayerId;
                  const nameColor = getPlayerColor(m.playerId);
                  return (
                    <div
                      key={m.id}
                      className="flex flex-col rounded-[6px] p-1.5"
                      style={{
                        backgroundColor: isSelf
                          ? 'rgba(45, 47, 91, 0.7)'
                          : 'rgba(20, 22, 45, 0.75)',
                        border: '1px solid rgba(11, 13, 24, 0.7)',
                      }}
                    >
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span
                          className="font-extrabold tracking-wide uppercase text-[11px]"
                          style={{ color: nameColor }}
                        >
                          {m.playerName}
                        </span>
                        {isSelf && (
                          <span className="rounded bg-[#FFD147]/20 px-1 py-0.1 text-[8.5px] font-extrabold text-[#FFD147] border border-[#FFD147]/40">
                            Você
                          </span>
                        )}
                      </div>
                      <span className="text-white font-medium break-words leading-tight">
                        {m.text}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Input Footer */}
            <form
              onSubmit={handleSend}
              className={`shrink-0 flex items-center gap-1.5 ${
                keyboardOpen ? 'p-1.5' : 'p-2'
              }`}
              style={{
                backgroundColor: 'rgba(24, 26, 56, 0.92)',
                borderTop: '2px solid #0B0D18',
              }}
            >
              <input
                ref={inputRef}
                type="text"
                enterKeyHint="send"
                value={inputVal}
                onFocus={() => setIsInputFocused(true)}
                onBlur={() => setIsInputFocused(false)}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder={
                  activeTab === 'global'
                    ? 'Conversar no Global...'
                    : 'Conversar na Sala...'
                }
                maxLength={160}
                className={`flex-1 min-w-0 rounded-[6px] px-2.5 font-cartoon font-medium text-white placeholder-white/40 outline-none ${
                  isPc ? 'py-1.5 text-[12px]' : 'py-1 text-[16px] leading-tight'
                }`}
                style={{
                  backgroundColor: 'rgba(15, 17, 38, 0.9)',
                  border: '1.5px solid #0B0D18',
                  boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.5)',
                }}
              />
              <button
                type="submit"
                aria-label="Enviar"
                className="shrink-0 flex items-center justify-center rounded-[6px] bg-[#3CC6B8] px-3 py-1.5 font-cartoon font-extrabold italic uppercase text-[#0B0D18] transition-transform active:scale-95 cursor-pointer"
                style={{
                  border: '1.5px solid #0B0D18',
                  boxShadow: '1px 1.5px 0 rgba(8, 10, 18, 0.9)',
                }}
              >
                <Send size={13} strokeWidth={2.6} />
              </button>
            </form>
          </div>
        )}

        {/* Floating Speech Bubbles Overlay (Zero-lag imperatively updated DOM elements) */}
        {bubbles.map((b) => (
          <div
            key={b.id}
            ref={(el) => {
              bubbleNodeRefs.current[b.id] = el;
            }}
            className="pointer-events-none fixed left-0 top-0 z-[35] flex flex-col items-center select-none"
            style={{
              display: 'none',
              willChange: 'transform',
            }}
          >
            {/* Bubble Box (Text Only, Roblox Style) */}
            <div
              className="relative max-w-[200px] rounded-[10px] px-2.5 py-1 font-cartoon text-[12px] font-extrabold text-[#0B0D18] shadow-xl"
              style={{
                backgroundColor: '#FFFFFF',
                border: '2px solid #0B0D18',
                boxShadow: '1.5px 2.5px 0 rgba(8, 10, 18, 0.82)',
                wordBreak: 'break-word',
                textAlign: 'center',
              }}
            >
              <span className="leading-tight block">{b.text}</span>

              {/* Speech Bubble Arrow Triangle */}
              <div
                className="absolute left-1/2 -bottom-2 -translate-x-1/2 w-0 h-0"
                style={{
                  borderLeft: '5px solid transparent',
                  borderRight: '5px solid transparent',
                  borderTop: '6px solid #0B0D18',
                }}
              />
              <div
                className="absolute left-1/2 -bottom-[4px] -translate-x-1/2 w-0 h-0"
                style={{
                  borderLeft: '4px solid transparent',
                  borderRight: '4px solid transparent',
                  borderTop: '5px solid #FFFFFF',
                }}
              />
            </div>
          </div>
        ))}
      </>
    );
  }),
);

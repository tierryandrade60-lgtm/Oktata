import { memo, useState } from 'react';
import type { RoomSnapshot } from '../game/multiplayerTypes';
import { useIsPc, copyTextToClipboard } from '../utils/platform';

const PURPLE_DOT_PATTERN =
  'radial-gradient(circle, rgba(142, 145, 218, 0.34) 1.45px, transparent 1.55px), radial-gradient(circle, rgba(142, 145, 218, 0.34) 1.45px, transparent 1.55px)';

interface MatchWaitingLobbyProps {
  room: RoomSnapshot;
  selfPlayerId: string | null;
  onLeave: () => void;
}

function getModeTitle(room: RoomSnapshot): string {
  const mode = room.mode ?? room.match?.mode ?? 'classic';
  const teamSize = room.teamSize ?? room.match?.teamSize ?? 2;
  if (mode === 'duel-1v1') return 'Duel (1v1)';
  if (mode === 'team-battle') return `Team Battle (${teamSize}v${teamSize})`;
  if (mode === 'ffa') return 'Free For All (FFA)';
  return 'Classic';
}

export const MatchWaitingLobby = memo(function MatchWaitingLobby({
  room,
  selfPlayerId,
  onLeave,
}: MatchWaitingLobbyProps) {
  const isPc = useIsPc();
  const [copied, setCopied] = useState(false);

  const joinedCount = room.players.length;
  const neededCount = Math.max(0, room.maxPlayers - joinedCount);
  const mode = room.mode ?? room.match?.mode ?? 'classic';
  const isTeamMode = mode === 'duel-1v1' || mode === 'team-battle';

  const handleCopyCode = () => {
    void copyTextToClipboard(room.code).then((ok) => {
      setCopied(ok);
      if (ok) {
        window.setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col items-center justify-center overflow-y-auto select-none p-4"
      style={{
        background:
          'radial-gradient(circle at 45% 42%, #7BC1FF 0%, #4281D6 56%, #23437D 100%)',
        touchAction: 'manipulation',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.45) 0, rgba(255,255,255,0.45) 140px, transparent 141px), radial-gradient(circle at 50% 50%, rgba(255,255,255,0.25) 0, rgba(255,255,255,0.25) 265px, transparent 266px)',
        }}
      />

      <div
        className={`relative z-10 flex w-full max-h-[92vh] overflow-y-auto flex-col rounded-[16px] animate-cartoon-pop-in ${
          isPc ? 'gap-4 p-6' : 'gap-2.5 p-3.5'
        }`}
        style={{
          maxWidth: isPc ? '620px' : '460px',
          backgroundColor: '#232856',
          backgroundImage: PURPLE_DOT_PATTERN,
          backgroundSize: '12px 12px',
          backgroundPosition: '0 0, 6px 6px',
          border: '3px solid #0B0D18',
          boxShadow: '7px 8px 0 #0B0D18, inset 0 2px 0 rgba(190, 198, 255, 0.28)',
        }}
      >
        {/* Header: Mode & Visibility */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span
              className={`rounded-[7px] font-cartoon font-extrabold italic uppercase tracking-wide text-[#0B0D18] ${
                isPc ? 'px-3 py-1 text-[13px]' : 'px-2.5 py-0.5 text-[11px]'
              }`}
              style={{
                backgroundColor: '#FFCC33',
                border: '2px solid #0B0D18',
                boxShadow: '1.5px 2px 0 #0B0D18',
              }}
            >
              {getModeTitle(room)}
            </span>
            <span
              className={`rounded-[7px] font-cartoon font-bold uppercase tracking-wide ${
                room.isPrivate ? 'bg-amber-700/80 text-amber-200' : 'bg-emerald-800/80 text-emerald-200'
              } ${isPc ? 'px-2.5 py-1 text-[12px]' : 'px-2 py-0.5 text-[10.5px]'}`}
              style={{ border: '2px solid #0B0D18' }}
            >
              {room.isPrivate ? 'Private' : 'Public'}
            </span>
          </div>

          <span
            className={`font-cartoon font-extrabold tabular-nums text-white ${
              isPc ? 'text-[14px]' : 'text-[12px]'
            }`}
            style={{ textShadow: '0 1.5px 0 #0B0D18' }}
          >
            {joinedCount} / {room.maxPlayers} Players
          </span>
        </div>

        {/* Waiting Status Banner */}
        <div
          className={`flex flex-col items-center justify-center gap-1 rounded-[12px] text-center ${
            isPc ? 'px-4 py-4' : 'px-3 py-2.5'
          }`}
          style={{
            backgroundColor: '#15193B',
            border: '2.5px solid #0B0D18',
            boxShadow: 'inset 0 3px 0 rgba(0, 0, 0, 0.45)',
          }}
        >
          <div className="flex items-center gap-2">
            <span
              className={`inline-block rounded-full ${
                isPc ? 'h-3 w-3' : 'h-2.5 w-2.5'
              } ${neededCount > 0 ? 'animate-pulse bg-[#FFD147]' : 'bg-emerald-400'}`}
            />
            <h1
              className={`font-cartoon font-extrabold italic uppercase tracking-wider text-white ${
                isPc ? 'text-[26px]' : 'text-[16.5px]'
              }`}
              style={{
                WebkitTextStroke: '2.5px #0B0D18',
                paintOrder: 'stroke fill',
                textShadow: '0 2px 0 #0B0D18',
              }}
            >
              {neededCount > 0 ? 'Waiting for Players...' : 'Match Ready!'}
            </h1>
          </div>

          <p className={`font-cartoon font-bold text-slate-200 ${isPc ? 'text-[13.5px]' : 'text-[11.5px]'}`}>
            {neededCount > 0
              ? `${neededCount} more ${neededCount === 1 ? 'player' : 'players'} needed to start character selection`
              : 'Launching Character Selection...'}
          </p>
        </div>

        {/* Join Code Box */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] ${
            isPc ? 'px-4 py-3' : 'px-3 py-2'
          }`}
          style={{
            backgroundColor: '#1A1F47',
            border: '2px solid #0B0D18',
          }}
        >
          <div className="flex flex-col">
            <span className={`font-cartoon font-bold uppercase tracking-wider text-slate-300 ${isPc ? 'text-[11px]' : 'text-[9.5px]'}`}>
              Match Join Code
            </span>
            <span
              className={`font-cartoon font-extrabold tracking-[0.26em] text-[#FFD147] ${
                isPc ? 'text-[24px]' : 'text-[18.5px]'
              }`}
              style={{ textShadow: '0 2px 0 #0B0D18' }}
            >
              {room.code}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className={`cursor-pointer rounded-[8px] font-cartoon font-extrabold italic uppercase tracking-wide text-[#0B0D18] transition-transform active:scale-95 ${
              isPc ? 'px-4 py-2 text-[13px]' : 'px-3 py-1.5 text-[11.5px]'
            }`}
            style={{
              backgroundColor: copied ? '#4ADE80' : '#FFCC33',
              border: '2px solid #0B0D18',
              boxShadow: '2px 2.5px 0 #0B0D18',
            }}
          >
            {copied ? 'Copied!' : 'Copy Code'}
          </button>
        </div>

        {/* Player Roster Slots */}
        <div className={`grid grid-cols-2 ${isPc ? 'gap-2' : 'gap-1.5'}`}>
          {Array.from({ length: room.maxPlayers }, (_, idx) => {
            const player = room.players[idx];
            if (!player) {
              return (
                <div
                  key={`empty-${idx}`}
                  className={`flex items-center justify-between rounded-[8px] opacity-65 ${
                    isPc ? 'px-3 py-2' : 'px-2.5 py-1.5'
                  }`}
                  style={{
                    backgroundColor: '#121633',
                    border: '2px dashed rgba(148, 163, 184, 0.4)',
                  }}
                >
                  <span className={`font-cartoon font-bold uppercase tracking-wide text-slate-400 ${isPc ? 'text-[12px]' : 'text-[10px]'}`}>
                    Waiting for player...
                  </span>
                </div>
              );
            }

            const isSelf = selfPlayerId === player.playerId;
            const teamTag = isTeamMode
              ? player.team === 'B'
                ? 'Team 2'
                : 'Team 1'
              : `#${idx + 1}`;

            return (
              <div
                key={player.playerId}
                className={`flex items-center justify-between gap-1.5 rounded-[8px] ${
                  isPc ? 'px-3 py-2' : 'px-2.5 py-1.5'
                }`}
                style={{
                  backgroundColor: isSelf ? '#223A78' : '#181D42',
                  border: isSelf ? '2px solid #60A5FA' : '2px solid #0B0D18',
                }}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={`truncate font-cartoon font-bold text-white ${isPc ? 'text-[13.5px]' : 'text-[11.5px]'}`}>
                    {player.name}
                  </span>
                  {player.isOwner && (
                    <span className="shrink-0 rounded bg-[#FFD147] px-1.5 py-0.5 font-cartoon text-[9px] font-extrabold uppercase text-[#0B0D18]">
                      Host
                    </span>
                  )}
                </div>
                <span className={`shrink-0 font-cartoon font-bold uppercase text-slate-300 ${isPc ? 'text-[11px]' : 'text-[9.5px]'}`}>
                  {teamTag}
                </span>
              </div>
            );
          })}
        </div>

        {/* Leave Button */}
        <div className="flex justify-center pt-0.5">
          <button
            type="button"
            onClick={onLeave}
            className={`cursor-pointer rounded-[9px] font-cartoon font-bold italic uppercase tracking-wider text-white transition-transform hover:-translate-y-0.5 active:translate-y-0.5 ${
              isPc ? 'px-6 py-2.5 text-[14.5px]' : 'px-5 py-1.5 text-[12.5px]'
            }`}
            style={{
              backgroundColor: '#991B2C',
              border: '2.5px solid #0B0D18',
              boxShadow: 'inset 0 -2px 0 #5C0F19, 2px 3px 0 #0B0D18',
              textShadow: '0 1px 0 #0B0D18',
            }}
          >
            Leave Lobby
          </button>
        </div>
      </div>
    </div>
  );
});

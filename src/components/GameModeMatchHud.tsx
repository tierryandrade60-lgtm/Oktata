import { memo, useMemo } from 'react';
import { getCharacterPortraitUrl } from '../game/characterPortrait';
import { CharacterDefinition, resolveCharacterWithSkin } from '../game/characters';
import type { MatchEndedEvent, RoomSnapshot } from '../game/multiplayerTypes';
import { useIsPc } from '../utils/platform';

const PURPLE_DOT_PATTERN =
  'radial-gradient(circle, rgba(142, 145, 218, 0.34) 1.45px, transparent 1.55px), radial-gradient(circle, rgba(142, 145, 218, 0.34) 1.45px, transparent 1.55px)';

interface GameModeMatchHudProps {
  room: RoomSnapshot;
  selfPlayerId: string | null;
  selectedCharacter: CharacterDefinition;
  selectedSkinId: string | null;
  playerDisplayName: string;
  matchEnded: MatchEndedEvent | null;
  hideActiveHud?: boolean;
  onExitMatch: () => void;
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const GameModeMatchHud = memo(function GameModeMatchHud({
  room,
  selfPlayerId,
  selectedCharacter,
  selectedSkinId,
  playerDisplayName,
  matchEnded,
  hideActiveHud = false,
  onExitMatch,
}: GameModeMatchHudProps) {
  const isPc = useIsPc();
  const match = room.match;
  const mode = room.mode ?? match?.mode ?? 'classic';

  const selfPlayer = useMemo(
    () => room.players.find((p) => p.playerId === selfPlayerId) ?? null,
    [room.players, selfPlayerId],
  );

  const resolved = useMemo(
    () => resolveCharacterWithSkin(selectedCharacter, selectedSkinId),
    [selectedCharacter, selectedSkinId],
  );

  const portraitUrl = useMemo(
    () =>
      getCharacterPortraitUrl(
        `${selectedCharacter.id}:${resolved.skin?.id ?? 'base'}`,
        resolved.appearance,
      ),
    [selectedCharacter.id, resolved.skin?.id, resolved.appearance],
  );

  if (!match || mode === 'classic') return null;

  // Client-perspective Blue vs Red rule:
  // Local player is ALWAYS Blue (left); opponent(s) are ALWAYS Red (right).
  const myTeam = selfPlayer?.team === 'B' ? 'B' : 'A';
  const myRoundsWon = myTeam === 'A' ? match.roundsWonA : match.roundsWonB;
  const enemyRoundsWon = myTeam === 'A' ? match.roundsWonB : match.roundsWonA;
  const myTeamKills = myTeam === 'A' ? match.killsA : match.killsB;
  const enemyTeamKills = myTeam === 'A' ? match.killsB : match.killsA;
  const myRoundKills = myTeam === 'A' ? match.roundKillsA : match.roundKillsB;
  const enemyRoundKills = myTeam === 'A' ? match.roundKillsB : match.roundKillsA;

  const myKills = selfPlayer?.kills ?? 0;
  const myName = selfPlayer?.name ?? (playerDisplayName.trim() || 'Player');

  const ffaTopLeader = useMemo(() => {
    if (mode !== 'ffa' || room.players.length === 0) return null;
    return [...room.players].sort((a, b) => b.kills - a.kills)[0] ?? null;
  }, [mode, room.players]);

  const didLocalPlayerWin = Boolean(
    matchEnded &&
      ((selfPlayerId && matchEnded.winnerPlayerIds.includes(selfPlayerId)) ||
        (matchEnded.winnerTeam &&
          matchEnded.winnerTeam !== 'none' &&
          selfPlayer?.team === matchEnded.winnerTeam)),
  );

  return (
    <>
      {!matchEnded && !hideActiveHud && (
        <>
          {/* Top-Center Scoreboard */}
          <div
            className="pointer-events-none fixed left-1/2 z-20 -translate-x-1/2 flex flex-col items-center gap-1 select-none"
            style={{
              top: isPc
                ? 'max(16px, var(--stage-safe-top, 0px))'
                : 'max(6px, var(--stage-safe-top, 0px))',
            }}
          >
            {mode === 'duel-1v1' && (
              <div
                className="flex items-center rounded-[10px] overflow-hidden"
                style={{
                  border: '2.5px solid #0B0D18',
                  boxShadow: '3px 4px 0 rgba(8, 10, 18, 0.9)',
                  backgroundColor: '#121633',
                }}
              >
                {/* BLUE (Local Player - Always Left) */}
                <div
                  className={`flex items-center gap-2 ${
                    isPc ? 'px-4 py-1.5' : 'px-2.5 py-1'
                  }`}
                  style={{ backgroundColor: '#1D4ED8' }}
                >
                  <div className="flex flex-col items-start">
                    <span
                      className={`font-cartoon font-extrabold uppercase tracking-wide text-white leading-none ${
                        isPc ? 'text-[11px]' : 'text-[9px]'
                      }`}
                    >
                      YOU (BLUE)
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      {[0, 1, 2].map((idx) => (
                        <span
                          key={idx}
                          className={`inline-block rounded-full border border-[#0B0D18] ${
                            isPc ? 'h-2.5 w-2.5' : 'h-2 w-2'
                          }`}
                          style={{
                            backgroundColor:
                              idx < myRoundsWon ? '#FFD147' : 'rgba(11, 13, 24, 0.45)',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <span
                    className={`font-cartoon font-extrabold tabular-nums text-white ${
                      isPc ? 'text-[26px]' : 'text-[16px]'
                    }`}
                    style={{ textShadow: '0 2px 0 #0B0D18' }}
                  >
                    {myRoundsWon}
                  </span>
                </div>

                {/* CENTER ROUND & TIMER */}
                <div
                  className={`flex flex-col items-center justify-center ${
                    isPc ? 'px-3.5 py-1' : 'px-2 py-0.5'
                  }`}
                  style={{
                    backgroundColor: '#181C40',
                    borderLeft: '2px solid #0B0D18',
                    borderRight: '2px solid #0B0D18',
                  }}
                >
                  <span
                    className={`font-cartoon font-extrabold uppercase tracking-wider text-[#FFD147] leading-none ${
                      isPc ? 'text-[10.5px]' : 'text-[8.5px]'
                    }`}
                  >
                    ROUND {match.currentRound}/{match.totalRounds}
                  </span>
                  <span
                    className={`font-cartoon font-extrabold tabular-nums text-white leading-tight ${
                      isPc ? 'text-[19px]' : 'text-[13px]'
                    }`}
                    style={{ textShadow: '0 1.5px 0 #0B0D18' }}
                  >
                    {formatClock(match.timeRemainingSec)}
                  </span>
                  <span
                    className={`font-cartoon font-bold tabular-nums text-slate-300 leading-none ${
                      isPc ? 'text-[9.5px]' : 'text-[8px]'
                    }`}
                  >
                    {myRoundKills} - {enemyRoundKills}
                  </span>
                </div>

                {/* RED (Opponent - Always Right) */}
                <div
                  className={`flex items-center gap-2 ${
                    isPc ? 'px-4 py-1.5' : 'px-2.5 py-1'
                  }`}
                  style={{ backgroundColor: '#DC2626' }}
                >
                  <span
                    className={`font-cartoon font-extrabold tabular-nums text-white ${
                      isPc ? 'text-[26px]' : 'text-[16px]'
                    }`}
                    style={{ textShadow: '0 2px 0 #0B0D18' }}
                  >
                    {enemyRoundsWon}
                  </span>
                  <div className="flex flex-col items-end">
                    <span
                      className={`font-cartoon font-extrabold uppercase tracking-wide text-white leading-none ${
                        isPc ? 'text-[11px]' : 'text-[9px]'
                      }`}
                    >
                      ENEMY (RED)
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      {[0, 1, 2].map((idx) => (
                        <span
                          key={idx}
                          className={`inline-block rounded-full border border-[#0B0D18] ${
                            isPc ? 'h-2.5 w-2.5' : 'h-2 w-2'
                          }`}
                          style={{
                            backgroundColor:
                              idx < enemyRoundsWon ? '#FFD147' : 'rgba(11, 13, 24, 0.45)',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {mode === 'team-battle' && (
              <div
                className="flex items-center rounded-[10px] overflow-hidden"
                style={{
                  border: '2.5px solid #0B0D18',
                  boxShadow: '3px 4px 0 rgba(8, 10, 18, 0.9)',
                  backgroundColor: '#121633',
                }}
              >
                <div
                  className={`flex items-center gap-2.5 ${
                    isPc ? 'px-4 py-1.5' : 'px-2.5 py-1'
                  }`}
                  style={{ backgroundColor: '#1D4ED8' }}
                >
                  <span
                    className={`font-cartoon font-extrabold uppercase tracking-wide text-white ${
                      isPc ? 'text-[12px]' : 'text-[9.5px]'
                    }`}
                  >
                    BLUE TEAM
                  </span>
                  <span
                    className={`font-cartoon font-extrabold tabular-nums text-white ${
                      isPc ? 'text-[24px]' : 'text-[15px]'
                    }`}
                    style={{ textShadow: '0 2px 0 #0B0D18' }}
                  >
                    {myTeamKills}
                  </span>
                </div>

                <div
                  className={`flex flex-col items-center justify-center ${
                    isPc ? 'px-3.5 py-1' : 'px-2 py-0.5'
                  }`}
                  style={{
                    backgroundColor: '#181C40',
                    borderLeft: '2px solid #0B0D18',
                    borderRight: '2px solid #0B0D18',
                  }}
                >
                  <span
                    className={`font-cartoon font-extrabold uppercase tracking-wider text-[#FFD147] leading-none ${
                      isPc ? 'text-[10px]' : 'text-[8px]'
                    }`}
                  >
                    {match.teamSize}v{match.teamSize}
                  </span>
                  <span
                    className={`font-cartoon font-extrabold uppercase text-white leading-tight ${
                      isPc ? 'text-[12px]' : 'text-[9.5px]'
                    }`}
                  >
                    GOAL: {match.targetKills}
                  </span>
                </div>

                <div
                  className={`flex items-center gap-2.5 ${
                    isPc ? 'px-4 py-1.5' : 'px-2.5 py-1'
                  }`}
                  style={{ backgroundColor: '#DC2626' }}
                >
                  <span
                    className={`font-cartoon font-extrabold tabular-nums text-white ${
                      isPc ? 'text-[24px]' : 'text-[15px]'
                    }`}
                    style={{ textShadow: '0 2px 0 #0B0D18' }}
                  >
                    {enemyTeamKills}
                  </span>
                  <span
                    className={`font-cartoon font-extrabold uppercase tracking-wide text-white ${
                      isPc ? 'text-[12px]' : 'text-[9.5px]'
                    }`}
                  >
                    RED TEAM
                  </span>
                </div>
              </div>
            )}

            {mode === 'ffa' && (
              <div
                className={`flex items-center gap-3 rounded-[10px] ${
                  isPc ? 'px-4 py-1.5' : 'px-3 py-1'
                }`}
                style={{
                  backgroundColor: '#181C40',
                  border: '2.5px solid #0B0D18',
                  boxShadow: '3px 4px 0 rgba(8, 10, 18, 0.9)',
                }}
              >
                <span
                  className={`font-cartoon font-extrabold italic uppercase tracking-wide text-[#FFD147] ${
                    isPc ? 'text-[13px]' : 'text-[10px]'
                  }`}
                >
                  FREE FOR ALL
                </span>
                <span className="text-white/30">•</span>
                <span
                  className={`font-cartoon font-bold uppercase text-white ${
                    isPc ? 'text-[12.5px]' : 'text-[10px]'
                  }`}
                >
                  GOAL: {match.targetKills} KILLS
                </span>
                {ffaTopLeader && (
                  <>
                    <span className="text-white/30">•</span>
                    <span
                      className={`font-cartoon font-bold text-emerald-300 ${
                        isPc ? 'text-[12px]' : 'text-[9.5px]'
                      }`}
                    >
                      Leader: {ffaTopLeader.name} ({ffaTopLeader.kills})
                    </span>
                  </>
                )}
              </div>
            )}

            {match.phase === 'round-end' && (
              <div
                className="rounded-[8px] px-4 py-1 font-cartoon text-[13px] font-extrabold italic uppercase tracking-wider text-[#0B0D18] animate-cartoon-pop-in"
                style={{
                  backgroundColor: '#FFCC33',
                  border: '2px solid #0B0D18',
                  boxShadow: '2px 3px 0 #0B0D18',
                }}
              >
                Round Finished! Starting Next Round...
              </div>
            )}
          </div>

          {/* Left-Side Current Character Kill Plate (Name above, Character Image, Kills below) */}
          <div
            className="pointer-events-none fixed z-20 flex flex-col items-center rounded-[10px] select-none"
            style={{
              left: isPc
                ? 'max(24px, var(--stage-safe-left, 0px))'
                : 'max(10px, var(--stage-safe-left, 0px))',
              top: isPc
                ? 'calc(max(20px, var(--stage-safe-top, 0px)) + clamp(134px, 9.6vw, 162px))'
                : 'calc(max(6px, var(--stage-safe-top, 0px)) + clamp(84px, 12.6vw, 100px))',
              backgroundColor: '#1E234D',
              backgroundImage: PURPLE_DOT_PATTERN,
              backgroundSize: '10px 10px',
              backgroundPosition: '0 0, 5px 5px',
              border: '2.5px solid #0B0D18',
              boxShadow: '2.5px 3px 0 rgba(8, 10, 18, 0.9)',
              padding: isPc ? '6px 10px' : '4px 7px',
              minWidth: isPc ? '106px' : '74px',
            }}
          >
            <span
              className={`max-w-[116px] truncate font-cartoon font-extrabold uppercase tracking-wide text-white ${
                isPc ? 'text-[12px]' : 'text-[9px]'
              }`}
              style={{ textShadow: '0 1px 0 #0B0D18' }}
            >
              {myName}
            </span>

            <div
              className={`my-1 overflow-hidden rounded-[6px] ${
                isPc ? 'h-[48px] w-[48px]' : 'h-[32px] w-[32px]'
              }`}
              style={{
                backgroundColor: '#FFCC33',
                border: '2px solid #0B0D18',
              }}
            >
              <img
                src={portraitUrl}
                alt={selectedCharacter.name}
                draggable={false}
                className="h-full w-full object-cover"
              />
            </div>

            <span
              className={`font-cartoon font-extrabold tabular-nums uppercase tracking-wide text-[#FFD147] ${
                isPc ? 'text-[13.5px]' : 'text-[10px]'
              }`}
              style={{ textShadow: '0 1px 0 #0B0D18' }}
            >
              {myKills} {myKills === 1 ? 'KILL' : 'KILLS'}
            </span>
          </div>
        </>
      )}

      {/* Match Victory / Defeat Modal */}
      {matchEnded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4"
          style={{ backgroundColor: 'rgba(8, 12, 28, 0.78)' }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div
            role="dialog"
            aria-modal="true"
            className={`flex w-full max-h-[92vh] overflow-y-auto flex-col items-center rounded-[16px] text-center animate-cartoon-pop-in ${
              isPc ? 'max-w-[410px] gap-3.5 p-6' : 'max-w-[335px] gap-2.5 p-4'
            }`}
            style={{
              backgroundColor: '#232856',
              backgroundImage: PURPLE_DOT_PATTERN,
              backgroundSize: '12px 12px',
              backgroundPosition: '0 0, 6px 6px',
              border: '3px solid #0B0D18',
              boxShadow: '7px 8px 0 #0B0D18, inset 0 2px 0 rgba(190, 198, 255, 0.28)',
            }}
          >
            <h2
              className={`font-cartoon font-extrabold italic uppercase tracking-wider ${
                didLocalPlayerWin ? 'text-[#FFD147]' : 'text-rose-400'
              } ${isPc ? 'text-[32px]' : 'text-[23px]'}`}
              style={{
                WebkitTextStroke: '3px #0B0D18',
                paintOrder: 'stroke fill',
                textShadow: '0 2px 0 #0B0D18',
              }}
            >
              {didLocalPlayerWin ? 'Victory!' : 'Defeat'}
            </h2>

            <p className={`font-cartoon font-bold text-white ${isPc ? 'text-[15px]' : 'text-[13px]'}`}>
              Winner: <span className="text-[#FFD147]">{matchEnded.winnerName}</span>
            </p>

            {didLocalPlayerWin && (
              <div
                className={`rounded-[9px] font-cartoon font-extrabold uppercase tracking-wide text-[#0B0D18] ${
                  isPc ? 'px-4 py-2 text-[16px]' : 'px-3 py-1.5 text-[13px]'
                }`}
                style={{
                  backgroundColor: '#FFCC33',
                  border: '2px solid #0B0D18',
                  boxShadow: '2px 3px 0 #0B0D18',
                }}
              >
                Reward: +{matchEnded.rewardCoins.toLocaleString()} Coins (1K)
              </div>
            )}

            <div
              className={`w-full rounded-[10px] font-cartoon font-bold text-slate-200 ${
                isPc ? 'px-4 py-2.5 text-[13.5px]' : 'px-3 py-2 text-[12px]'
              }`}
              style={{
                backgroundColor: '#121633',
                border: '2px solid #0B0D18',
              }}
            >
              {matchEnded.mode === 'duel-1v1'
                ? `Final Rounds: ${myTeam === 'A' ? matchEnded.roundsWonA : matchEnded.roundsWonB} - ${myTeam === 'A' ? matchEnded.roundsWonB : matchEnded.roundsWonA}`
                : matchEnded.mode === 'team-battle'
                  ? `Final Score: Blue ${myTeam === 'A' ? matchEnded.killsA : matchEnded.killsB} - ${myTeam === 'A' ? matchEnded.killsB : matchEnded.killsA} Red`
                  : `Your Eliminations: ${myKills}`}
            </div>

            <button
              type="button"
              onClick={onExitMatch}
              className={`mt-0.5 cursor-pointer rounded-[9px] font-cartoon font-extrabold italic uppercase tracking-wider text-[#0B0D18] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 ${
                isPc ? 'px-6 py-2.5 text-[15px]' : 'px-5 py-2 text-[13px]'
              }`}
              style={{
                backgroundColor: '#FFCC33',
                border: '2.5px solid #0B0D18',
                boxShadow: 'inset 0 -3px 0 #D99B00, 2px 3px 0 #0B0D18',
              }}
            >
              Back to Servers
            </button>
          </div>
        </div>
      )}
    </>
  );
});

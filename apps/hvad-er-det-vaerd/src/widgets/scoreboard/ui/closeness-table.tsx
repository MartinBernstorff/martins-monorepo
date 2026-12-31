import type { LiveGame, TeamRound } from "../../../shared/api/index.ts";
import { formatCloseness, formatKroner } from "../../../shared/lib/index.ts";

function ClosenessCell({ team }: { team: TeamRound | undefined }) {
  if (team === undefined || team.bid === null) {
    return <td className="px-1 py-1.5 text-center text-muted-foreground">–</td>;
  }
  return (
    <td
      className="px-1 py-1.5 text-center tabular-nums"
      style={{
        backgroundColor: `color-mix(in srgb, var(--chart-2) ${Math.round(team.closeness ** 2 * 70)}%, transparent)`,
      }}
    >
      <span className="block font-bold">{formatCloseness(team.closeness)}</span>
      <span className="block whitespace-nowrap text-[0.75em]">{formatKroner(team.bid)}</span>
    </td>
  );
}

export function ClosenessTable({ game }: { game: LiveGame }) {
  return (
    <section>
      <h3 className="font-bold font-heading text-[1.25em]">Så tæt på var I</h3>
      <p className="mb-2 text-[0.8em] text-muted-foreground">100 % er den rigtige pris</p>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5">
          <thead>
            <tr>
              <th className="text-left">Ting</th>
              <th className="px-2 text-right">Pris</th>
              {game.teams.map((team) => (
                <th key={team.id} className="max-w-28 truncate px-1">
                  {team.emoji} {team.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {game.rounds.map((round) => (
              <tr key={round.itemId}>
                <th className="max-w-44 truncate text-left font-normal">{round.title}</th>
                <td className="whitespace-nowrap px-2 text-right font-bold tabular-nums">
                  {formatKroner(round.price)}
                </td>
                {game.teams.map(({ id }) => (
                  <ClosenessCell key={id} team={round.teams.find(({ teamId }) => teamId === id)} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

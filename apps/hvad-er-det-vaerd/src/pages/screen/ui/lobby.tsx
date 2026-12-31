import type { LiveGame } from "../../../shared/api/index.ts";
import { Sun, TarotCard } from "../../../shared/ui/index.ts";
import { QrCode } from "./qr-code.tsx";

export function Lobby({ game }: { game: LiveGame }) {
  return (
    <>
      <TarotCard
        top={game.quizTitle}
        title="Hvad er det værd?"
        className="absolute top-[6%] left-[10%] h-[72%] w-[31%] -rotate-3"
      >
        <Sun className="sway w-4/5" />
      </TarotCard>
      <TarotCard
        title={<span className="font-extrabold font-sans tracking-[0.14em]">{game.code}</span>}
        className="absolute top-[6%] right-[11%] h-[72%] w-[34%] rotate-2"
      >
        <QrCode text={`${window.location.origin}/spil/${game.code}`} className="w-[84%]" />
        <p className="text-[4.2cqi]">{window.location.host}</p>
      </TarotCard>
      <ul
        aria-label="Hold"
        className="absolute inset-x-[4%] top-[81%] bottom-[2%] flex flex-wrap content-center justify-center gap-x-[2.5cqw] gap-y-[0.3cqw] overflow-hidden font-bold text-[1.9cqw]"
      >
        {game.teams.map((team) => (
          <li key={team.id} className="pop">
            {team.emoji} {team.name}
          </li>
        ))}
      </ul>
    </>
  );
}

import { GameControlPage } from "../pages/game-control/index.ts";
import { HostPage } from "../pages/host/index.ts";
import { JoinPage, TvPage } from "../pages/join/index.ts";
import { PlayPage } from "../pages/play/index.ts";
import { QuizEditorPage } from "../pages/quiz-editor/index.ts";
import { ScreenPage } from "../pages/screen/index.ts";
import { GameCodeSchema, QuizIdSchema } from "../shared/api/index.ts";
import { usePathname } from "../shared/lib/index.ts";
import { HostGate } from "./host-gate.tsx";

function HostRoute({ section, id }: { section: string | undefined; id: string | undefined }) {
  const quizId = QuizIdSchema.safeParse(id);
  if (section === "quiz" && quizId.success) {
    return <QuizEditorPage key={quizId.data} id={quizId.data} />;
  }
  const code = GameCodeSchema.safeParse(id);
  if (section === "spil" && code.success) {
    return <GameControlPage key={code.data} code={code.data} />;
  }
  return <HostPage />;
}

export function App() {
  const [page, first, second] = usePathname().split("/").slice(1);
  if (page === "vaert") {
    return (
      <HostGate>
        <HostRoute section={first} id={second} />
      </HostGate>
    );
  }
  const code = GameCodeSchema.safeParse(first);
  if (page === "spil" && code.success) {
    return <PlayPage key={code.data} code={code.data} />;
  }
  if ((page === "skaerm" || page === "tv") && code.success) {
    return <ScreenPage key={code.data} code={code.data} />;
  }
  if (page === "tv") {
    return <TvPage />;
  }
  return <JoinPage />;
}

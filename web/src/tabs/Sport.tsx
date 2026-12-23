import { useData } from "../data/context";
import { titleOf } from "../lib/training";
import { Home } from "./sport/Home";
import { Profile } from "./sport/Profile";
import { Session } from "./sport/Session";
import { Sessions } from "./sport/Sessions";
import { useHeart } from "./sport/shared";
import { Trends } from "./sport/Trends";

/**
 * Sport is three parts and pages stacked on top of them:
 *   #sport                    → Résumé (today, this week, latest sessions)
 *   #sport/tendances          → progress, volume, balance, race times, links with health
 *   #sport/seances            → every session
 *   #sport/…/seance/<id>      → one session, opened from any of the above
 *   #sport/profil             → heart rates and next race
 */
const sessionId = (path: string[]) => (path[path.length - 2] === "seance" ? path[path.length - 1] : null);

export function Sport({ path }: { path: string[] }) {
  const id = sessionId(path);
  if (id) return <Session key={id} id={id} />;
  if (path[0] === "tendances") return <Trends />;
  if (path[0] === "seances") return <Sessions />;
  if (path[0] === "profil") return <Profile />;
  return <Home />;
}

/** A hook in disguise: called once per render of the shell, always. */
export function useSportTitle(path: string[]): string | null {
  const { activities } = useData();
  const h = useHeart();
  const id = sessionId(path);
  if (id) {
    const a = activities.find((x) => x.id === id);
    return a ? titleOf(a, h) : "Séance";
  }
  return path[0] === "profil" ? "Mon profil" : null;
}

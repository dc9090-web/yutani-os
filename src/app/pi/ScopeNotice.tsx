import { scopeNoticeText } from "../../lib/pi/colonies/words.js";

/** Asks for a new EVE login for the characters whose token lacks the planets scope. */
export function ScopeNotice({ names }: { names: string[] }) {
  const text = scopeNoticeText(names);
  if (text === null) return null;
  return (
    <div className="yo-card pi-notice">
      <p className="page-sub">{text}</p>
      <a href="/auth/start" className="yo-btn">Log in with EVE</a>
    </div>
  );
}

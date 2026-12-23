/** Asks for a new EVE login for the characters whose token lacks the planets scope. */
export function ScopeNotice({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="yo-card pi-notice">
      <p className="page-sub">
        {`${names.length} ${names.length === 1 ? "character needs" : "characters need"} to log in again so PI can read their colonies: ${names.join(", ")}.`}
      </p>
      <a href="/auth/start" className="yo-btn">Log in with EVE</a>
    </div>
  );
}

// Who may come in by the https address. The key says "was given the link"; this
// says "is someone I know": Tailscale states which account each visitor is
// signed in to (and removes any such claim a visitor tries to make itself).
// The account this computer belongs to is let in; anyone else only when written
// down in the file, and then as a guest.
import fs from "node:fs";

/** One sign-in name per line, as Tailscale shows it. "#" starts a note. */
export const PEOPLE_FILE = ".tailscale-people";

export function readPeople(file) {
  try {
    return new Set(
      fs
        .readFileSync(file, "utf8")
        .split("\n")
        .map((line) => line.replace(/#.*/, "").trim().toLowerCase())
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

/**
 * Returns what a visitor is: "owner", "guest", or the reason to turn them away.
 * `owner` gives this computer's own sign-in name, or null while unknown.
 */
export function createPeopleCheck({ file, owner }) {
  return function who(req) {
    // Funnel is Tailscale's way to open an address to the whole internet. This
    // one is never to be public, even should someone switch that on.
    if (req.headers["tailscale-funnel-request"]) return { refuse: "Monkey Music is private. It is not open to the internet." };
    const login = String(req.headers["tailscale-user-login"] ?? "").trim().toLowerCase();
    const mine = owner();
    if (!mine) return { refuse: "This computer cannot tell who you are yet. Check that Tailscale is running on it, then try again." };
    if (login === mine) return { as: "owner" };
    if (login && readPeople(file).has(login)) return { as: "guest" };
    return {
      refuse: login
        ? `This computer has not let you in. You are signed in to Tailscale as ${login}. Its owner can add that line to the file ${PEOPLE_FILE} in the Monkey Music folder.`
        : "This computer has not let you in.",
    };
  };
}

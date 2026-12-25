import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ShieldCheck, Smartphone } from "lucide-react";
import { locale, tr } from "../i18n";

interface Device {
  id: string;
  name: string;
  login: string;
  code: string;
  added: number;
  seen: number;
}

interface List {
  waiting: Device[];
  approved: Device[];
}

const NONE: List = { waiting: [], approved: [] };
const CHANGED = "monkey-devices";

/** Only the computer's own screen is told; anywhere else the answer is no. */
const onThisComputer = () => ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) && !window.MonkeyAndroid;

async function ask(action = "", id?: string): Promise<List | null> {
  try {
    const res = await fetch(
      `/api/devices${action && `/${action}`}`,
      id ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) } : undefined
    );
    const data = await res.json();
    return res.ok && Array.isArray(data?.waiting) && Array.isArray(data?.approved) ? data : null;
  } catch {
    return null;
  }
}

function useDevices() {
  const [list, setList] = useState<List>(NONE);
  useEffect(() => {
    if (!onThisComputer()) return;
    let stopped = false;
    let timer = 0;
    const look = async () => {
      window.clearTimeout(timer);
      const found = await ask();
      if (stopped) return;
      if (found) setList(found);
      timer = window.setTimeout(look, 4000);
    };
    void look();
    window.addEventListener(CHANGED, look);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener(CHANGED, look);
    };
  }, []);
  const decide = async (action: "approve" | "remove", id: string) => {
    const found = await ask(action, id);
    if (found) setList(found);
    window.dispatchEvent(new Event(CHANGED));
  };
  return { list, decide };
}

/** Appears on the computer whatever page is open, while a device waits. */
export function DevicePrompt() {
  const { list, decide } = useDevices();
  const first = list.waiting[0];
  if (!first) return null;
  return createPortal(
    <div className="device-prompt liquid-glass-ios" role="alertdialog" aria-label={tr("A device wants to connect")}>
      <strong>
        <ShieldCheck size={18} aria-hidden="true" /> {tr("A device wants to connect")}
      </strong>
      <p>
        {first.name}
        {first.login && ` · ${first.login}`}
      </p>
      <p>{tr("Approve only if this code is on its screen:")}</p>
      <b>{first.code}</b>
      <div>
        <button type="button" onClick={() => void decide("remove", first.id)}>{tr("Refuse")}</button>
        <button type="button" className="yes" onClick={() => void decide("approve", first.id)}>{tr("Approve")}</button>
      </div>
    </div>,
    document.body
  );
}

/** The devices that have been let in, each of which can be shut out. */
export function ApprovedDevices() {
  const { list, decide } = useDevices();
  if (!list.approved.length) return null;
  return (
    <div className="device-list">
      <strong>
        <ShieldCheck size={15} aria-hidden="true" /> {tr("Devices that can connect")}
      </strong>
      {list.approved.map((d) => (
        <div key={d.id}>
          <Smartphone size={15} aria-hidden="true" />
          <span>
            {d.name}
            {d.login && ` · ${d.login}`}
            <small>{tr("Last seen {date}", { date: new Date(d.seen).toLocaleDateString(locale(), { month: "short", day: "numeric" }) })}</small>
          </span>
          <button type="button" onClick={() => void decide("remove", d.id)}>{tr("Remove")}</button>
        </div>
      ))}
    </div>
  );
}

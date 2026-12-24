/* eslint-disable react-refresh/only-export-components -- the exports are components, made by page() */
// Pages that are only loaded the first time they are opened, so the app starts
// with less to read.
import { Component, lazy, Suspense, useState, type ComponentType, type ReactNode } from "react";
import { tr } from "../i18n";

const loaders: (() => Promise<unknown>)[] = [];

/** A page loaded on first use. Once it has arrived it draws without a pause. */
function page(load: () => Promise<ComponentType>) {
  let Loaded: ComponentType | null = null;
  const fetchPage = () => load().then((component) => (Loaded = component));
  const Waiting = lazy(() => fetchPage().then((component) => ({ default: component })));
  loaders.push(fetchPage);
  return function Page() {
    // Chosen once, so a page is never rebuilt under the reader.
    const [Shown] = useState<ComponentType>(() => Loaded ?? Waiting);
    return <Shown />;
  };
}

export const DownloadedView = page(() => import("./DownloadedView").then((m) => m.DownloadedView));
export const SettingsView = page(() => import("./SettingsView").then((m) => m.SettingsView));
export const SoundView = page(() => import("./SoundView").then((m) => m.SoundView));
export const SmartPlaylistsView = page(() => import("./SmartPlaylistsView").then((m) => m.SmartPlaylistsView));
export const DiscoverView = page(() => import("./DiscoverView").then((m) => m.DiscoverView));
export const AlbumView = page(() => import("./AlbumView").then((m) => m.AlbumView));
export const ArtistView = page(() => import("./ArtistView").then((m) => m.ArtistView));

// Fetched quietly once the app is up, so changing page never shows "Loading".
if (typeof window !== "undefined") {
  window.setTimeout(() => loaders.forEach((load) => void load().catch(() => {})), 2500);
}

/** A page that cannot be loaded says so instead of taking the app down with it. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert">
        <p>{tr("This page could not be opened.")}</p>
        <button className="btn-glass pill" onClick={() => window.location.reload()}>
          {tr("Reload")}
        </button>
      </div>
    );
  }
}

/** Put around the page area; give it a key so each page starts afresh. */
export function PageLoader({ children }: { children: ReactNode }) {
  return (
    <Guard>
      <Suspense fallback={<p style={{ opacity: 0.7 }}>{tr("Loading...")}</p>}>{children}</Suspense>
    </Guard>
  );
}

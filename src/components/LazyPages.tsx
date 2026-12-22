// Pages that are only loaded the first time they are opened, so the app starts
// with less to read.
import { Component, lazy, Suspense, type ReactNode } from "react";

export const DownloadedView = lazy(() => import("./DownloadedView").then((m) => ({ default: m.DownloadedView })));
export const SettingsView = lazy(() => import("./SettingsView").then((m) => ({ default: m.SettingsView })));
export const SoundView = lazy(() => import("./SoundView").then((m) => ({ default: m.SoundView })));
export const SmartPlaylistsView = lazy(() => import("./SmartPlaylistsView").then((m) => ({ default: m.SmartPlaylistsView })));
export const DiscoverView = lazy(() => import("./DiscoverView").then((m) => ({ default: m.DiscoverView })));
export const AlbumView = lazy(() => import("./AlbumView").then((m) => ({ default: m.AlbumView })));
export const ArtistView = lazy(() => import("./ArtistView").then((m) => ({ default: m.ArtistView })));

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
        <p>This page could not be opened.</p>
        <button className="btn-glass pill" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}

/** Put around the page area; give it a key so each page starts afresh. */
export function PageLoader({ children }: { children: ReactNode }) {
  return (
    <Guard>
      <Suspense fallback={<p style={{ opacity: 0.7 }}>Loading...</p>}>{children}</Suspense>
    </Guard>
  );
}

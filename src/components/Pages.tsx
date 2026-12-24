// The page in the middle. It redraws when you change page, not on every pause.
import { memo } from "react";
import { HomePage } from "./HomePage";
import { SearchView } from "./SearchView";
import { LibraryView } from "./LibraryView";
import { LikedView } from "./LikedView";
import { PlaylistsView } from "./PlaylistsView";
import { PlaylistView } from "./PlaylistView";
import { AlbumView, ArtistView, DiscoverView, DownloadedView, PageLoader, SettingsView, SmartPlaylistsView, SoundView } from "./LazyPages";
import { useUiStore } from "../store/ui";

export const Pages = memo(function Pages({ isMobile }: { isMobile: boolean }) {
  const view = useUiStore((s) => s.view);
  return (
    <PageLoader key={view}>
      {view === "search" ? (
        <SearchView />
      ) : view === "liked" ? (
        <LikedView />
      ) : view === "downloaded" ? (
        <DownloadedView />
      ) : view === "library" ? (
        <LibraryView />
      ) : view === "settings" ? (
        <SettingsView />
      ) : view === "stats" ? (
        <SoundView />
      ) : view === "smart" ? (
        <SmartPlaylistsView />
      ) : view === "playlists" ? (
        <PlaylistsView />
      ) : view === "playlist" ? (
        <PlaylistView />
      ) : view === "discover" ? (
        <DiscoverView />
      ) : view === "album" ? (
        <AlbumView />
      ) : view === "artist" ? (
        <ArtistView />
      ) : (
        <HomePage isMobile={isMobile} />
      )}
    </PageLoader>
  );
});

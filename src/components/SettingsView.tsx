import { HomeCustomize } from "./HomeCustomize";
import { LanguagePicker } from "./LanguagePicker";
import { StorageSettings } from "./StorageSettings";
import {
  Sliders,
  Sparkles,
  Mic2,
  Activity,
  Volume2,
  Radio,
  GlassWater,
  LayoutGrid,
  Droplets,
  Gauge,
  RefreshCw,
  Moon,
  FastForward,
  SkipForward,
  HardDriveDownload,
  EyeOff,
  Ear,
  Signal,
  MicOff,
  CloudOff, Music2,
} from "lucide-react";
import { rateOf } from "../speed";
import { ServiceKeys } from "./ServiceKeys";
import { useShallow } from "zustand/react/shallow";
import { Choices } from "./Choices";
import { Users } from "./Users";
import { AppleSettings } from "./AppleDevice";
import { COLOR_CHOICES, BACKDROP_CHOICES, INTENSITY_CHOICES, SCENES } from "../visualizer/options";
import { LYRIC_SIZES } from "../lyricSize";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { tr } from "../i18n";

export function SettingsView() {
  const {
    showSpectrum,
    showLyrics,
    wordLyrics,
    lyricSize,
    setLyricSize,
    iosLiquidGlass,
    glassBlur,
    toggleGlassBlur,
    glassClarity,
    compactMode,
    enableBeat,
    fluidSensitivity,
    backgroundStyle,
    setBackgroundStyle,
    normalizeAudio,
    autoplayRadio,
    crossfadeSeconds,
    playbackRate,
    sleepFadeSeconds,
    preloadNext,
    skipSilence,
    toggleSkipSilence,
    skipTalking,
    toggleSkipTalking,
    songForVideos,
    toggleSongForVideos,
    lockLyrics,
    toggleLockLyrics,
    autoOfflineLikes,
    toggleAutoOfflineLikes,
    privateSession,
    togglePrivateSession,
    monoAudio,
    toggleMonoAudio,
    toggleShowSpectrum,
    toggleShowLyrics,
    toggleWordLyrics,
    toggleIosLiquidGlass,
    setGlassClarity,
    toggleCompactMode,
    toggleBeat,
    setFluidSensitivity,
    toggleNormalizeAudio,
    toggleAutoplayRadio,
    setCrossfadeSeconds,
    setPlaybackRate,
    setSleepFadeSeconds,
    togglePreloadNext,
  } = usePlayerStore(
    useShallow((s) => ({
      showSpectrum: s.showSpectrum,
      showLyrics: s.showLyrics,
      wordLyrics: s.wordLyrics,
      lyricSize: s.lyricSize,
      setLyricSize: s.setLyricSize,
      iosLiquidGlass: s.iosLiquidGlass,
      glassBlur: s.glassBlur,
      toggleGlassBlur: s.toggleGlassBlur,
      glassClarity: s.glassClarity,
      compactMode: s.compactMode,
      enableBeat: s.enableBeat,
      fluidSensitivity: s.fluidSensitivity,
      backgroundStyle: s.backgroundStyle,
      setBackgroundStyle: s.setBackgroundStyle,
      normalizeAudio: s.normalizeAudio,
      autoplayRadio: s.autoplayRadio,
      crossfadeSeconds: s.crossfadeSeconds,
      playbackRate: rateOf(s),
      sleepFadeSeconds: s.sleepFadeSeconds,
      preloadNext: s.preloadNext,
      skipSilence: s.skipSilence,
      toggleSkipSilence: s.toggleSkipSilence,
      skipTalking: s.skipTalking,
      toggleSkipTalking: s.toggleSkipTalking,
      songForVideos: s.songForVideos,
      toggleSongForVideos: s.toggleSongForVideos,
      lockLyrics: s.lockLyrics,
      toggleLockLyrics: s.toggleLockLyrics,
      autoOfflineLikes: s.autoOfflineLikes,
      toggleAutoOfflineLikes: s.toggleAutoOfflineLikes,
      privateSession: s.privateSession,
      togglePrivateSession: s.togglePrivateSession,
      monoAudio: s.monoAudio,
      toggleMonoAudio: s.toggleMonoAudio,
      toggleShowSpectrum: s.toggleShowSpectrum,
      toggleShowLyrics: s.toggleShowLyrics,
      toggleWordLyrics: s.toggleWordLyrics,
      toggleIosLiquidGlass: s.toggleIosLiquidGlass,
      setGlassClarity: s.setGlassClarity,
      toggleCompactMode: s.toggleCompactMode,
      toggleBeat: s.toggleBeat,
      setFluidSensitivity: s.setFluidSensitivity,
      toggleNormalizeAudio: s.toggleNormalizeAudio,
      toggleAutoplayRadio: s.toggleAutoplayRadio,
      setCrossfadeSeconds: s.setCrossfadeSeconds,
      setPlaybackRate: s.setPlaybackRate,
      setSleepFadeSeconds: s.setSleepFadeSeconds,
      togglePreloadNext: s.togglePreloadNext,
    }))
  );
  const visuals = usePlayerStore(
    useShallow((s) => ({ visualScene: s.visualScene, visualTint: s.visualTint, visualIntensity: s.visualIntensity, visualBackdrop: s.visualBackdrop }))
  );
  const setVisuals = usePlayerStore((s) => s.setVisuals);

  function reloadPage() {
    window.location.reload();
  }

  return (
    <div
      className="settings-view"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "22px",
      }}
    >
      <div>
        <h1
          style={{
            fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)",
            marginBottom: "6px",
          }}
        >
          {tr("Settings & Personalization")}
        </h1>
        <p style={{ opacity: 0.78, fontSize: "0.9rem" }}>
          {tr("Adjust iOS Liquid Glass transparency globally across every bar, card, and button, plus audio & fullscreen behavior.")}
        </p>
      </div>

      <LanguagePicker />

      <Users />

      <HomeCustomize />

      <OnTheGo />
      <AppleSettings />

      <section
        className="liquid-glass-ios"
        style={{
          padding: "20px",
          borderRadius: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontWeight: 700,
          }}
        >
          <GlassWater size={18} />
          {tr("iOS Liquid Glass Transparency")}
        </div>

        <div
          style={{
            padding: "14px 16px",
            borderRadius: "16px",
            background: "rgba(0,0,0,0.22)",
            border: "1px solid rgba(255,255,255,0.12)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: "0.86rem",
              fontWeight: 700,
            }}
          >
            <span>{tr("Glass Clarity / Transparency")}</span>
            <span style={{ color: "#9ae6ff" }}>
              {tr("{n}% Clear", { n: glassClarity })}{" "}
              {glassClarity >= 75
                ? tr("(Ultra Clear iOS)")
                : glassClarity >= 45
                ? tr("(Balanced Glass)")
                : tr("(Frosted)")}
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={glassClarity}
            aria-label={tr("Glass clarity")}
            onChange={(e) => setGlassClarity(Number(e.target.value))}
            style={{ width: "100%" }}
          />

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.74rem",
              opacity: 0.7,
            }}
          >
            <span>{tr("Frosted / Less Clear")}</span>
            <span>{tr("Crystal Clear / Lens-like")}</span>
          </div>

          <div
            style={{
              display: "flex",
              gap: "10px",
              marginTop: "6px",
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <div
              className="liquid-glass-ios"
              style={{
                padding: "8px 16px",
                borderRadius: "999px",
                fontSize: "0.8rem",
                fontWeight: 700,
              }}
            >
              {tr("Live Glass Preview")}
            </div>
            <button
              className="btn-glass"
              style={{
                padding: "8px 14px",
                borderRadius: "999px",
                fontSize: "0.78rem",
                fontWeight: 600,
              }}
            >
              {tr("Button Glass")}
            </button>
          </div>
        </div>

        <div className="setting-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: "10px",
          }}
        >
          <SettingToggle
            icon={<GlassWater size={16} />}
            label={tr("iOS Liquid Glass Surfaces")}
            sub={tr("Specular borders, saturate boost, clear lens look")}
            active={iosLiquidGlass}
            onClick={toggleIosLiquidGlass}
          />
          <SettingToggle
            icon={<Droplets size={16} />}
            label={tr("Blurred Glass")}
            sub={tr("Off makes every glass panel see-through")}
            active={glassBlur}
            onClick={toggleGlassBlur}
          />
          <SettingToggle
            icon={<LayoutGrid size={16} />}
            label={tr("Compact Mode")}
            sub={tr("Small Home boxes, and tighter lists and settings everywhere")}
            active={compactMode}
            onClick={toggleCompactMode}
          />
          <SettingToggle
            icon={<FastForward size={16} />}
            label={tr("Preload Next Track")}
            sub={tr("Warm up next queued stream for smoother switching")}
            active={preloadNext}
            onClick={togglePreloadNext}
          />
          <SettingToggle
            icon={<SkipForward size={16} />}
            label={tr("Skip Silent Endings")}
            sub={tr("Start the next song when one ends in silence")}
            active={skipSilence}
            onClick={toggleSkipSilence}
          />
          <SettingToggle
            icon={<Music2 size={16} />}
            label={tr("Song Instead of Music Video")}
            sub={tr("A video that runs longer than its song plays the song alone, so there is no talking and lyrics fit")}
            active={songForVideos}
            onClick={toggleSongForVideos}
          />
          <SettingToggle
            icon={<MicOff size={16} />}
            label={tr("Skip Talking Parts")}
            sub={tr("Jumps over spoken intros and outros in music videos (SponsorBlock data)")}
            active={skipTalking}
            onClick={toggleSkipTalking}
          />
          <SettingToggle
            icon={<Mic2 size={16} />}
            label={tr("Lyrics on the Lock Screen")}
            sub={tr("The line being sung shows there, and on a car's display")}
            active={lockLyrics}
            onClick={toggleLockLyrics}
          />
        </div>
      </section>

      <section
        className="glass-panel"
        style={{
          padding: "18px",
          borderRadius: "18px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontWeight: 700,
          }}
        >
          <Sparkles size={18} />
          {tr("Visuals & Fullscreen Layout")}
        </div>

        <div className="setting-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: "10px",
          }}
        >
          <SettingToggle
            icon={<Sliders size={16} />}
            label={tr("16-Band Spectrum Bars")}
            sub={tr("Desktop only (hidden automatically on phone)")}
            active={showSpectrum}
            onClick={toggleShowSpectrum}
          />
          <SettingToggle
            icon={<Mic2 size={16} />}
            label={tr("Song Lyrics")}
            sub={tr("The words in full screen, under the seek bar and on the lock screen")}
            active={showLyrics}
            onClick={toggleShowLyrics}
          />
          {showLyrics && (
            <SettingToggle
              icon={<Mic2 size={16} />}
              label={tr("Word-by-word lyrics")}
              sub={tr("Words light up as the line is sung")}
              active={wordLyrics}
              onClick={toggleWordLyrics}
            />
          )}
        </div>
      </section>

      <section
        className="glass-panel"
        style={{
          padding: "18px",
          borderRadius: "18px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontWeight: 700,
          }}
        >
          <Activity size={18} />
          {tr("Fluid Reactivity, Sleep Fade & Audio Engine")}
        </div>

        <div className="setting-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: "10px",
          }}
        >
          <SettingToggle
            icon={<Activity size={16} />}
            label={tr("Fluid Beat Reactivity")}
            sub={tr("Pulse background with bass & kick drums")}
            active={enableBeat}
            onClick={toggleBeat}
          />
          <SettingToggle
            icon={<Volume2 size={16} />}
            label={tr("Loudness Normalization")}
            sub={tr("Compressor evens track loudness and prevents clipping")}
            active={normalizeAudio}
            onClick={toggleNormalizeAudio}
          />
          <SettingToggle
            icon={<Radio size={16} />}
            label={tr("Autoplay Radio Mix")}
            sub={tr("Continue with similar tracks when queue ends")}
            active={autoplayRadio}
            onClick={toggleAutoplayRadio}
          />
          <SettingToggle
            icon={<Ear size={16} />}
            label={tr("Mono Audio")}
            sub={tr("Plays both channels in each ear, for one earbud or hearing in one ear")}
            active={monoAudio}
            onClick={toggleMonoAudio}
          />
          <SettingToggle
            icon={<EyeOff size={16} />}
            label={tr("Private Session")}
            sub={tr("Nothing you play or search is remembered until you turn it off or close Monkey Music")}
            active={privateSession}
            onClick={togglePrivateSession}
          />
          <SettingToggle
            icon={<HardDriveDownload size={16} />}
            label={tr("Auto-Download Liked Songs")}
            sub={tr("Keeps your hearts playable without internet. Waits for Wi-Fi")}
            active={autoOfflineLikes}
            onClick={toggleAutoOfflineLikes}
          />
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "20px",
            alignItems: "center",
            marginTop: "4px",
          }}
        >
          <Choices
            label={tr("Background animation")}
            options={[["spiral", tr("Music Visualizer")], ["classic", tr("Classic")], ["off", tr("Cover Colors")]]}
            value={backgroundStyle}
            onPick={setBackgroundStyle}
          />
          {showLyrics && <Choices label={tr("Lyrics size")} options={LYRIC_SIZES} value={lyricSize} onPick={setLyricSize} />}
          {backgroundStyle === "spiral" && (
            <>
              <Choices label={tr("Style")} options={SCENES} value={visuals.visualScene} onPick={(visualScene) => setVisuals({ visualScene })} />
              <Choices label={tr("Colors")} options={COLOR_CHOICES} value={visuals.visualTint} onPick={(visualTint) => setVisuals({ visualTint })} />
              <Choices label={tr("Reaction")} options={INTENSITY_CHOICES} value={visuals.visualIntensity} onPick={(visualIntensity) => setVisuals({ visualIntensity })} />
              <Choices label={tr("Behind the app")} options={BACKDROP_CHOICES} value={visuals.visualBackdrop} onPick={(visualBackdrop) => setVisuals({ visualBackdrop })} />
            </>
          )}

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              fontSize: "0.84rem",
            }}
          >
            <span>{tr("Fluid Sensitivity ({n}x)", { n: fluidSensitivity.toFixed(2) })}</span>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={fluidSensitivity}
              aria-label={tr("Fluid sensitivity")}
              onChange={(e) => setFluidSensitivity(Number(e.target.value))}
              style={{ width: "120px" }}
            />
          </label>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              fontSize: "0.84rem",
            }}
          >
            <span>{tr("Dual-Deck Crossfade ({n}s)", { n: crossfadeSeconds })}</span>
            <input
              type="range"
              min={0}
              max={10}
              step={1}
              value={crossfadeSeconds}
              aria-label={tr("Dual-deck crossfade seconds")}
              onChange={(e) => setCrossfadeSeconds(Number(e.target.value))}
              style={{ width: "110px" }}
            />
          </label>

          {/* An iPhone without the mixer cannot fade: its volume is its own. */}
          {!audioEngine.direct && (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "0.84rem",
              }}
            >
              <Moon size={15} />
              <span>{tr("Sleep Fade-Out ({n}s)", { n: sleepFadeSeconds })}</span>
              <input
                type="range"
                min={0}
                max={15}
                step={1}
                value={sleepFadeSeconds}
                aria-label={tr("Sleep fade-out seconds")}
                onChange={(e) => setSleepFadeSeconds(Number(e.target.value))}
                style={{ width: "100px" }}
              />
            </label>
          )}

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "0.84rem",
            }}
          >
            <Gauge size={15} />
            <span>{tr("Speed")}</span>
            <select
              value={playbackRate}
              aria-label={tr("Playback speed")}
              onChange={(e) => {
                const r = Number(e.target.value);
                setPlaybackRate(r);
                audioEngine.setPlaybackRate(r);
              }}
              style={{
                padding: "6px 10px",
                borderRadius: "10px",
                background: "rgba(0,0,0,0.45)",
                color: "white",
                border: "1px solid rgba(255,255,255,0.2)",
              }}
            >
              {/* A restored backup may hold a speed of its own. */}
              {![0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].includes(playbackRate) && <option value={playbackRate}>{playbackRate}x</option>}
              <option value={0.5}>0.5x</option>
              <option value={0.75}>0.75x</option>
              <option value={1}>1.0x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.5x</option>
              <option value={1.75}>1.75x</option>
              <option value={2}>2.0x</option>
            </select>
          </label>
        </div>
      </section>

      <StorageSettings />

      <ServiceKeys />

      <section
        className="glass-panel"
        style={{
          padding: "18px",
          borderRadius: "18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontWeight: 600 }}>{tr("Apply & Refresh UI")}</div>
          <div style={{ fontSize: "0.8rem", opacity: 0.72 }}>
            {tr("Reloads the page while keeping your playlists and favorites.")}
            <br />
            {tr("Version {version} — the browser and the installed app should show the same one.", { version: __MONKEY_BUILD_ID__ })}
          </div>
        </div>
        <button
          onClick={reloadPage}
          className="btn-glass"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "10px 16px",
            borderRadius: "12px",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          <RefreshCw size={15} /> {tr("Reload App")}
        </button>
      </section>
    </div>
  );
}

/** What matters away from Wi-Fi. */
function OnTheGo() {
  const { dataSaver, smartDownloads, setDataSaver, toggleSmartDownloads, offlineOnly, toggleOfflineOnly } = usePlayerStore(
    useShallow((s) => ({
      offlineOnly: s.offlineOnly,
      toggleOfflineOnly: s.toggleOfflineOnly,
      dataSaver: s.dataSaver,
      smartDownloads: s.smartDownloads,
      setDataSaver: s.setDataSaver,
      toggleSmartDownloads: s.toggleSmartDownloads,
    }))
  );
  return (
    <section
      className="glass-panel"
      aria-label={tr("On the go")}
      style={{ padding: "18px", borderRadius: "18px", display: "flex", flexDirection: "column", gap: "12px" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
        <Signal size={18} /> {tr("On the go")}
      </div>
      <Choices
        label={tr("Data saver")}
        options={[["off", tr("Off")], ["mobile", tr("On mobile data")], ["always", tr("Always")]]}
        value={dataSaver}
        onPick={setDataSaver}
      />
      <p style={{ fontSize: "0.76rem", opacity: 0.72, margin: 0 }}>
        {tr("Fetches a smaller version of each song, about half as much data. Songs you have downloaded use none.")}
      </p>
      <SettingToggle
        icon={<CloudOff size={16} />}
        label={tr("Offline Only")}
        sub={tr("Plays only what is downloaded, so music uses no data")}
        active={offlineOnly}
        onClick={toggleOfflineOnly}
      />
      <SettingToggle
        icon={<HardDriveDownload size={16} />}
        label={tr("Smart Downloads")}
        sub={tr("Saves your 25 most played songs. Waits for Wi-Fi")}
        active={smartDownloads}
        onClick={toggleSmartDownloads}
      />
      <p style={{ fontSize: "0.76rem", opacity: 0.72, margin: 0 }}>
        {tr("With no signal at all, Monkey Music moves on to your downloaded songs by itself.")}
      </p>
    </section>
  );
}

function SettingToggle({
  icon,
  label,
  sub,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  sub: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`btn-glass setting-toggle ${active ? "btn-glass-active" : ""}`}
      title={sub}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "10px",
        padding: "12px 14px",
        borderRadius: "14px",
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          minWidth: 0,
        }}
      >
        <div style={{ opacity: 0.88, flexShrink: 0 }}>{icon}</div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: "0.88rem", fontWeight: 700 }}>{label}</div>
          <div className="setting-sub" style={{ fontSize: "0.72rem", opacity: 0.72, marginTop: "2px" }}>
            {sub}
          </div>
        </div>
      </div>
      <span
        style={{
          fontSize: "0.72rem",
          fontWeight: 700,
          padding: "4px 8px",
          borderRadius: "999px",
          background: active ? "#6ee7b7" : "rgba(255,255,255,0.14)",
          color: active ? "#06110d" : "rgba(255,255,255,0.78)",
          flexShrink: 0,
        }}
      >
        {active ? tr("ON") : tr("OFF")}
      </span>
    </button>
  );
}
import {
  Sliders,
  Sparkles,
  Mic2,
  Activity,
  Volume2,
  Radio,
  GlassWater,
  LayoutGrid,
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
  CloudOff,
} from "lucide-react";
import { rateOf } from "../speed";
import { ServiceKeys } from "./ServiceKeys";
import { useShallow } from "zustand/react/shallow";
import { Choices } from "./Choices";
import { Users } from "./Users";
import { AppleSettings } from "./AppleDevice";
import { COLOR_CHOICES, INTENSITY_CHOICES, SCENE_CHOICES } from "../visualizer/options";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";

export function SettingsView() {
  const {
    showSpectrum,
    showLyrics,
    iosLiquidGlass,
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
      iosLiquidGlass: s.iosLiquidGlass,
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
    useShallow((s) => ({ visualScene: s.visualScene, visualColor: s.visualColor, visualIntensity: s.visualIntensity }))
  );
  const setVisuals = usePlayerStore((s) => s.setVisuals);

  function reloadPage() {
    window.location.reload();
  }

  return (
    <div
      className="settings-view"
      style={{
        maxWidth: "920px",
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
          Settings & Personalization
        </h1>
        <p style={{ opacity: 0.78, fontSize: "0.9rem" }}>
          Adjust iOS Liquid Glass transparency globally across every bar, card,
          and button, plus audio & fullscreen behavior.
        </p>
      </div>

      <Users />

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
          iOS Liquid Glass Transparency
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
            <span>Glass Clarity / Transparency</span>
            <span style={{ color: "#9ae6ff" }}>
              {glassClarity}% Clear{" "}
              {glassClarity >= 75
                ? "(Ultra Clear iOS)"
                : glassClarity >= 45
                ? "(Balanced Glass)"
                : "(Frosted)"}
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={glassClarity}
            aria-label="Glass clarity"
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
            <span>Frosted / Less Clear</span>
            <span>Crystal Clear / Lens-like</span>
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
              Live Glass Preview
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
              Button Glass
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
            label="iOS Liquid Glass Surfaces"
            sub="Specular borders, saturate boost, clear lens look"
            active={iosLiquidGlass}
            onClick={toggleIosLiquidGlass}
          />
          <SettingToggle
            icon={<LayoutGrid size={16} />}
            label="Compact Mode"
            sub="Small Home boxes, and tighter lists and settings everywhere"
            active={compactMode}
            onClick={toggleCompactMode}
          />
          <SettingToggle
            icon={<FastForward size={16} />}
            label="Preload Next Track"
            sub="Warm up next queued stream for smoother switching"
            active={preloadNext}
            onClick={togglePreloadNext}
          />
          <SettingToggle
            icon={<SkipForward size={16} />}
            label="Skip Silent Endings"
            sub="Start the next song when one ends in silence"
            active={skipSilence}
            onClick={toggleSkipSilence}
          />
          <SettingToggle
            icon={<MicOff size={16} />}
            label="Skip Talking Parts"
            sub="Jumps over spoken intros and outros in music videos (SponsorBlock data)"
            active={skipTalking}
            onClick={toggleSkipTalking}
          />
          <SettingToggle
            icon={<Mic2 size={16} />}
            label="Lyrics on the Lock Screen"
            sub="The line being sung shows there, and on a car's display"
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
          Visuals & Fullscreen Layout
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
            label="16-Band Spectrum Bars"
            sub="Desktop only (hidden automatically on phone)"
            active={showSpectrum}
            onClick={toggleShowSpectrum}
          />
          <SettingToggle
            icon={<Mic2 size={16} />}
            label="Lyrics Column in Fullscreen"
            sub="Auto-scrolls with singing; hides column when off"
            active={showLyrics}
            onClick={toggleShowLyrics}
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
          <Activity size={18} />
          Fluid Reactivity, Sleep Fade & Audio Engine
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
            label="Fluid Beat Reactivity"
            sub="Pulse background with bass & kick drums"
            active={enableBeat}
            onClick={toggleBeat}
          />
          <SettingToggle
            icon={<Volume2 size={16} />}
            label="Loudness Normalization"
            sub="Compressor evens track loudness and prevents clipping"
            active={normalizeAudio}
            onClick={toggleNormalizeAudio}
          />
          <SettingToggle
            icon={<Radio size={16} />}
            label="Autoplay Radio Mix"
            sub="Continue with similar tracks when queue ends"
            active={autoplayRadio}
            onClick={toggleAutoplayRadio}
          />
          <SettingToggle
            icon={<Ear size={16} />}
            label="Mono Audio"
            sub="Plays both channels in each ear, for one earbud or hearing in one ear"
            active={monoAudio}
            onClick={toggleMonoAudio}
          />
          <SettingToggle
            icon={<EyeOff size={16} />}
            label="Private Session"
            sub="Nothing you play or search is remembered until you turn it off or close Aura"
            active={privateSession}
            onClick={togglePrivateSession}
          />
          <SettingToggle
            icon={<HardDriveDownload size={16} />}
            label="Auto-Download Liked Songs"
            sub="Keeps your hearts playable without internet. Waits for Wi-Fi"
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
            label="Background animation"
            options={[["spiral", "Music Visualizer"], ["classic", "Classic"], ["off", "Off"]]}
            value={backgroundStyle}
            onPick={setBackgroundStyle}
          />
          {backgroundStyle === "spiral" && (
            <>
              <Choices label="Style" options={SCENE_CHOICES} value={visuals.visualScene} onPick={(visualScene) => setVisuals({ visualScene })} />
              <Choices label="Colors" options={COLOR_CHOICES} value={visuals.visualColor} onPick={(visualColor) => setVisuals({ visualColor })} />
              <Choices label="Reaction" options={INTENSITY_CHOICES} value={visuals.visualIntensity} onPick={(visualIntensity) => setVisuals({ visualIntensity })} />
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
            <span>Fluid Sensitivity ({fluidSensitivity.toFixed(2)}x)</span>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={fluidSensitivity}
              aria-label="Fluid sensitivity"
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
            <span>Dual-Deck Crossfade ({crossfadeSeconds}s)</span>
            <input
              type="range"
              min={0}
              max={10}
              step={1}
              value={crossfadeSeconds}
              aria-label="Dual-deck crossfade seconds"
              onChange={(e) => setCrossfadeSeconds(Number(e.target.value))}
              style={{ width: "110px" }}
            />
          </label>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "0.84rem",
            }}
          >
            <Moon size={15} />
            <span>Sleep Fade-Out ({sleepFadeSeconds}s)</span>
            <input
              type="range"
              min={0}
              max={15}
              step={1}
              value={sleepFadeSeconds}
              aria-label="Sleep fade-out seconds"
              onChange={(e) => setSleepFadeSeconds(Number(e.target.value))}
              style={{ width: "100px" }}
            />
          </label>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "0.84rem",
            }}
          >
            <Gauge size={15} />
            <span>Speed</span>
            <select
              value={playbackRate}
              aria-label="Playback speed"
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
          <div style={{ fontWeight: 600 }}>Apply & Refresh UI</div>
          <div style={{ fontSize: "0.8rem", opacity: 0.72 }}>
            Reloads the page while keeping your playlists and favorites.
            <br />
            Version {__AURA_BUILD_ID__} — the browser and the installed app should show the same one.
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
          <RefreshCw size={15} /> Reload App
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
      aria-label="On the go"
      style={{ padding: "18px", borderRadius: "18px", display: "flex", flexDirection: "column", gap: "12px" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
        <Signal size={18} /> On the go
      </div>
      <Choices
        label="Data saver"
        options={[["off", "Off"], ["mobile", "On mobile data"], ["always", "Always"]]}
        value={dataSaver}
        onPick={setDataSaver}
      />
      <p style={{ fontSize: "0.76rem", opacity: 0.72, margin: 0 }}>
        Fetches a smaller version of each song, about half as much data. Songs you have downloaded use none.
      </p>
      <SettingToggle
        icon={<CloudOff size={16} />}
        label="Offline Only"
        sub="Plays only what is downloaded, so music uses no data"
        active={offlineOnly}
        onClick={toggleOfflineOnly}
      />
      <SettingToggle
        icon={<HardDriveDownload size={16} />}
        label="Smart Downloads"
        sub="Saves your 25 most played songs. Waits for Wi-Fi"
        active={smartDownloads}
        onClick={toggleSmartDownloads}
      />
      <p style={{ fontSize: "0.76rem", opacity: 0.72, margin: 0 }}>
        With no signal at all, Aura moves on to your downloaded songs by itself.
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
        {active ? "ON" : "OFF"}
      </span>
    </button>
  );
}
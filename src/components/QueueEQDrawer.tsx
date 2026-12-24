import { useEffect, useState } from "react";
import { Reorder } from "framer-motion";
import {
  X,
  GripVertical,
  Trash2,
  Moon,
  Sliders,
  ListMusic,
  Play,
  Radio,
  Sparkles,
  Shuffle,
  CheckSquare,
  RefreshCw, ListPlus,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { EQ_PRESETS, usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { pushToast, pushUndo } from "../utils/toast";
import { ConfirmButton } from "./ConfirmButton";
import { MoreButton } from "./SongActions";
import { useUiStore } from "../store/ui";
import { cancelAlarm, setAlarm } from "../alarm";
import { songMenu } from "../songMenu";
import { useSelection } from "../useSelection";
import { inOrderOf } from "../utils/list";
import { BulkBar } from "./BulkBar";
import { BackgroundSounds } from "./BackgroundSounds";
import { tr, locale, said } from "../i18n";

const EQ_LABELS = ["32", "64", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];

interface QueueEQDrawerProps {
  tab: "queue" | "eq" | "fx";
  onTabChange: (tab: "queue" | "eq" | "fx") => void;
  onClose: () => void;
}

export function QueueEQDrawer({
  tab,
  onTabChange,
  onClose,
}: QueueEQDrawerProps) {
  const pick = useSelection();
  const {
    tracks,
    currentIndex,
    shuffle,
    smartShuffle,
    repeat,
    autoplayRadio,
    iosLiquidGlass,
    eqBands,
    eqPreset,
    reverbMix,
    stereoPan,
    sleepEndsAt,
    sleepAtTrackEnd,
    sleepAfterTrack,
    setQueueOrder,
    removeFromQueue,
    clearQueue,
    toggleAutoplayRadio,
    toggleShuffle,
    toggleSmartShuffle,
    setEQBand,
    applyEQPreset,
    customEqPresets,
    saveEQPreset,
    deleteEQPreset,
    setReverbMix,
    setStereoPan,
    startSleepTimer,
    clearSleepTimer,
    setCurrentIndex,
    setIsPlaying,
  } = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      currentIndex: s.currentIndex,
      shuffle: s.shuffle,
      smartShuffle: s.smartShuffle,
      repeat: s.repeat,
      autoplayRadio: s.autoplayRadio,
      iosLiquidGlass: s.iosLiquidGlass,
      eqBands: s.eqBands,
      eqPreset: s.eqPreset,
      reverbMix: s.reverbMix,
      stereoPan: s.stereoPan,
      sleepEndsAt: s.sleepEndsAt,
      sleepAtTrackEnd: s.sleepAtTrackEnd,
      sleepAfterTrack: s.sleepAfterTrack,
      setQueueOrder: s.setQueueOrder,
      removeFromQueue: s.removeFromQueue,
      clearQueue: s.clearQueue,
      toggleAutoplayRadio: s.toggleAutoplayRadio,
      toggleShuffle: s.toggleShuffle,
      toggleSmartShuffle: s.toggleSmartShuffle,
      setEQBand: s.setEQBand,
      applyEQPreset: s.applyEQPreset,
      customEqPresets: s.customEqPresets,
      saveEQPreset: s.saveEQPreset,
      deleteEQPreset: s.deleteEQPreset,
      setReverbMix: s.setReverbMix,
      setStereoPan: s.setStereoPan,
      startSleepTimer: s.startSleepTimer,
      clearSleepTimer: s.clearSleepTimer,
      setCurrentIndex: s.setCurrentIndex,
      setIsPlaying: s.setIsPlaying,
    }))
  );

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [presetName, setPresetName] = useState("");
  const alarmAt = useUiStore((s) => s.alarmAt);
  const [alarmTime, setAlarmTime] = useState("07:00");

  function handleSavePreset(e: React.SyntheticEvent) {
    e.preventDefault();
    const problem = saveEQPreset(presetName);
    if (problem) {
      pushToast(problem, "warn");
      return;
    }
    pushToast(tr("Saved \"{value}\"", { value: presetName.trim() }), "success");
    setPresetName("");
  }

  useEffect(() => {
    if (!sleepEndsAt) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sleepEndsAt]);

  const remainingMinutes = sleepEndsAt
    ? Math.max(0, Math.ceil((sleepEndsAt - nowTick) / 60000))
    : null;

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={tr("Queue, Equalizer and Effects")}
      className={iosLiquidGlass ? "liquid-glass-ios" : "glass-panel"}
      style={{
        width: "min(360px, 92vw)",
        maxHeight: "calc(100dvh - 32px)",
        borderRadius: "22px",
        padding: "18px 14px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
        <button
          onClick={() => onTabChange("queue")}
          className={`btn-glass ${tab === "queue" ? "btn-glass-active" : ""}`}
          style={tabBtn}
        >
          <ListMusic size={14} /> {tr("Queue")}
        </button>
        <button
          onClick={() => onTabChange("eq")}
          className={`btn-glass ${tab === "eq" ? "btn-glass-active" : ""}`}
          style={tabBtn}
        >
          <Sliders size={14} /> EQ
        </button>
        <button
          onClick={() => onTabChange("fx")}
          className={`btn-glass ${tab === "fx" ? "btn-glass-active" : ""}`}
          style={tabBtn}
        >
          <Sparkles size={14} /> FX
        </button>
        <button
          onClick={onClose}
          className="btn-glass"
          style={closeBtn}
          aria-label={tr("Close drawer")}
          title={tr("Close")}
        >
          <X size={15} />
        </button>
      </div>

      {audioEngine.direct && tab !== "queue" && (
        <p role="note" style={{ fontSize: "0.76rem", opacity: 0.8, margin: 0 }}>
          {tr("Off on this device so music keeps playing with the screen locked. To use these, turn on \"Equalizer\" under iPhone and iPad in Settings.")}
        </p>
      )}

      {tab === "queue" ? (
        <>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              padding: "8px 10px",
              borderRadius: "12px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.10)",
              fontSize: "0.76rem",
            }}
          >
            <button
              onClick={toggleAutoplayRadio}
              className={`btn-glass ${autoplayRadio ? "btn-glass-active" : ""}`}
              style={{
                ...miniPillBtn,
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Radio size={13} /> {autoplayRadio ? tr("Autoplay: ON") : tr("Autoplay: OFF")}
            </button>

            <button
              onClick={toggleShuffle}
              className={`btn-glass ${shuffle ? "btn-glass-active" : ""}`}
              style={{
                ...miniPillBtn,
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Shuffle size={13} /> {shuffle ? tr("Shuffle: ON") : tr("Shuffle: OFF")}
            </button>

            {tracks.length - currentIndex > 2 && (
              <button
                className="btn-glass"
                style={{ ...miniPillBtn, display: "flex", alignItems: "center", gap: "6px" }}
                title={tr("Shuffle the songs still to come again")}
                onClick={() => {
                  const before = tracks;
                  usePlayerStore.getState().reshuffleUpNext();
                  pushUndo(tr("Reshuffled what is next"), () => {
                    const player = usePlayerStore.getState();
                    player.setQueueOrder(inOrderOf(player.tracks, before));
                  });
                }}
              >
                <RefreshCw size={13} /> {tr("Reshuffle")}
              </button>
            )}

            {(tracks.length > 0 || pick.selecting) && (
              <button
                className={`btn-glass ${pick.selecting ? "btn-glass-active" : ""}`}
                aria-pressed={pick.selecting}
                style={{ ...miniPillBtn, display: "flex", alignItems: "center", gap: "6px" }}
                onClick={pick.selecting ? pick.stop : pick.start}
              >
                <CheckSquare size={13} /> {pick.selecting ? tr("Done") : tr("Select")}
              </button>
            )}

            {tracks.length > 1 && (
              <button
                className="btn-glass"
                style={{ ...miniPillBtn, display: "flex", alignItems: "center", gap: "6px" }}
                title={tr("Keep everything in the queue as a playlist")}
                onClick={() => {
                  const songs = [...new Map(tracks.filter((t) => t.source !== "radio").map((t) => [t.id, t])).values()];
                  const name = tr("Queue of {date}", { date: new Date().toLocaleDateString(locale(), { month: "short", day: "numeric" }) });
                  usePlayerStore.getState().createPlaylistWithTracks(name, songs);
                  pushToast(tr("Saved \"{name}\" to your playlists", { name }), "success");
                }}
              >
                <ListPlus size={13} /> {tr("Save queue")}
              </button>
            )}

            {tracks.length > 0 && (
              <ConfirmButton
                onConfirm={() => {
                  const before = { tracks, currentIndex };
                  clearQueue();
                  pick.stop();
                  const after = usePlayerStore.getState();
                  pushUndo(tr("Queue cleared"), () => usePlayerStore.getState().undoQueueRemoval(before, after));
                }}
                confirmLabel={tr("Clear all?")}
                className="btn-glass"
                style={{
                  ...miniPillBtn,
                  background: "rgba(255, 80, 100, 0.26)",
                  borderColor: "rgba(255, 120, 140, 0.55)",
                  color: "#ff9aab",
                }}
              >
                {tr("Clear")}
              </ConfirmButton>
            )}
          </div>

          {shuffle && (
            <button
              onClick={toggleSmartShuffle}
              className={`btn-glass ${smartShuffle ? "btn-glass-active" : ""}`}
              style={{
                padding: "8px 10px",
                borderRadius: "12px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "0.76rem",
                textAlign: "left",
                width: "100%",
              }}
              title={tr("When shuffle is on, Smart Shuffle favors your liked and most-played tracks")}
            >
              <Sparkles size={14} />
              <span style={{ flex: 1, minWidth: 0 }}>
                {smartShuffle ? tr("Smart Shuffle: ON") : tr("Smart Shuffle: OFF")}
                <span
                  style={{
                    display: "block",
                    fontSize: "0.66rem",
                    fontWeight: 500,
                    opacity: 0.65,
                  }}
                >
                  {smartShuffle
                    ? tr("Favors your liked + most-played tracks")
                    : tr("Pure random shuffle")}
                </span>
              </span>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  padding: "3px 8px",
                  borderRadius: "999px",
                  background: smartShuffle
                    ? "#6ee7b7"
                    : "rgba(255,255,255,0.14)",
                  color: smartShuffle ? "#06110d" : "rgba(255,255,255,0.78)",
                  flexShrink: 0,
                }}
              >
                {smartShuffle ? tr("ON") : tr("OFF")}
              </span>
            </button>
          )}

          <div
            style={{
              padding: "10px 12px",
              borderRadius: "12px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.10)",
              fontSize: "0.78rem",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                marginBottom: "8px",
              }}
            >
              <Moon size={14} /> {tr("Sleep Timer")}{" "}
              {remainingMinutes !== null ? tr("({remainingMinutes}m left)", { remainingMinutes }) : ""}
              {sleepAtTrackEnd ? tr("(end of song)") : ""}
            </div>
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {[15, 30, 60].map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    startSleepTimer(m);
                    pushToast(tr("Sleep timer set for {m}m", { m }), "info");
                  }}
                  className="btn-glass"
                  style={miniPillBtn}
                >
                  {m}m
                </button>
              ))}
              <button
                onClick={() => {
                  sleepAfterTrack();
                  pushToast(tr("Pausing when this song ends"), "info");
                }}
                className={`btn-glass ${sleepAtTrackEnd ? "btn-glass-active" : ""}`}
                style={miniPillBtn}
              >
                {tr("End of song")}
              </button>
              {(sleepEndsAt || sleepAtTrackEnd) && (
                <button
                  onClick={clearSleepTimer}
                  className="btn-glass"
                  style={{
                    ...miniPillBtn,
                    color: "#ff9aab",
                    borderColor: "rgba(255, 120, 140, 0.55)",
                    background: "rgba(255, 80, 100, 0.26)",
                  }}
                >
                  {tr("Off")}
                </button>
              )}
            </div>
          </div>

          <BackgroundSounds />

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "0.76rem" }}>
              <span style={{ opacity: 0.85 }}>{tr("Wake-up alarm")}</span>
              <input
                type="time"
                className="text-input"
                style={{ padding: "3px 8px", fontSize: "0.76rem" }}
                aria-label={tr("Alarm time")}
                value={alarmTime}
                onChange={(e) => setAlarmTime(e.target.value)}
              />
              {alarmAt ? (
                <button className="btn-glass btn-glass-active" style={miniPillBtn} onClick={cancelAlarm}>
                  {tr("Set for {time}: cancel", { time: new Date(alarmAt).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" }) })}
                </button>
              ) : (
                <button className="btn-glass" style={miniPillBtn} onClick={() => setAlarm(alarmTime)}>
                  {tr("Set")}
                </button>
              )}
            </div>

            <div
            style={{
              fontSize: "0.75rem",
              opacity: 0.68,
              paddingLeft: "4px",
            }}
          >
            {tr("Drag ⋮⋮ to reorder")} ({shuffle ? tr("Shuffle ON") : tr("In Order")} ·{" "}
            {repeat === "off" ? tr("Repeat: OFF") : repeat === "all" ? tr("Repeat: ALL") : tr("Repeat: ONE")})
          </div>

          <div
            style={{
              flex: 1,
              overflowY: "auto",
              minHeight: 0,
            }}
          >
            {pick.selecting && tracks.length > 0 && (
              <BulkBar
                chosen={tracks.filter((t) => pick.has(t.id))}
                total={tracks.length}
                onAll={(all) => pick.setMany(tracks.map((t) => t.id), all)}
                onRemove={() => {
                  const before = { tracks, currentIndex };
                  usePlayerStore.getState().removeFromQueueMany(new Set(tracks.filter((t) => pick.has(t.id)).map((t) => t.id)));
                  const after = usePlayerStore.getState();
                  pushUndo(tr("Removed from the queue"), () => usePlayerStore.getState().undoQueueRemoval(before, after));
                  pick.stop();
                }}
              />
            )}
            {tracks.length === 0 ? (
              <div
                style={{
                  fontSize: "0.8rem",
                  opacity: 0.65,
                  padding: "8px 4px",
                }}
              >
                {tr("Queue is empty.")}
              </div>
            ) : pick.selecting ? (
              <ul className="queue-pick">
                {tracks.map((track) => (
                  <li key={track.id}>
                    <label className="queue-row queue-pick-row">
                      <input type="checkbox" checked={pick.has(track.id)} onChange={() => pick.toggle(track.id)} />
                      <img src={track.coverUrl} alt="" loading="lazy" />
                      <span>
                        <b className="ellipsis">{track.title}</b>
                        <small className="ellipsis">{track.artist}</small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <Reorder.Group
                axis="y"
                values={tracks}
                onReorder={(next) => setQueueOrder(next as typeof tracks)}
                style={{
                  listStyle: "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {tracks.map((track, index) => {
                  const active = index === currentIndex;
                  return (
                    <Reorder.Item
                      key={track.id}
                      className="queue-row"
                      value={track}
                      whileDrag={{ scale: 1.03, zIndex: 10 }}
                      {...songMenu(track, { queueIndex: index })}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "8px",
                        borderRadius: "12px",
                        background: active
                          ? "rgba(255,255,255,0.18)"
                          : "rgba(0,0,0,0.22)",
                        border: active
                          ? "1px solid rgba(255,255,255,0.45)"
                          : "1px solid rgba(255,255,255,0.08)",
                        cursor: "grab",
                      }}
                    >
                      <GripVertical
                        size={15}
                        style={{ opacity: 0.5, flexShrink: 0 }}
                      />
                      <img
                        src={track.coverUrl}
                        alt=""
                        loading="lazy"
                        style={{
                          width: "38px",
                          height: "38px",
                          borderRadius: "8px",
                          objectFit: "cover",
                          flexShrink: 0,
                        }}
                      />
                      <div
                        onClick={() => {
                          void audioEngine.unlock();
                          setCurrentIndex(index);
                          setIsPlaying(true);
                        }}
                        style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                      >
                        <div
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {track.title}
                        </div>
                        <div
                          style={{
                            fontSize: "0.72rem",
                            opacity: 0.68,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {track.artist}
                        </div>
                      </div>
                      {active && (
                        <Play size={13} fill="white" style={{ opacity: 0.85 }} />
                      )}
                      <button
                        onClick={() => {
                          removeFromQueue(index);
                          pushUndo(tr("Removed from the queue"), () =>
                            usePlayerStore.getState().insertInQueue(track, index)
                          );
                        }}
                        className="btn-glass"
                        style={tinyIconBtn}
                        aria-label={tr("Remove from queue")}
                        title={tr("Remove")}
                      >
                        <Trash2 size={13} />
                      </button>
                      <MoreButton track={track} queueIndex={index} size={26} />
                    </Reorder.Item>
                  );
                })}
              </Reorder.Group>
            )}
          </div>
        </>
      ) : tab === "eq" ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            flex: 1,
            minHeight: 0,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {Object.keys(EQ_PRESETS).map((name) => (
              <button
                key={name}
                onClick={() => applyEQPreset(name)}
                className={`btn-glass ${
                  eqPreset === name ? "btn-glass-active" : ""
                }`}
                style={miniPillBtn}
              >
                {said(name)}
              </button>
            ))}
            {customEqPresets.map(({ name }) => (
              <span key={name} style={{ display: "inline-flex", gap: "2px", alignItems: "center" }}>
                <button
                  onClick={() => applyEQPreset(name)}
                  className={`btn-glass ${eqPreset === name ? "btn-glass-active" : ""}`}
                  style={miniPillBtn}
                >
                  {said(name)}
                </button>
                <ConfirmButton
                  onConfirm={() => deleteEQPreset(name)}
                  confirmLabel={tr("Delete?")}
                  className="btn-glass"
                  aria-label={tr("Delete preset {name}", { name: said(name) })}
                  title={tr("Delete preset {name}", { name: said(name) })}
                  style={tinyIconBtn}
                >
                  <X size={12} />
                </ConfirmButton>
              </span>
            ))}
          </div>

          <form onSubmit={handleSavePreset} style={{ display: "flex", gap: "6px" }}>
            <input
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              maxLength={30}
              aria-label={tr("Name for this sound")}
              placeholder={tr("Name this sound...")}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "7px 12px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(0,0,0,0.35)",
                color: "white",
                fontSize: "0.78rem",
              }}
            />
            <button type="submit" className="btn-glass" style={miniPillBtn} disabled={!presetName.trim()}>
              {tr("Save")}
            </button>
          </form>

          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "6px",
              padding: "12px 6px",
              borderRadius: "14px",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.10)",
            }}
          >
            {EQ_LABELS.map((label, i) => (
              <div
                key={label}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "6px",
                  flex: 1,
                }}
              >
                <span style={{ fontSize: "0.65rem", opacity: 0.72 }}>
                  {eqBands[i] > 0 ? `+${eqBands[i]}` : eqBands[i]}
                </span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={eqBands[i]}
                  aria-label={tr("EQ {label} Hz", { label })}
                  onChange={(e) => setEQBand(i, Number(e.target.value))}
                  style={{
                    writingMode: "vertical-lr",
                    direction: "rtl",
                    width: "22px",
                    height: "120px",
                  }}
                />
                <span style={{ fontSize: "0.65rem", opacity: 0.75 }}>
                  {label}
                </span>
              </div>
            ))}
          </div>
          <div
            style={{
              fontSize: "0.75rem",
              opacity: 0.68,
              textAlign: "center",
            }}
          >
            {tr("Active: {preset} (10-band equalizer)", { preset: said(eqPreset) })}
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            padding: "6px 2px",
          }}
        >
          <div
            style={{
              padding: "14px",
              borderRadius: "14px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.10)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.84rem",
                fontWeight: 700,
              }}
            >
              <span>{tr("Concert Hall Reverb (3D Space)")}</span>
              <span>{Math.round(reverbMix * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.02}
              value={reverbMix}
              aria-label={tr("Reverb mix")}
              onChange={(e) => setReverbMix(Number(e.target.value))}
              style={{ width: "100%" }}
            />
            <div style={{ fontSize: "0.74rem", opacity: 0.68 }}>
              {tr("Adds a realistic stereo impulse response hall around the track.")}
            </div>
          </div>

          <div
            style={{
              padding: "14px",
              borderRadius: "14px",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.10)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.84rem",
                fontWeight: 700,
              }}
            >
              <span>{tr("Stereo Pan / Balance")}</span>
              <span>
                {stereoPan === 0
                  ? tr("Center")
                  : stereoPan < 0
                  ? `L ${Math.round(Math.abs(stereoPan) * 100)}%`
                  : `R ${Math.round(stereoPan * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={stereoPan}
              aria-label={tr("Stereo pan")}
              onChange={(e) => setStereoPan(Number(e.target.value))}
              style={{ width: "100%" }}
            />
            <button
              onClick={() => {
                setReverbMix(0.14);
                setStereoPan(0);
                pushToast(tr("Spatial FX reset to studio default"), "info");
              }}
              className="btn-glass"
              style={{ ...miniPillBtn, width: "100%" }}
            >
              {tr("Reset Studio Default")}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}

const tabBtn: React.CSSProperties = {
  flex: 1,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "5px",
  padding: "7px 6px",
  borderRadius: "10px",
  fontSize: "0.76rem",
  fontWeight: 700,
};

const closeBtn: React.CSSProperties = {
  width: 30,
  height: 30,
  borderRadius: 9,
  padding: 0,
  flexShrink: 0,
};

const tinyIconBtn: React.CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 8,
  padding: 0,
  flexShrink: 0,
};

const miniPillBtn: React.CSSProperties = {
  padding: "5px 10px",
  borderRadius: "999px",
  fontSize: "0.72rem",
  fontWeight: 600,
  color: "#ffffff",
  whiteSpace: "nowrap",
};
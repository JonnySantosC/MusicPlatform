import { useEffect, useState } from "react";
import { HardDrive, Trash2, RefreshCw, Loader2, Music, CheckCircle2 } from "lucide-react";
import { usePlayerStore } from "../store/player";

interface CachedFile {
  id: string;
  fileName: string;
  size: number;
  modified: number;
}

function formatMB(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DownloadedView() {
  const { offlineOnly, toggleOfflineOnly } = usePlayerStore();
  const [cachedFiles, setCachedFiles] = useState<CachedFile[]>([]);
  const [loading, setLoading] = useState(false);

  async function loadList() {
    setLoading(true);
    try {
      const res = await fetch("/api/offline/list");
      const data = await res.json();
      setCachedFiles(data.files || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadList();
  }, []);

  async function handleDelete(id: string) {
    await fetch(`/api/offline/delete/${id}`);
    await loadList();
  }

  const totalBytes = cachedFiles.reduce((acc, f) => acc + f.size, 0);

  return (
    <div style={{ maxWidth: "960px", display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)", marginBottom: "6px", display: "flex", alignItems: "center", gap: "10px" }}>
            <HardDrive size={26} />
            Downloaded Offline
          </h1>
          <p style={{ opacity: 0.72, fontSize: "0.9rem" }}>
            Stored in <code>.offline-cache</code> ({formatMB(totalBytes)}).
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            onClick={toggleOfflineOnly}
            style={{
              ...pillBtn,
              background: offlineOnly ? "rgba(110,231,183,0.25)" : "rgba(255,255,255,0.08)",
              borderColor: offlineOnly ? "rgba(110,231,183,0.8)" : "rgba(255,255,255,0.2)",
            }}
          >
            <CheckCircle2 size={14} />
            Offline Only: {offlineOnly ? "ON" : "OFF"}
          </button>
          <button onClick={loadList} style={iconBtn} title="Refresh">
            {loading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          </button>
        </div>
      </div>

      {cachedFiles.length === 0 ? (
        <div className="glass-panel" style={{ padding: "28px", borderRadius: "18px", opacity: 0.75 }}>
          No downloaded tracks yet. Click the Download icon on any search result or right-click a track to keep it offline.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {cachedFiles.map((f) => (
            <div
              key={f.fileName}
              className="glass-panel"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "10px 14px",
                borderRadius: "14px",
                fontSize: "0.86rem",
              }}
            >
              <Music size={16} style={{ opacity: 0.78 }} />
              <span style={{ flex: 1, fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {f.fileName}
              </span>
              <span style={{ opacity: 0.72 }}>{formatMB(f.size)}</span>
              <button onClick={() => handleDelete(f.id)} style={iconBtn} title="Delete cached file">
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  background: "rgba(255,255,255,0.1)",
  border: "1px solid rgba(255,255,255,0.18)",
  color: "white",
  width: 32,
  height: 32,
  borderRadius: 9,
  display: "grid",
  placeItems: "center",
  cursor: "pointer",
};

const pillBtn: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "7px 12px",
  borderRadius: "999px",
  border: "1px solid rgba(255,255,255,0.2)",
  color: "white",
  fontSize: "0.78rem",
  fontWeight: 600,
  cursor: "pointer",
};
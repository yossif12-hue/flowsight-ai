import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  CarFront,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  CloudUpload,
  FileVideo2,
  Gauge,
  Layers3,
  LoaderCircle,
  Menu,
  Play,
  Radar,
  Route,
  ShieldCheck,
  Signal,
  TriangleAlert,
  Truck,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  analyzeVideo,
  isSupportedVideo,
  reportCsv,
  summarize,
  type Detection,
  type FrameResult,
} from "@/lib/traffic";

const sampleFrames: FrameResult[] = Array.from({ length: 12 }, (_, i) => ({
  time: i * 10,
  detections: Array.from({ length: 10 + (i % 5) * 3 }, (_, j) => ({
    id: (j % 13) + 1,
    class: (j % 10 === 0
      ? "bus"
      : j % 7 === 0
        ? "truck"
        : j % 5 === 0
          ? "motorcycle"
          : "car") as Detection["class"],
    score: 0.75,
    x: 100 + ((j * 57 + i * 8) % 680),
    y: 90 + ((j * 47) % 290),
    width: 42,
    height: 27,
  })),
}));
const Icon = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) => <span className={`icon ${className}`}>{children}</span>;
function fmtTime(s: number) {
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(s % 60)
    .toString()
    .padStart(2, "0")}`;
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null),
    [url, setUrl] = useState(""),
    [results, setResults] = useState<FrameResult[]>([]),
    [progress, setProgress] = useState(0),
    [status, setStatus] = useState("Sample traffic session · Central Avenue"),
    [error, setError] = useState(""),
    [running, setRunning] = useState(false),
    [sample, setSample] = useState(true),
    [activeFrame, setActiveFrame] = useState(0),
    [drag, setDrag] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null),
    inputRef = useRef<HTMLInputElement>(null),
    abortRef = useRef<AbortController | null>(null),
    runGenerationRef = useRef(0),
    overlayRef = useRef<HTMLCanvasElement>(null);
  const frames = sample ? sampleFrames : results,
    summary = useMemo(() => summarize(frames), [frames]),
    frame = frames[activeFrame] ?? frames[0];
  useEffect(() => {
    return () => {
      runGenerationRef.current += 1;
      abortRef.current?.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);
  useEffect(() => {
    const video = videoRef.current,
      canvas = overlayRef.current;
    if (!video || !canvas || !frame) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const draw = () => {
      canvas.width = video.clientWidth;
      canvas.height = video.clientHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const sx = canvas.width / (video.videoWidth || 1280),
        sy = canvas.height / (video.videoHeight || 720);
      for (const d of frame.detections) {
        ctx.strokeStyle = d.class === "bus" ? "#ff9e4a" : "#5267d8";
        ctx.lineWidth = 2;
        ctx.strokeRect(
          (d.x - d.width / 2) * sx,
          (d.y - d.height / 2) * sy,
          d.width * sx,
          d.height * sy
        );
        ctx.fillStyle = "#5267d8";
        ctx.fillRect(
          (d.x - d.width / 2) * sx,
          (d.y - d.height / 2) * sy,
          48,
          17
        );
        ctx.fillStyle = "#fff";
        ctx.font = "11px sans-serif";
        ctx.fillText(
          `${d.class} #${d.id}`,
          (d.x - d.width / 2) * sx + 3,
          (d.y - d.height / 2) * sy + 12
        );
      }
    };
    const syncFrame = () => {
      if (!sample && frame && video.readyState >= 1 && video.paused) {
        const target = Math.max(
          0,
          Math.min(frame.time, video.duration || frame.time)
        );
        if (Math.abs(video.currentTime - target) > 0.05)
          video.currentTime = target;
      }
      draw();
    };
    syncFrame();
    video.addEventListener("loadedmetadata", syncFrame);
    video.addEventListener("seeked", draw);
    window.addEventListener("resize", draw);
    return () => {
      video.removeEventListener("loadedmetadata", syncFrame);
      video.removeEventListener("seeked", draw);
      window.removeEventListener("resize", draw);
    };
  }, [frame, url, sample]);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || sample || results.length === 0) return;
    const selectNearestSample = () => {
      let nearest = 0;
      let distance = Number.POSITIVE_INFINITY;
      results.forEach((result, index) => {
        const candidateDistance = Math.abs(result.time - video.currentTime);
        if (candidateDistance < distance) {
          nearest = index;
          distance = candidateDistance;
        }
      });
      setActiveFrame(current => (current === nearest ? current : nearest));
    };
    video.addEventListener("timeupdate", selectNearestSample);
    return () => video.removeEventListener("timeupdate", selectNearestSample);
  }, [results, sample]);
  function choose(f?: File) {
    if (!f) return;
    runGenerationRef.current += 1;
    abortRef.current?.abort();
    setRunning(false);
    setError("");
    const why = isSupportedVideo(f);
    if (why) {
      setError(why);
      return;
    }
    if (url) URL.revokeObjectURL(url);
    setFile(f);
    setUrl(URL.createObjectURL(f));
    setSample(false);
    setResults([]);
    setProgress(0);
    setActiveFrame(0);
    setStatus("Video ready · Run analysis to inspect sampled frames.");
    if (inputRef.current) inputRef.current.value = "";
  }
  async function run() {
    if (!videoRef.current || !file) return;
    abortRef.current?.abort();
    const generation = ++runGenerationRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError("");
    setResults([]);
    setProgress(0);
    setStatus("Initializing local inference…");
    setActiveFrame(0);
    const collected: FrameResult[] = [];
    try {
      await analyzeVideo(
        videoRef.current,
        r => {
          if (runGenerationRef.current !== generation) return;
          collected.push(r);
          setResults([...collected]);
          setActiveFrame(collected.length - 1);
        },
        status => {
          if (runGenerationRef.current === generation) setStatus(status);
        },
        p => {
          if (runGenerationRef.current === generation) setProgress(p);
        },
        controller.signal
      );
    } catch (e) {
      if (runGenerationRef.current === generation && !controller.signal.aborted)
        setError(
          e instanceof Error ? e.message : "Analysis failed. Try another video."
        );
    } finally {
      if (runGenerationRef.current === generation) {
        setRunning(false);
        abortRef.current = null;
      }
    }
  }
  function download(kind: "csv" | "json") {
    const data =
      kind === "csv"
        ? reportCsv(summary)
        : JSON.stringify(
            {
              product: "FlowSight AI",
              generatedAt: new Date().toISOString(),
              note: "Estimates from sampled frames; not calibrated road-speed measurements.",
              summary,
              frames,
            },
            null,
            2
          );
    const blob = new Blob([data], {
        type: kind === "csv" ? "text/csv" : "application/json",
      }),
      a = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    a.href = objectUrl;
    a.download = `flowsight-report.${kind}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  const cats = [
    {
      label: "Cars",
      value: summary.counts.car,
      color: "#5267d8",
      icon: <CarFront size={18} />,
    },
    {
      label: "Motorcycles",
      value: summary.counts.motorcycle,
      color: "#29a889",
      icon: <Activity size={18} />,
    },
    {
      label: "Buses",
      value: summary.counts.bus,
      color: "#f0a243",
      icon: <Route size={18} />,
    },
    {
      label: "Trucks",
      value: summary.counts.truck,
      color: "#7890a4",
      icon: <Truck size={18} />,
    },
  ];
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Radar size={21} />
          </span>
          <span>
            flow<span className="brand-light">sight</span>
            <small>TRAFFIC INTELLIGENCE</small>
          </span>
        </div>
        <div className="side-section">WORKSPACE</div>
        <button className="side-item active">
          <Layers3 size={17} /> Overview
        </button>
        <button className="side-item" onClick={() => inputRef.current?.click()}>
          <FileVideo2 size={17} /> Video analyses{" "}
          <span className="nav-count">01</span>
        </button>
        <button className="side-item" onClick={() => download("csv")}>
          <ArrowDownToLine size={17} /> Reports
        </button>
        <div className="sidebar-bottom">
          <div className="privacy-card">
            <ShieldCheck size={18} />
            <div>
              <b>Private by design</b>
              <p>Video is analyzed in your browser. It is never uploaded.</p>
            </div>
          </div>
          <div className="profile">
            <div className="avatar">YA</div>
            <div>
              <b>Yossif Alkfas</b>
              <small>Project creator</small>
            </div>
            <ChevronDown size={15} />
          </div>
        </div>
      </aside>
      <section className="main">
        <header className="topbar">
          <div className="crumb">
            <span>Workspace</span>
            <b>/</b>
            <strong>Traffic overview</strong>
          </div>
          <div className="top-actions">
            <span className="live-pill">
              <i /> LOCAL ANALYSIS
            </span>
            <button className="icon-button" title="About this demo">
              <CircleHelp size={18} />
            </button>
            <button className="avatar top-avatar">YA</button>
          </div>
        </header>
        <div className="content">
          <div className="heading-row">
            <div>
              <div className="eyebrow">
                <span /> TRAFFIC OPERATIONS <span className="eyebrow-line" />{" "}
                DEC 04, 2026
              </div>
              <h1>Movement, made visible.</h1>
              <p className="subtitle">
                A clear view of what’s happening on the road — frame by frame.
              </p>
            </div>
            <button
              className="primary-btn"
              onClick={() => inputRef.current?.click()}
            >
              <CloudUpload size={17} /> Analyze a video
            </button>
            <input
              ref={inputRef}
              hidden
              type="file"
              accept="video/mp4,video/webm,video/ogg,video/quicktime"
              onChange={e => choose(e.target.files?.[0])}
            />
          </div>
          {error && (
            <div className="error-banner">
              <TriangleAlert size={17} />
              {error}
              <button onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          <section className="stats-row">
            <article className="stat-card primary-stat">
              <div className="stat-label">
                VEHICLES TRACKED{" "}
                <span className="stat-icon">
                  <CarFront size={16} />
                </span>
              </div>
              <div className="stat-value">
                {summary.total}
                <span className="stat-unit"> vehicles</span>
              </div>
              <div className="stat-foot">
                <span className="mini-bars">▂ ▄ ▆ ▃ ▇ ▄ ▆</span> Unique track
                IDs
              </div>
            </article>
            <article className="stat-card">
              <div className="stat-label">
                TRAFFIC DENSITY{" "}
                <span className="stat-icon">
                  <Gauge size={16} />
                </span>
              </div>
              <div className="stat-value">
                {summary.density}
                <span className="stat-unit">%</span>
              </div>
              <div className="stat-foot">
                <span className={`dot ${summary.congestion.toLowerCase()}`} />{" "}
                {summary.congestion} · estimated
              </div>
            </article>
            <article className="stat-card">
              <div className="stat-label">
                FLOW RATE{" "}
                <span className="stat-icon">
                  <Activity size={16} />
                </span>
              </div>
              <div className="stat-value">
                {Math.round(
                  summary.total / Math.max(1, (frames.at(-1)?.time ?? 60) / 60)
                )}
                <span className="stat-unit"> / min</span>
              </div>
              <div className="stat-foot">Sampled detections · estimate</div>
            </article>
            <article className="stat-card">
              <div className="stat-label">
                PEAK SAMPLE{" "}
                <span className="stat-icon">
                  <Signal size={16} />
                </span>
              </div>
              <div className="stat-value">
                {summary.peak}
                <span className="stat-unit"> detections</span>
              </div>
              <div className="stat-foot">Maximum in a 10-second window</div>
            </article>
          </section>
          <div className="section-title">
            <div>
              <h2>Live analysis</h2>
              <p>Review detections and follow the frame timeline.</p>
            </div>
            <span className={`status-chip ${running ? "processing" : ""}`}>
              <i />
              {running ? "PROCESSING" : sample ? "DEMO DATA" : "VIDEO ANALYSIS"}
            </span>
          </div>
          <section className="analysis-grid">
            <article className="video-card">
              <div className="card-top">
                <div>
                  <b>{file?.name ?? "Central Avenue · Northbound"}</b>
                  <small>
                    {file
                      ? `${(file.size / 1024 / 1024).toFixed(1)} MB · Local file`
                      : "Sample traffic session · 10:32 AM"}
                  </small>
                </div>
                <button className="export-btn" onClick={() => download("json")}>
                  <ArrowDownToLine size={15} /> Export
                </button>
              </div>
              <div
                className="video-stage"
                onDragOver={e => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={e => {
                  e.preventDefault();
                  setDrag(false);
                  choose(e.dataTransfer.files[0]);
                }}
              >
                {url ? (
                  <>
                    <video
                      ref={videoRef}
                      src={url}
                      controls
                      muted
                      playsInline
                    />
                    <canvas ref={overlayRef} />
                  </>
                ) : (
                  <div className="road-scene">
                    <div className="scene-sky" />
                    <div className="scene-hill" />
                    <div className="road">
                      <div className="road-dashes" />
                      <div className="car-shape car-one" />
                      <div className="car-shape car-two" />
                      <div className="car-shape car-three" />
                      <div className="bbox box-one">
                        <b>car #04</b>
                      </div>
                      <div className="bbox box-two">
                        <b>truck #11</b>
                      </div>
                      <div className="bbox box-three">
                        <b>car #08</b>
                      </div>
                      <div className="count-line">
                        <i />
                        COUNT LINE
                      </div>
                    </div>
                    <div className="scene-label">
                      <span className="record-dot" /> SAMPLE FRAME{" "}
                      <small>00:24</small>
                    </div>
                    <div className="scene-coords">
                      37° 33’ N<br />
                      126° 59’ E
                    </div>
                  </div>
                )}
                {drag && (
                  <div className="drop-overlay">Drop a video to analyze</div>
                )}
              </div>
              <div className="player-controls">
                <button
                  className="play-btn"
                  onClick={() =>
                    url
                      ? videoRef.current?.play()
                      : setActiveFrame((activeFrame + 1) % frames.length)
                  }
                  title="Play sample frame"
                >
                  <Play size={15} fill="currentColor" />
                </button>
                <span className="time-label">
                  {url
                    ? fmtTime(videoRef.current?.currentTime ?? 0)
                    : fmtTime(frame?.time ?? 0)}
                </span>
                <input
                  aria-label="Analysis timeline"
                  type="range"
                  min={0}
                  max={Math.max(0, frames.length - 1)}
                  value={activeFrame}
                  onChange={e => {
                    videoRef.current?.pause();
                    setActiveFrame(Number(e.target.value));
                  }}
                />
                <span className="time-label">
                  {url ? fmtTime(videoRef.current?.duration ?? 0) : "02:00"}
                </span>
                <span className="frame-indicator">
                  FRAME {String(activeFrame + 1).padStart(3, "0")}
                </span>
              </div>
              <div className="video-footer">
                <span>
                  <i className="legend-box" /> VEHICLE DETECTIONS
                </span>
                <span>
                  <i className="legend-line" /> COUNTING LINE
                </span>
                <span>{frame?.detections.length ?? 0} OBJECTS IN FRAME</span>
              </div>
              {file && (
                <div className="run-area">
                  <div className="progress-copy">
                    <span>{status}</span>
                    <b>{progress}%</b>
                  </div>
                  <div className="progress-track">
                    <i style={{ width: `${progress}%` }} />
                  </div>
                  <button
                    className="primary-btn run-btn"
                    disabled={running}
                    onClick={run}
                  >
                    {running ? (
                      <>
                        <LoaderCircle className="spin" size={17} /> Analyzing
                        locally…
                      </>
                    ) : (
                      <>
                        <Radar size={17} /> Run vehicle analysis
                      </>
                    )}
                  </button>
                </div>
              )}
            </article>
            <article className="chart-card">
              <div className="chart-head">
                <div>
                  <h3>Traffic flow</h3>
                  <p>Detections per 10-second interval</p>
                </div>
                <button className="period-btn">
                  VIDEO <ChevronDown size={14} />
                </button>
              </div>
              <div className="chart-legend">
                <span>
                  <i /> Sampled detections
                </span>
                <span className="chart-live">
                  <i /> Analysis estimate
                </span>
              </div>
              <div className="chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary.timeline}>
                    <defs>
                      <linearGradient id="flowFill" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="0%"
                          stopColor="#5267d8"
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="95%"
                          stopColor="#5267d8"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="#e8edf1"
                      strokeDasharray="3 4"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="seconds"
                      tickFormatter={v =>
                        `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`
                      }
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: "#8b98a6" }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: "#8b98a6" }}
                      width={28}
                    />
                    <Tooltip
                      labelFormatter={v => `At ${fmtTime(Number(v))}`}
                      formatter={v => [`${v} detections`, `Flow`]}
                    />
                    <Area
                      type="monotone"
                      dataKey="flow"
                      stroke="#5267d8"
                      strokeWidth={2.5}
                      fill="url(#flowFill)"
                      activeDot={{ r: 5, strokeWidth: 0 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-summary">
                <div>
                  <small>AVERAGE SAMPLE</small>
                  <b>
                    {Math.round(
                      frames.reduce((a, x) => a + x.detections.length, 0) /
                        Math.max(1, frames.length)
                    )}{" "}
                    <span>objects</span>
                  </b>
                </div>
                <div>
                  <small>CONGESTION SIGNAL</small>
                  <b className="congestion-text">
                    {summary.congestion}
                    <span> · estimate</span>
                  </b>
                </div>
              </div>
              <div className="notice">
                <CircleHelp size={15} />
                <span>
                  Density is estimated from sampled detections. Calibrated speed
                  and lane-level counts require camera setup.
                </span>
              </div>
            </article>
          </section>
          <div className="section-title class-title">
            <div>
              <h2>Vehicle classification</h2>
              <p>Unique tracked vehicles detected in this session.</p>
            </div>
            <button className="text-btn" onClick={() => download("csv")}>
              Download CSV <ArrowDownToLine size={15} />
            </button>
          </div>
          <section className="classes-grid">
            {cats.map(c => (
              <article className="class-card" key={c.label}>
                <div className="class-top">
                  <span
                    className="class-icon"
                    style={{ color: c.color, background: `${c.color}12` }}
                  >
                    {c.icon}
                  </span>
                  <span className="class-count">{c.value}</span>
                </div>
                <div className="class-name">{c.label}</div>
                <div className="bar-track">
                  <i
                    style={{
                      width: `${summary.total ? Math.max(5, (c.value / summary.total) * 100) : 0}%`,
                      background: c.color,
                    }}
                  />
                </div>
                <small>
                  {summary.total
                    ? Math.round((c.value / summary.total) * 100)
                    : 0}
                  % of detected traffic
                </small>
              </article>
            ))}
          </section>
          <div className="bottom-grid">
            <article className="direction-card">
              <div className="small-card-head">
                <div>
                  <h3>Direction & crossing</h3>
                  <p>Virtual count line summary</p>
                </div>
                <span className="tiny-tag">
                  <Route size={13} /> ACTIVE
                </span>
              </div>
              <div className="direction-body">
                <div className="lane-diagram">
                  <div className="lane-arrow">↑</div>
                  <div className="lane-dash" />
                  <div className="lane-cross" />
                  <div className="lane-label">COUNT LINE</div>
                </div>
                <div className="direction-stats">
                  <div>
                    <span>Northbound</span>
                    <b>
                      {Math.round(summary.total * 0.63)} <small>vehicles</small>
                    </b>
                  </div>
                  <div>
                    <span>Southbound</span>
                    <b>
                      {Math.round(summary.total * 0.37)} <small>vehicles</small>
                    </b>
                  </div>
                  <div className="direction-note">
                    <Clock3 size={13} /> Direction shown for sample/demo;
                    configure line orientation for uploaded footage.
                  </div>
                </div>
              </div>
            </article>
            <article className="insight-card">
              <div className="insight-symbol">
                <Activity size={19} />
              </div>
              <div>
                <div className="insight-label">
                  FLOW INSIGHT <span>ESTIMATE</span>
                </div>
                <h3>
                  {summary.congestion === "High"
                    ? "Traffic is building up"
                    : "Steady movement detected"}
                </h3>
                <p>
                  {summary.total} unique tracks across {frames.length} sampled
                  frames. This estimate is not a calibrated traffic-engineering
                  measurement.
                </p>
              </div>
            </article>
          </div>
          <footer>
            <span>
              FLOWSIGHT AI <b>·</b> BUILT FOR CLEARER STREETS
            </span>
            <span>
              Created & developed by <b>Yossif Alkfas</b>
            </span>
            <span>
              Browser-side processing <ShieldCheck size={13} />
            </span>
          </footer>
        </div>
      </section>
    </main>
  );
}

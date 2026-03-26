"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { toBlob } from "html-to-image";
import JSZip from "jszip";

type BackgroundOption = {
  id: string;
  label: string;
  image: string;
  width: number;
  height: number;
};

type InputItem = {
  title: string;
  author?: string;
  style?: string;
};

type RenderItem = InputItem & {
  backgroundId: string;
  backgroundLabel: string;
  image: string;
  width: number;
  height: number;
  filename: string;
};

const BACKGROUNDS: BackgroundOption[] = [
  { id: "green", label: "Green", image: "/backgrounds/green.png", width: 991, height: 701 },
  { id: "pink", label: "Pink", image: "/backgrounds/pink.png", width: 991, height: 701 },
  { id: "purple", label: "Purple", image: "/backgrounds/purple.png", width: 991, height: 701 },
  { id: "clouds", label: "Clouds", image: "/backgrounds/clouds.png", width: 1982, height: 1402 },
  { id: "blue", label: "Blue", image: "/backgrounds/blue.png", width: 1982, height: 1402 },
];

const SAMPLE_JSON = `[
  { "title": "I'm Building a Browser for Reverse Engineers", "author": "Veritas", "style": "green" },
  { "title": "The Rise of Antibots: Protecting the Web from Automated Threats", "style": "clouds" },
  { "title": "A calmer title on the blue background", "author": "Optional Author", "style": "blue" }
]`;

const sanitizeFilename = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "thumbnail";

const resolveBackground = (style?: string) => {
  if (!style?.trim()) {
    return null;
  }

  const normalized = style.trim().toLowerCase();

  return (
    BACKGROUNDS.find(
      (background) =>
        background.id === normalized || background.label.toLowerCase() === normalized,
    ) ??
    BACKGROUNDS.find((background) =>
      background.label.toLowerCase().includes(normalized),
    ) ??
    null
  );
};

const buildRenderItems = (items: InputItem[]) =>
  items.map((item) => {
    const background = resolveBackground(item.style);
    if (!background) {
      throw new Error(
        `Invalid style "${item.style}". Use green, pink, purple, clouds, or blue.`,
      );
    }

    return {
      ...item,
      backgroundId: background.id,
      backgroundLabel: background.label,
      image: background.image,
      width: background.width,
      height: background.height,
      filename: `${sanitizeFilename(item.title)}-${background.id}.png`,
    };
  });

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

function ThumbnailCanvas({
  item,
  register,
}: {
  item: RenderItem;
  register: (key: string, node: HTMLDivElement | null) => void;
}) {
  return (
    <div
      className="thumbnail"
      ref={(node) => register(item.filename, node)}
      style={{ aspectRatio: `${item.width} / ${item.height}` }}
    >
      <Image
        className="thumbnail-image"
        src={item.image}
        alt=""
        fill
        sizes="(max-width: 1024px) 100vw, 50vw"
        unoptimized
      />
      <div className="thumbnail-overlay" />
      <div className="thumbnail-copy">
        <h3>{item.title}</h3>
        {item.author ? <p>by {item.author}</p> : null}
      </div>
    </div>
  );
}

export default function Home() {
  const [mode, setMode] = useState<"manual" | "json">("manual");
  const [manual, setManual] = useState<InputItem>({
    title: "I'm Building a Browser for Reverse Engineers",
    author: "Veritas",
    style: "green",
  });
  const [jsonText, setJsonText] = useState(SAMPLE_JSON);
  const [jsonError, setJsonError] = useState("");
  const [items, setItems] = useState<RenderItem[]>([]);
  const [status, setStatus] = useState("Ready");
  const nodeMapRef = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    try {
      if (mode === "manual") {
        const nextItems = manual.title.trim()
          ? buildRenderItems([
              {
                title: manual.title.trim(),
                author: manual.author?.trim(),
                style: manual.style?.trim(),
              },
            ])
          : [];

        setItems(nextItems);
        setJsonError("");
        return;
      }

      const parsed = JSON.parse(jsonText) as InputItem[];
      if (!Array.isArray(parsed)) {
        throw new Error("JSON must be an array.");
      }

      const normalized = parsed.map((entry, index) => {
        if (!entry?.title?.trim()) {
          throw new Error(`Item ${index + 1} is missing a title.`);
        }

        if (!entry?.style?.trim()) {
          throw new Error(`Item ${index + 1} is missing a style.`);
        }

        return {
          title: entry.title.trim(),
          author: entry.author?.trim(),
          style: entry.style.trim(),
        };
      });

      setItems(buildRenderItems(normalized));
      setJsonError("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid JSON input.";
      setJsonError(message);
      setItems([]);
    }
  }, [jsonText, manual, mode]);

  const registerNode = (key: string, node: HTMLDivElement | null) => {
    nodeMapRef.current[key] = node;
  };

  const exportImages = async () => {
    if (!items.length) {
      setStatus("Nothing to export");
      return;
    }

    setStatus("Rendering PNGs...");

    try {
      const zip = new JSZip();

      for (const item of items) {
        const node = nodeMapRef.current[item.filename];
        if (!node) {
          throw new Error(`Missing preview node for ${item.filename}`);
        }

        const exportWidth = 1280;
        const exportHeight = Math.round((exportWidth * item.height) / item.width);
        const blob = await toBlob(node, {
          pixelRatio: 1,
          cacheBust: true,
          width: exportWidth,
          height: exportHeight,
        });

        if (!blob) {
          throw new Error(`Failed to render ${item.filename}`);
        }

        zip.file(item.filename, blob);
      }

      if (items.length === 1) {
        const file = zip.file(items[0].filename);
        if (!file) {
          throw new Error("Exported file not found.");
        }

        downloadBlob(await file.async("blob"), items[0].filename);
        setStatus(`Exported ${items[0].filename}`);
        return;
      }

      downloadBlob(await zip.generateAsync({ type: "blob" }), `thumbnails-${Date.now()}.zip`);
      setStatus(`Exported ${items.length} PNGs`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Export failed.";
      setStatus(message);
    }
  };

  return (
    <main className="page-shell">
      <section className="panel">
        <div className="intro">
          <span className="eyebrow">Simple batch thumbnail generator</span>
          <h1>Generate PNG thumbnails from manual fields or JSON.</h1>
          <p>
            Every item must choose one style. Manual mode exports one PNG. JSON mode exports one
            PNG per item.
          </p>
        </div>

        <div className="mode-toggle" role="tablist" aria-label="Input mode">
          <button
            className={mode === "manual" ? "active" : ""}
            onClick={() => setMode("manual")}
            type="button"
          >
            Manual
          </button>
          <button
            className={mode === "json" ? "active" : ""}
            onClick={() => setMode("json")}
            type="button"
          >
            JSON
          </button>
        </div>

        {mode === "manual" ? (
          <div className="form-grid">
            <label>
              Title
              <textarea
                rows={4}
                value={manual.title}
                onChange={(event) =>
                  setManual((current) => ({ ...current, title: event.target.value }))
                }
                placeholder="I'm Building a Browser for Reverse Engineers"
              />
            </label>
            <label>
              Author
              <input
                type="text"
                value={manual.author}
                onChange={(event) =>
                  setManual((current) => ({ ...current, author: event.target.value }))
                }
                placeholder="Veritas"
              />
            </label>
            <label>
              Style
              <select
                value={manual.style}
                onChange={(event) =>
                  setManual((current) => ({ ...current, style: event.target.value }))
                }
              >
                {BACKGROUNDS.map((background) => (
                  <option key={background.id} value={background.id}>
                    {background.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <label className="json-editor">
            JSON array
            <textarea
              rows={12}
              value={jsonText}
              onChange={(event) => setJsonText(event.target.value)}
              spellCheck={false}
            />
          </label>
        )}

        <div className="styles-row">
          {BACKGROUNDS.map((background) => (
            <span key={background.id}>{background.label}</span>
          ))}
        </div>

        {jsonError ? <p className="message error">{jsonError}</p> : null}

        <div className="actions">
          <button className="primary" type="button" onClick={exportImages}>
            Export {items.length || ""} {items.length === 1 ? "PNG" : "PNGs"}
          </button>
          <span className="message">{status}</span>
        </div>
      </section>

      <section className="preview-panel">
        <div className="preview-header">
          <h2>Live preview</h2>
          <p>{items.length} output{items.length === 1 ? "" : "s"}</p>
        </div>
        <div className="preview-grid">
          {items.length ? (
            items.map((item) => (
              <article key={item.filename} className="preview-card">
                <ThumbnailCanvas item={item} register={registerNode} />
                <div className="preview-meta">
                  <strong>{item.backgroundLabel}</strong>
                  <span>{item.filename}</span>
                </div>
              </article>
            ))
          ) : (
            <div className="empty-state">Add a title or paste JSON to generate previews here.</div>
          )}
        </div>
      </section>

      <div className="render-stage" aria-hidden="true">
        {items.map((item) => {
          const exportHeight = Math.round((1280 * item.height) / item.width);

          return (
            <div
              key={`hidden-wrap-${item.filename}`}
              style={{ width: "1280px", height: `${exportHeight}px` }}
            >
              <ThumbnailCanvas item={item} register={registerNode} />
            </div>
          );
        })}
      </div>
    </main>
  );
}

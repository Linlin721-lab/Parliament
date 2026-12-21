import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Copy, Download, MapPin, RotateCcw, Send, X } from "lucide-react";

export function ContextMenu({ menu, close }) {
  const box = useRef();
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!menu || !box.current) return;
    const rect = box.current.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(menu.x, window.innerWidth - rect.width - 8),
    );
    const top = Math.max(
      8,
      Math.min(menu.y, window.innerHeight - rect.height - 8),
    );
    setPos({ left, top });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    const onDown = (e) => {
      if (box.current && !box.current.contains(e.target)) close();
    };
    const onScroll = () => close();
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [menu, close]);
  if (!menu?.items?.length) return null;
  return (
    <div
      ref={box}
      className="ctxMenu"
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((item, idx) =>
        item.sep ? (
          <div key={"sep-" + idx} className="ctxSep" />
        ) : item.header ? (
          <div key={"hd-" + idx} className="ctxHeader">
            {item.header}
          </div>
        ) : (
          <button
            key={item.label + "-" + idx}
            type="button"
            role="menuitem"
            disabled={!!item.disabled}
            className={item.danger ? "danger" : ""}
            onClick={() => {
              close();
              item.fn?.();
            }}
          >
            <span className="grow">{item.label}</span>
            {item.hint && <small className="muted">{item.hint}</small>}
          </button>
        ),
      )}
    </div>
  );
}

export function CodeBlock({ children, onCopy }) {
  const preRef = useRef();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    const text = preRef.current?.innerText || "";
    if (!text) return;
    onCopy?.(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="codeWrap">
      <button
        type="button"
        className="codeCopy"
        title="复制代码"
        onClick={(e) => {
          e.stopPropagation();
          copy();
        }}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
        {copied ? "已复制" : "复制"}
      </button>
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}

export function ImageModal({ image, close, onDownload, onAnnotateSend }) {
  const [annotating, setAnnotating] = useState(false);
  const [pins, setPins] = useState([]);
  const imgRef = useRef();
  useEffect(() => {
    setAnnotating(false);
    setPins([]);
  }, [image?.src]);
  useEffect(() => {
    if (!image) return;
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [image, close]);
  if (!image) return null;
  const addPin = (e) => {
    if (!annotating || !imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
    setPins((old) => [...old, { id: Date.now() + old.length, x, y, note: "" }]);
  };
  const submitAnnotated = () => {
    const el = imgRef.current;
    if (!el || !pins.length || !onAnnotateSend) return;
    const w = el.naturalWidth || el.clientWidth || 800;
    const h = el.naturalHeight || el.clientHeight || 600;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(el, 0, 0, w, h);
    const r = Math.max(14, Math.min(28, Math.round(Math.min(w, h) * 0.024)));
    pins.forEach((p, idx) => {
      const cx = p.x * w;
      const cy = p.y * h;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = "#e11d48";
      ctx.fill();
      ctx.lineWidth = Math.max(2, r * 0.14);
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = `bold ${Math.round(r * 1.15)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), cx, cy + 1);
    });
    const body = canvas.toDataURL("image/png");
    const notesText = pins
      .map((p, i) => `图钉 #${i + 1}：${(p.note || "").trim() || "请查看此处"}`)
      .join("\n");
    const baseName = String(image.name || "image").replace(/\.[^.]+$/, "");
    onAnnotateSend({
      name: `${baseName}-annotated.png`,
      body,
      notesText,
    });
    close();
  };
  return (
    <div className="veil imgVeil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="imgModal">
        <div className="row imgBar">
          <b className="grow cut">{image.name}</b>
          {onAnnotateSend && (
            <button
              type="button"
              className={annotating ? "primary" : ""}
              onClick={() => setAnnotating((v) => !v)}
            >
              <MapPin size={15} /> {annotating ? "退出打标" : "打标批注"}
            </button>
          )}
          {pins.length > 0 && (
            <button type="button" onClick={() => setPins((old) => old.slice(0, -1))}>
              <RotateCcw size={14} /> 撤销图钉
            </button>
          )}
          <button type="button" onClick={() => onDownload(image.name, image.src)}>
            <Download size={16} /> 保存图片
          </button>
          <button type="button" title="关闭" onClick={close}>
            <X size={16} />
          </button>
        </div>
        <div className="imgStage">
          <div className={"imgWrap" + (annotating ? " annotating" : "")} onClick={addPin}>
            <img ref={imgRef} src={image.src} alt={image.name} />
            {pins.map((p, idx) => (
              <span
                key={p.id}
                className="imgPin"
                style={{ left: p.x * 100 + "%", top: p.y * 100 + "%" }}
              >
                {idx + 1}
              </span>
            ))}
          </div>
        </div>
        {(annotating || pins.length > 0) && (
          <div className="imgNotes">
            {!pins.length ? (
              <small className="muted">点击图片任意位置放置编号图钉，可为每处添加修改备注后回发到输入框。</small>
            ) : (
              <>
                <div className="imgPinList">
                  {pins.map((p, idx) => (
                    <div className="row" key={p.id}>
                      <span className="pinTag">#{idx + 1}</span>
                      <input
                        className="grow"
                        value={p.note}
                        placeholder="输入此处的修改意见或问题描述…"
                        onChange={(e) =>
                          setPins((old) =>
                            old.map((u) => (u.id === p.id ? { ...u, note: e.target.value } : u)),
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
                <div className="row" style={{ marginTop: 8 }}>
                  <span className="grow" />
                  <button type="button" onClick={() => setPins([])}>清空图钉</button>
                  <button type="button" className="primary" onClick={submitAnnotated}>
                    <Send size={14} /> 加入输入框（{pins.length} 处批注）
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

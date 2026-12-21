import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Copy, Download, X } from "lucide-react";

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

export function ImageModal({ image, close, onDownload }) {
  useEffect(() => {
    if (!image) return;
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [image, close]);
  if (!image) return null;
  return (
    <div className="veil imgVeil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="imgModal">
        <div className="row imgBar">
          <b className="grow cut">{image.name}</b>
          <button type="button" onClick={() => onDownload(image.name, image.src)}>
            <Download size={16} /> 保存图片
          </button>
          <button type="button" title="关闭" onClick={close}>
            <X size={16} />
          </button>
        </div>
        <div className="imgStage">
          <img src={image.src} alt={image.name} />
        </div>
      </div>
    </div>
  );
}

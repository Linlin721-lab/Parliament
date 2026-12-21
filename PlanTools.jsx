import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  Layers,
  PauseCircle,
  Pencil,
  Play,
  Quote,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from "lucide-react";

export function QueueTray({
  queue,
  paused,
  onMove,
  onEdit,
  onRemove,
  onSendNow,
  onMergeAll,
  onResume,
  onClear,
}) {
  if (!queue.length) return null;
  return (
    <div className={"queueTray" + (paused ? " paused" : "")}>
      <div className="row queueHead">
        <span className="grow">
          {paused ? (
            <>
              <PauseCircle size={13} style={{ verticalAlign: -2 }} /> 队列已因异常暂停 ·{" "}
              {queue.length} 条待发
            </>
          ) : (
            <>排队追问 · {queue.length} 条（本轮结束后自动发出）</>
          )}
        </span>
        {paused && (
          <button type="button" className="primary" onClick={onResume}>
            <Play size={12} /> 继续发送
          </button>
        )}
        {queue.length >= 2 && (
          <button type="button" onClick={onMergeAll} title="合并为一条消息立即发出">
            <Layers size={12} /> 合并发送
          </button>
        )}
        <button type="button" onClick={onClear} title="清空队列">
          清空
        </button>
      </div>
      <div className="queueList">
        {queue.map((item, idx) => (
          <div className="queueCard row" key={item.id}>
            <span className="queueIdx">{idx + 1}</span>
            <span className="grow cut" title={item.text}>
              {item.text || "（仅附件）"}
              {item.files?.length ? ` · ${item.files.length} 个附件` : ""}
            </span>
            <button type="button" title="上移" disabled={idx === 0} onClick={() => onMove(idx, -1)}>
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              title="下移"
              disabled={idx === queue.length - 1}
              onClick={() => onMove(idx, 1)}
            >
              <ArrowDown size={12} />
            </button>
            <button type="button" title="退回输入框编辑" onClick={() => onEdit(item.id)}>
              <Pencil size={12} />
            </button>
            <button type="button" title="立即插队发送" onClick={() => onSendNow(item.id)}>
              <Send size={12} />
            </button>
            <button type="button" title="移出队列" onClick={() => onRemove(item.id)}>
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SelectionQuote({ popup, onQuote, onCopy }) {
  if (!popup?.text) return null;
  return (
    <div
      className="selPop row"
      style={{ left: popup.x, top: popup.y }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button type="button" onClick={() => onQuote(popup.text)}>
        <Quote size={12} /> 引用到输入框
      </button>
      <button type="button" onClick={() => onCopy(popup.text)}>
        复制
      </button>
    </div>
  );
}

export function MessageRail({ messages, pretty, onJump }) {
  const marks = messages
    .filter((v) => !v.revoked && (v.author === "me" || v.pinned || v.pack))
    .slice(-36);
  if (marks.length < 3) return null;
  return (
    <div className="msgRail" aria-label="消息导航轨">
      {marks.map((m, i) => (
        <button
          key={m.id}
          type="button"
          className={
            "railDot" + (m.pinned ? " pinned" : m.pack ? " pack" : "")
          }
          title={`#${i + 1} ${pretty(m.display || m.text).slice(0, 80)}`}
          onClick={() => onJump(m.id)}
        />
      ))}
    </div>
  );
}

export function MemoryPanel({ room, members, call, say }) {
  const [text, setText] = useState(room.memoryMd || "");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setText(room.memoryMd || "");
  }, [room.id, room.memoryMd]);
  const dirty = text !== (room.memoryMd || "");
  const sessions = room.sessions || {};
  const activeSessions = Object.entries(sessions).filter(([, s]) => s?.sessionId);
  const saveNow = async () => {
    setSaving(true);
    try {
      await call("saveMemory", { roomId: room.id, memoryMd: text });
      say("已保存本群长期记忆（MEMORY.md）");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="memPanel">
      <div className="row">
        <b className="grow">长期项目记忆 · MEMORY.md</b>
        <button
          type="button"
          className={dirty ? "primary" : ""}
          disabled={!dirty || saving}
          onClick={saveNow}
        >
          <Save size={13} /> {saving ? "保存中" : "保存"}
        </button>
      </div>
      <small className="muted">
        记录架构红线、技术栈偏好与已拍板决策，新讨论和持久会话更新时自动注入给 AI 参谋。
      </small>
      <textarea
        className="memArea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"例如：\n- 本项目使用 Electron + React + SQLite，保持轻量单仓\n- 严禁修改生产数据库或密钥配置文件\n- 所有方案必须核对真实文件路径后给出验收标准"}
      />
      <div className="row" style={{ marginTop: 6 }}>
        <small className="grow muted">{text.length} / 30000 字</small>
        {text && (
          <button
            type="button"
            onClick={() => {
              if (!confirm("清空本群长期记忆？")) return;
              setText("");
              call("saveMemory", { roomId: room.id, memoryMd: "" }).then(() =>
                say("已清空长期记忆"),
              );
            }}
          >
            清空
          </button>
        )}
      </div>
      <div className="memSessions">
        <div className="row">
          <b className="grow">成员持久会话（{activeSessions.length}）</b>
          {activeSessions.length > 0 && (
            <button
              type="button"
              title="重置本群所有成员的底层持久会话，下次发言将重新发送完整上下文"
              onClick={() =>
                call("resetSessions", { roomId: room.id }).then(() =>
                  say("已重置所有成员持久会话"),
                )
              }
            >
              <RotateCcw size={12} /> 全部重置
            </button>
          )}
        </div>
        {!activeSessions.length ? (
          <small className="muted">
            Codex、Antigravity 与 Gemini Web 支持按成员续聊。重置后下次发言会新建对话，不会删除网页历史。
          </small>
        ) : (
          activeSessions.map(([mid, s]) => {
            const m = members.find((v) => v.id === mid);
            return (
              <div className="row memSessionRow" key={mid}>
                <span className="grow cut" title={s.sessionId}>
                  {m?.name || mid} · <small className="muted">{s.sessionId.slice(0, 10)}</small>
                </span>
                <button
                  type="button"
                  title="重置该成员会话"
                  onClick={() =>
                    call("resetSessions", { roomId: room.id, memberId: mid }).then(() =>
                      say(`已重置「${m?.name || mid}」的持久会话`),
                    )
                  }
                >
                  <CornerDownLeft size={12} /> 重置
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

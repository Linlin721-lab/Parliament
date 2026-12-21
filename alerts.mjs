export function createAlerts({
  tray,
  win,
  normal,
  highlight,
  play,
  clock = Date.now,
}) {
  let interval,
    bright = false,
    lastSound = -Infinity,
    lastComplete = -Infinity,
    count = 0;
  function toggle() {
    bright = !bright;
    tray.setImage(bright ? highlight : normal);
  }
  function stop() {
    if (!interval) return;
    clearInterval(interval);
    interval = null;
    if (bright) toggle();
    if (!win.isDestroyed()) win.flashFrame(false);
  }
  return {
    incoming(report) {
      const now = clock();
      const done = report === "任务待验收" || report === "文件提案待审批";
      if (now - (done ? lastComplete : lastSound) >= 1500) {
        if (done) lastComplete = now;
        lastSound = now;
        play(done ? "complete" : "message");
      }
    },
    sync(rooms) {
      const total = rooms.reduce(
        (n, r) => n + (r.quiet ? 0 : r.unread || 0),
        0,
      );
      if (count === total) return;
      count = total;
      tray.setToolTip(
        total ? "议会 · " + total + " 条未读消息" : "议会 Parliament",
      );
      if (!total) return stop();
      if (interval) return;
      toggle();
      interval = setInterval(toggle, 600);
      if (!win.isFocused() && win.isVisible()) win.flashFrame(true);
    },
    stop,
  };
}

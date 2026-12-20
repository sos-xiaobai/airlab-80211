/* ============================================================
   AIRLAB · interaction layer
   Vanilla JS. No network requests, no external dependencies.
   ============================================================ */

(function () {
  "use strict";

  const DATA = window.WIFI_LAB;
  if (!DATA) {
    console.error("AIRLAB: data.js was not loaded before app.js");
    return;
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatTime(t) {
    return `${Math.round(t)} µs`;
  }

  function rgba(hex, alpha) {
    const h = hex.replace("#", "");
    const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    const n = parseInt(full, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function random() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomInt(random, min, max) {
    return min + Math.floor(random() * (max - min + 1));
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let result = text;
    while (result.length > 1 && ctx.measureText(result + "…").width > maxWidth) {
      result = result.slice(0, -1);
    }
    return result + "…";
  }

  function formatSeconds(value) {
    return `${Number(value).toFixed(1)} s`;
  }

  function formatSegmentTime(value) {
    return `${Number(value).toFixed(2)} s`;
  }

  /* A small time-based transport shared by the multi-user and Block Ack labs.
     It intentionally mirrors the air-contention lab's controls: play/pause,
     previous/next phase, replay, speed, and a scrubbable timeline. */
  function createTimelinePlayer(options) {
    const controls = options.controls || {};
    let duration = Number(options.duration) || 9;
    let steps = Array.isArray(options.steps) ? options.steps.slice() : [];
    let speed = Number(options.speed) || 1;
    let time = 0;
    let playing = false;
    let rafId = 0;
    let lastTs = 0;
    const onChange = options.onChange || (() => {});

    const formatSpeed = (value) =>
      `${Number(value).toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}×`;

    function phaseIndexAt(t) {
      let index = 0;
      for (let i = 0; i < steps.length; i += 1) {
        if (steps[i].at <= t + 0.001) index = i;
        else break;
      }
      return index;
    }

    function sync() {
      if (controls.scrub) {
        controls.scrub.max = String(duration);
        controls.scrub.value = String(time);
        controls.scrub.style.setProperty("--scrub-progress", `${(duration ? time / duration : 0) * 100}%`);
      }
      if (controls.time) {
        controls.time.textContent = `${formatSeconds(time)} / ${formatSeconds(duration)}`;
      }
      if (controls.play) {
        controls.play.classList.toggle("is-playing", playing);
        controls.play.setAttribute("aria-label", playing ? "暂停" : "播放");
        controls.play.title = playing ? "暂停" : "播放";
      }
      if (controls.speedRange) controls.speedRange.value = String(speed);
      if (controls.speedLabel) controls.speedLabel.textContent = formatSpeed(speed);
    }

    function emit() {
      sync();
      onChange(time, { playing, duration, phaseIndex: phaseIndexAt(time) });
    }

    function cancelLoop() {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastTs = 0;
    }

    function pause() {
      if (!playing) return;
      playing = false;
      cancelLoop();
      emit();
    }

    function play() {
      if (playing) return;
      if (time >= duration - 0.001) time = 0;
      playing = true;
      lastTs = 0;
      cancelLoop();
      rafId = requestAnimationFrame(tick);
      emit();
    }

    function tick(ts) {
      if (!playing) return;
      if (!lastTs) lastTs = ts;
      const delta = Math.min(ts - lastTs, 80);
      lastTs = ts;
      time += (delta / 1000) * speed;
      if (time >= duration) {
        time = duration;
        playing = false;
        cancelLoop();
        emit();
        return;
      }
      emit();
      rafId = requestAnimationFrame(tick);
    }

    function seek(nextTime) {
      playing = false;
      cancelLoop();
      time = clamp(Number(nextTime) || 0, 0, duration);
      emit();
    }

    function step(direction) {
      playing = false;
      cancelLoop();
      const points = steps.map((stepItem) => stepItem.at).sort((a, b) => a - b);
      let target = direction > 0 ? duration : 0;
      if (direction > 0) {
        const next = points.find((point) => point > time + 0.03);
        target = next == null ? duration : next;
      } else {
        const previous = [...points].reverse().find((point) => point < time - 0.03);
        target = previous == null ? 0 : previous;
      }
      time = clamp(target, 0, duration);
      emit();
    }

    function replay() {
      playing = false;
      cancelLoop();
      time = 0;
      emit();
    }

    function setConfig(next) {
      duration = Number(next.duration ?? duration) || duration;
      steps = Array.isArray(next.steps) ? next.steps.slice() : steps;
      if (next.reset !== false) {
        time = 0;
        playing = false;
        cancelLoop();
      }
      if (next.speed != null) speed = Number(next.speed);
      sync();
      emit();
    }

    controls.play?.addEventListener("click", () => {
      if (playing) pause();
      else play();
    });
    controls.prev?.addEventListener("click", () => step(-1));
    controls.next?.addEventListener("click", () => step(1));
    controls.replay?.addEventListener("click", replay);
    controls.scrub?.addEventListener("input", () => {
      playing = false;
      cancelLoop();
      time = clamp(Number(controls.scrub.value), 0, duration);
      emit();
    });
    controls.speedRange?.addEventListener("input", () => {
      speed = Number(controls.speedRange.value);
      sync();
    });

    sync();
    emit();

    return {
      play,
      pause,
      seek,
      step,
      replay,
      setConfig,
      getTime: () => time,
      isPlaying: () => playing,
      phaseIndex: () => phaseIndexAt(time),
    };
  }

  const frameKindColor = {
    control: "#ffc16b",
    data: "#79b8ff",
    ack: "#79e6a4",
    rx: "#bca1ff",
    sounding: "#ee8fdd",
    trigger: "#ee8fdd",
    ba: "#79e6a4",
  };

  const gapKindMeta = {
    access: { label: "AIFS + BO", legend: "接入：AIFS + 退避" },
    sifs: { label: "SIFS", legend: "SIFS：短帧间间隔" },
    process: { label: "处理 / 调度", legend: "处理 / 调度：非固定间隔" },
    idle: { label: "教学留白", legend: "留白：没有空口事件" },
    timeout: { label: "ACK 超时", legend: "ACK 超时：等待确认" },
    nav: { label: "NAV", legend: "NAV：虚拟占用" },
  };

  const timelineFrameNotes = {
    TRIGGER: "控制帧：User Info 指定 RU/MCS/SS，不承载用户数据",
    "TB PPDU": "上行数据 PPDU；RU/MCS 来自 Trigger，不需要 EHT-SIG",
    "TB PPDU + SS": "上行数据 PPDU；RU 与空间流都由 Trigger 调度",
    "MULTI-STA BA": "确认帧：一个 BA 同时覆盖多个 STA",
    "EHT MU PPDU": "下行 MU PPDU：多个 RU 在同一 PPDU 内并行",
    "MU PPDU": "下行多用户 PPDU；多用户复用发生在空间/频率维度",
    NDPA: "Sounding 公告：告诉 STA 接下来做信道探测",
    NDP: "Null Data Packet：无用户数据，用前导帮助 STA 估计信道",
    "CSI REPORT": "STA 回传 CSI/波束成形反馈；不是普通用户数据",
    RX: "接收侧状态：与 AP 的 PPDU 同一时刻发生，不是另一帧独立发射",
    "ACK / BA": "确认帧；多个 STA 的确认被错开绘制，真实时序由 Ack Policy 决定",
    "A-MPDU": "聚合 PPDU：一个 PSDU 内包含多个 MPDU",
    "BA①": "Block Ack：Starting Sequence + 位图标出缺口",
    RETRY: "只重传缺口 MPDU；SN 不变，Retry 位置 1",
    "BA②": "后续 BA：位图补齐后允许窗口前移",
    M1: "EAPOL-Key M1：AP → STA，ANonce；无 MIC；Key Data 可空或带 PMKID，不含 GTK",
    M2: "EAPOL-Key M2：STA → AP，SNonce + MIC（+ RSNE / RSNXE）；确认拥有 PMK",
    M3: "EAPOL-Key M3：AP → STA，ANonce + MIC + GTK（KEK 加密的 Key Data）；Install=1",
    M4: "EAPOL-Key M4：STA → AP，MIC 确认；通常无 Key Data",
    ACK: "普通单播 ACK：SIFS 后的这一跳确认；EAPOL-Key 也是 802.11 数据帧，同样要走竞争/确认",
    "PROTECTED DATA": "示例：第一帧受保护 DATA；Protected=1，帧体由 TK 保护",
  };

  function timelineFrameNote(label) {
    if (!label) return "";
    if (timelineFrameNotes[label]) return timelineFrameNotes[label];
    const matched = Object.keys(timelineFrameNotes)
      .sort((a, b) => b.length - a.length)
      .find((key) => label.startsWith(key));
    return matched ? timelineFrameNotes[matched] : "";
  }

  function renderFrameTimeline(container, scenario, onFrameClick) {
    if (!container) return;
    const { duration, lanes, frames } = scenario;
    const gaps = (scenario.gaps || []).slice().sort((a, b) => a.start - b.start);
    container.dataset.duration = String(duration);
    const gapKinds = [...new Set(gaps.map((gap) => gap.kind).filter(Boolean))];
    container.innerHTML = `
      <div class="ft-head">
        <span class="ft-title">FRAME TIMELINE / 空口时序</span>
        <span class="ft-hint">点击帧块跳到该阶段 · 虚拟时间，间隔长度仅示意</span>
      </div>
      <div class="ft-axis-row">
        <span class="ft-axis-label"></span>
        <div class="ft-axis">
          ${[0, 0.25, 0.5, 0.75, 1]
            .map((fraction) => `<span>${formatSeconds(duration * fraction)}</span>`)
            .join("")}
        </div>
      </div>
      <div class="ft-body">
        ${
          gaps.length
            ? `<div class="ft-interval-row">
                <div class="ft-lane-label ft-interval-label"><span>空口间隔</span><small>不是帧</small></div>
                <div class="ft-track ft-interval-track">
                  <div class="ft-cursor" aria-hidden="true"></div>
                  ${gaps
                    .map((gap, index) => {
                      const left = (gap.start / duration) * 100;
                      const width = Math.max(((gap.end - gap.start) / duration) * 100, 0.8);
                      return `<button type="button" class="ft-gap ft-gap-${esc(gap.kind || "idle")}" data-gap-index="${index}" data-start="${gap.start}" data-end="${gap.end}" style="left:${left}%;width:${width}%" title="${esc(`${gap.label || ""} · ${gap.desc || ""}`)}" aria-label="${esc(`${gap.label || ""}，${gap.desc || ""}`)}"><span>${esc(gap.short || gap.label || "")}</span></button>`;
                    })
                    .join("")}
                </div>
              </div>`
            : ""
        }
        ${lanes
          .map((lane) => {
            const laneFrames = frames
              .filter((frame) => frame.lane === lane.id)
              .sort((a, b) => a.start - b.start);
            return `
              <div class="ft-lane" data-lane="${esc(lane.id)}">
                <div class="ft-lane-label">
                  <span class="ft-lane-dot" style="background:${lane.color}"></span>
                  <span>${esc(lane.label)}</span>
                  ${lane.sub ? `<small>${esc(lane.sub)}</small>` : ""}
                </div>
                <div class="ft-track">
                  <div class="ft-cursor" aria-hidden="true"></div>
                  ${laneFrames
                    .map((frame) => {
                      const color = frame.color || frameKindColor[frame.kind] || "#79b8ff";
                      const left = (frame.start / duration) * 100;
                      const width = Math.max(((frame.end - frame.start) / duration) * 100, 1.6);
                      const segments = frame.segments
                        ? `<span class="ft-segments">${frame.segments
                            .map(
                              (segment) =>
                                `<i style="flex:${segment.weight || 1};background:${segment.color}"></i>`
                            )
                            .join("")}</span>`
                        : "";
                      const layers = frame.layers
                        ? `<span class="ft-layers">${frame.layers
                            .map(
                              (layer) =>
                                `<i style="background:${layer.color}" title="${esc(layer.label)}"></i>`
                            )
                            .join("")}</span>`
                        : "";
                      return `<button type="button" class="ft-frame ft-kind-${esc(
                        frame.kind || "data"
                      )} ${frame.rx ? "is-rx" : ""}" data-frame-id="${esc(frame.id)}" data-start="${frame.start}" data-end="${frame.end}" style="left:${left}%;width:${width}%;--ft-color:${color}" title="${esc(
                        `${frame.label} · ${frame.sub || ""}`
                      )}" aria-label="${esc(`${frame.label}，${frame.sub || ""}`)}">
                        <span class="ft-frame-label">${esc(frame.label)}</span>
                        ${frame.sub ? `<span class="ft-frame-sub">${esc(frame.sub)}</span>` : ""}
                        ${segments}
                        ${layers}
                      </button>`;
                    })
                    .join("")}
                </div>
              </div>`;
          })
          .join("")}
      </div>
      <div class="ft-legend">
        <span><i class="ft-legend-active"></i>当前阶段</span>
        <span><i class="ft-legend-past"></i>已发生</span>
        <span><i class="ft-legend-future"></i>尚未发生</span>
        <span><i class="ft-legend-rx"></i>接收</span>
      </div>
      ${
        gapKinds.length
          ? `<div class="ft-gap-legend"><span class="ft-gap-legend-label">间隔类型</span>${gapKinds
              .map((kind) => `<span><i class="ft-gap-swatch ft-gap-${esc(kind)}"></i>${esc(gapKindMeta[kind]?.legend || kind)}</span>`)
              .join("")}</div>`
          : ""
      }`;

    container.querySelectorAll(".ft-frame").forEach((button) => {
      button.addEventListener("click", () => {
        const frame = frames.find((item) => item.id === button.dataset.frameId);
        if (frame && onFrameClick) onFrameClick(frame);
      });
    });
    container.querySelectorAll(".ft-gap").forEach((button) => {
      button.addEventListener("click", () => {
        const gap = gaps[Number(button.dataset.gapIndex)];
        if (gap && onFrameClick) onFrameClick({ ...gap, start: gap.start, end: gap.end, label: gap.label });
      });
    });
    updateFrameTimeline(container, 0);
  }

  function updateFrameTimeline(container, time) {
    if (!container) return;
    const duration = Number(container.dataset.duration) || 1;
    const progress = clamp(time / duration, 0, 1);
    container.querySelectorAll(".ft-cursor").forEach((cursor) => {
      cursor.style.left = `${progress * 100}%`;
    });
    container.querySelectorAll(".ft-frame").forEach((button) => {
      const start = Number(button.dataset.start);
      const end = Number(button.dataset.end);
      const future = time < start - 0.001;
      const active = time >= start - 0.001 && time < end;
      const past = time >= end;
      button.classList.toggle("is-future", future);
      button.classList.toggle("is-active", active);
      button.classList.toggle("is-past", past);
    });
    container.querySelectorAll(".ft-gap").forEach((button) => {
      const start = Number(button.dataset.start);
      const end = Number(button.dataset.end);
      button.classList.toggle("is-future", time < start - 0.001);
      button.classList.toggle("is-active", time >= start - 0.001 && time < end);
      button.classList.toggle("is-past", time >= end);
    });
    container.querySelectorAll(".ft-lane").forEach((lane) => {
      const active = lane.querySelector(".ft-frame.is-active");
      lane.classList.toggle("is-active", Boolean(active));
    });
  }

  function renderTimelineSegments(container, scenario, onSeek) {
    if (!container) return;
    const laneName = (id) => scenario.lanes.find((lane) => lane.id === id)?.label || id;
    const entries = [];
    (scenario.gaps || []).forEach((gap) => {
      const title = gap.label || gap.short || "空口间隔";
      entries.push({
        type: "gap",
        kind: gap.kind || "idle",
        start: gap.start,
        end: gap.end,
        title,
        meta: gap.real && gap.real !== title ? gap.real : "非帧间隔",
        desc: gap.desc || "这里没有 MAC 帧；是空口等待、退避或教学留白。",
      });
    });
    (scenario.frames || []).forEach((frame) => {
      const note = timelineFrameNote(frame.label);
      entries.push({
        type: "frame",
        kind: frame.kind || "data",
        start: frame.start,
        end: frame.end,
        title: `${frame.label}${frame.sub ? ` · ${frame.sub}` : ""}`,
        meta: laneName(frame.lane),
        desc: note || (frame.rx
          ? "接收侧与 AP 的 PPDU 同时发生；这是接收状态，不是另一帧独立发射。"
          : "空口帧 / PPDU 的持续时间；内部还可能包含前导、MAC 头和载荷。"),
      });
    });
    entries.sort((a, b) => a.start - b.start || (a.type === "gap" ? -1 : 1));
    container.innerHTML = `
      <div class="seg-intro"><span>彩色 = 空口帧 / 接收；虚线 = 非帧间隔。点击任意行跳到该时间点。</span><span class="mono">虚拟秒 · 非真实 µs</span></div>
      <div class="seg-table">
        ${entries
          .map(
            (entry, index) => `<button type="button" class="seg-row seg-${entry.type} seg-kind-${esc(entry.kind)}" data-seg-index="${index}" data-start="${entry.start}" data-end="${entry.end}">
              <span class="seg-time">${formatSegmentTime(entry.start)}–${formatSegmentTime(entry.end)}</span>
              <span class="seg-kind"><i></i>${entry.type === "gap" ? "间隔" : "帧 / PPDU"}</span>
              <span class="seg-main"><strong>${esc(entry.title)}</strong><small>${esc(entry.meta)} · ${esc(entry.desc)}</small></span>
            </button>`
          )
          .join("")}
      </div>`;
    const rows = entries;
    container.querySelectorAll(".seg-row").forEach((button) => {
      button.addEventListener("click", () => {
        const entry = rows[Number(button.dataset.segIndex)];
        if (entry && onSeek) onSeek(entry);
      });
    });
  }

  function updateTimelineSegments(container, time) {
    if (!container) return;
    container.querySelectorAll(".seg-row").forEach((row) => {
      const start = Number(row.dataset.start);
      const end = Number(row.dataset.end);
      row.classList.toggle("is-active", time >= start - 0.001 && time < end);
      row.classList.toggle("is-past", time >= end);
    });
  }

  let inspectorOpenFrame = null;

  /* ============================================================
     HEADER NAV
     ============================================================ */

  function initNav() {
    const links = $$(".main-nav a");
    const sections = links
      .map((link) => {
        const id = link.getAttribute("href");
        return id && id.startsWith("#") ? document.querySelector(id) : null;
      })
      .filter(Boolean);

    if (!("IntersectionObserver" in window) || !sections.length) return;

    const setCurrent = (id) => {
      links.forEach((link) => {
        link.classList.toggle("is-current", link.getAttribute("href") === `#${id}`);
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length) setCurrent(visible[0].target.id);
      },
      { rootMargin: "-24% 0px -58% 0px", threshold: [0, 0.12, 0.35, 0.6] }
    );

    sections.forEach((section) => observer.observe(section));
  }

  /* ============================================================
     FRAME INSPECTOR
     ============================================================ */

  function initFrameInspector() {
    const frame = DATA.frames;
    const tabs = $$(".frame-tab");
    const refs = {
      badge: $("#frameTypeBadge"),
      subtype: $("#frameSubtype"),
      title: $("#frameTitle"),
      summary: $("#frameSummary"),
      length: $("#frameLength"),
      lengthDetail: $("#frameLengthDetail"),
      ribbon: $("#fieldRibbon"),
      ribbonLength: $("#fieldRibbonLength"),
      hex: $("#hexDump"),
      hexNote: $("#hexNote"),
      fcValue: $("#fcValue"),
      fcBits: $("#fcBits"),
      fcNote: $("#fcNote"),
      detail: $("#fieldDetail"),
      table: $("#fieldTable"),
      count: $("#fieldCount"),
    };

    const state = {
      frameId: "qos",
      fieldId: null,
      fcGroup: null,
      fallback: false,
    };

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        selectFrame(tab.dataset.frame, { fieldId: "fc" });
      });
    });

    function currentFrame() {
      return frame[state.frameId] || frame.qos;
    }

    function selectFrame(id, opts = {}) {
      if (!frame[id]) id = "qos";
      state.frameId = id;
      state.fcGroup = null;
      tabs.forEach((tab) => {
        const active = tab.dataset.frame === id;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });

      const f = currentFrame();
      refs.badge.textContent = f.type;
      refs.subtype.textContent = f.subtype;
      refs.title.textContent = f.title;
      refs.summary.textContent = f.summary;
      refs.length.textContent = f.length;
      refs.lengthDetail.textContent = f.lengthDetail;
      refs.hexNote.textContent = f.hexNote;
      refs.fcValue.textContent = f.fcLabel;
      refs.fcNote.textContent = `${f.subtype}；Frame Control 的位序这里按逻辑字段分组展示，组内高位在左。`;

      renderRibbon(f);
      renderHex(f);
      renderFcBits(f);
      renderFieldTable(f);

      const initialField =
        (opts.fieldId && f.fields.find((field) => field.id === opts.fieldId)) ||
        f.fields.find((field) => field.id === "fc") ||
        f.fields[0];
      selectField(initialField.id, { skipActiveSync: false });
    }

    function renderRibbon(f) {
      refs.ribbon.innerHTML = "";
      refs.ribbonLength.textContent = `${f.fields.length} 个字段 · 示例帧`;
      f.fields.forEach((field) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "field-segment";
        button.dataset.fieldId = field.id;
        button.style.setProperty("--field-color", field.color);
        button.style.setProperty("--flex", field.flex || 1);
        button.style.setProperty("--min-width", `${field.minWidth || 52}px`);
        button.setAttribute("aria-label", `${field.name}，点击查看说明`);
        button.innerHTML = `
          <span class="field-name">${esc(field.short || field.name)}</span>
          <span class="field-size">${esc(String(field.size))} B · ${esc(field.offset)}</span>
        `;
        button.addEventListener("click", () => selectField(field.id));
        refs.ribbon.appendChild(button);
      });
    }

    function fieldFor(id) {
      const f = currentFrame();
      return f.fields.find((field) => field.id === id) || null;
    }

    function renderHex(f) {
      const fieldMap = Object.fromEntries(f.fields.map((field) => [field.id, field]));
      const rows = [];
      let currentBytes = [];
      let offset = 0;

      const flush = () => {
        if (!currentBytes.length) return;
        rows.push({ type: "bytes", offset: currentBytes[0].offset, bytes: currentBytes.slice() });
        currentBytes = [];
      };

      f.bytes.forEach((token) => {
        if (token.ellipsis) {
          flush();
          rows.push({ type: "ellipsis" });
          return;
        }
        if (token.tail) {
          flush();
          rows.push({ type: "tail", label: token.tail });
          return;
        }
        currentBytes.push({ hex: token.hex, field: token.field, offset });
        offset += 1;
        if (currentBytes.length === 8) flush();
      });
      flush();

      refs.hex.innerHTML = rows
        .map((row) => {
          if (row.type === "ellipsis") {
            return `
              <div class="hex-row">
                <span class="hex-offset">…</span>
                <div class="hex-bytes">
                  <span class="hex-ellipsis" style="grid-column: 1 / -1">可变长度 / 省略字段</span>
                </div>
              </div>`;
          }
          if (row.type === "tail") {
            return `<div class="hex-tail"><span>${esc(row.label)}</span><span>← 帧尾</span></div>`;
          }
          const bytes = row.bytes
            .map((byte) => {
              const field = fieldMap[byte.field];
              const color = field ? field.color : "#5ce6d4";
              const short = field ? field.short || field.name : "";
              return `<button type="button" class="hex-byte" data-field-id="${esc(byte.field)}" style="--byte-color:${color}" aria-label="字节偏移 ${byte.offset}，值 0x${esc(byte.hex)}，属于 ${esc(short)}">
                <span>${esc(byte.hex)}</span><small>${esc(short)}</small>
              </button>`;
            })
            .join("");
          return `
            <div class="hex-row">
              <span class="hex-offset">${row.offset.toString(16).toUpperCase().padStart(4, "0")}</span>
              <div class="hex-bytes">${bytes}</div>
            </div>`;
        })
        .join("");

      refs.hex.querySelectorAll(".hex-byte").forEach((button) => {
        button.addEventListener("click", () => selectField(button.dataset.fieldId));
      });
    }

    function renderFcBits(f) {
      refs.fcBits.innerHTML = "";
      DATA.fcDefinitions.forEach((def) => {
        const group = document.createElement("button");
        group.type = "button";
        group.className = "fc-field";
        group.dataset.fcGroup = def.id;
        group.title = `${def.name}: ${def.desc}`;
        group.setAttribute("aria-label", `${def.name}，点击查看字段含义`);

        const bits = document.createElement("span");
        bits.className = "fc-field-bits";
        // Display the most significant bit on the left inside each field.
        def.bits.slice().sort((a, b) => b - a).forEach((index) => {
          const bit = (f.fcValue >> index) & 1;
          const cell = document.createElement("span");
          cell.className = `fc-bit${bit ? " is-one" : ""}`;
          cell.textContent = String(bit);
          cell.title = `bit ${index} = ${bit}`;
          bits.appendChild(cell);
        });

        const label = document.createElement("span");
        label.className = "fc-field-label";
        label.textContent = def.name;

        group.appendChild(bits);
        group.appendChild(label);
        group.addEventListener("click", () => showFcGroup(def, group));
        refs.fcBits.appendChild(group);
      });
    }

    function renderFieldTable(f) {
      refs.table.innerHTML = "";
      refs.count.textContent = `${f.fields.length} fields · ${f.source}`;
      f.fields.forEach((field, index) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "field-row";
        row.dataset.fieldId = field.id;
        row.style.setProperty("--field-color", field.color);
        row.innerHTML = `
          <span class="field-row-num">${String(index + 1).padStart(2, "0")}</span>
          <span class="field-row-name"><strong>${esc(field.name)}</strong><small>${esc(field.short)} · ${esc(field.offset)}</small></span>
          <span class="field-row-value">${esc(field.value)}</span>
        `;
        row.addEventListener("click", () => selectField(field.id));
        refs.table.appendChild(row);
      });
    }

    function syncActive() {
      $$(".field-segment", refs.ribbon).forEach((el) => {
        el.classList.toggle("is-active", el.dataset.fieldId === state.fieldId);
      });
      $$(".hex-byte", refs.hex).forEach((el) => {
        el.classList.toggle("is-active", el.dataset.fieldId === state.fieldId);
      });
      $$(".field-row", refs.table).forEach((el) => {
        el.classList.toggle("is-active", el.dataset.fieldId === state.fieldId);
      });
      $$(".fc-field", refs.fcBits).forEach((el) => {
        el.classList.toggle("is-active", el.dataset.fcGroup === state.fcGroup);
      });
    }

    function selectField(fieldId, opts = {}) {
      const field = fieldFor(fieldId);
      if (!field) return;
      state.fieldId = field.id;
      state.fcGroup = null;
      if (!opts.skipActiveSync) syncActive();
      const f = currentFrame();
      refs.detail.innerHTML = `
        <div class="detail-content">
          <div class="detail-eyebrow">
            <span class="detail-index">${esc(f.tab.toUpperCase())} · FIELD</span>
            <span class="detail-value">${esc(field.offset)} · ${esc(String(field.size))} B</span>
          </div>
          <h3>${esc(field.name)}</h3>
          <p class="detail-subtitle">${esc(field.subtitle)}</p>
          <p class="detail-copy">${esc(field.desc)}</p>
          <dl class="detail-rows">
            <div class="detail-row"><dt>示例字节</dt><dd><span class="mono">${esc(field.hex || "—")}</span></dd></div>
            <div class="detail-row"><dt>示例值</dt><dd>${esc(field.value)}</dd></div>
            <div class="detail-row"><dt>内部结构</dt><dd>${esc(field.bits || "—")}</dd></div>
            <div class="detail-row"><dt>标准出处</dt><dd>${esc(f.source)}</dd></div>
          </dl>
          <div class="detail-caveat"><strong>边界 / 易错点：</strong>${esc(field.caveat)}</div>
        </div>`;
    }

    function showFcGroup(def, button) {
      state.fieldId = "fc";
      state.fcGroup = def.id;
      syncActive();
      const f = currentFrame();
      const values = def.bits
        .slice()
        .sort((a, b) => b - a)
        .map((index) => `${(f.fcValue >> index) & 1}`)
        .join("");
      const bitList = def.bits.join(", ");
      refs.detail.innerHTML = `
        <div class="detail-content">
          <div class="detail-eyebrow">
            <span class="detail-index">FRAME CONTROL · SUBFIELD</span>
            <span class="detail-value">bit ${bitList}</span>
          </div>
          <h3>${esc(def.name)}</h3>
          <p class="detail-subtitle">帧的“行为开关”，不是载荷</p>
          <p class="detail-copy">${esc(def.desc)}</p>
          <dl class="detail-rows">
            <div class="detail-row"><dt>选中帧的位</dt><dd><span class="mono">${esc(values)}₂</span>（高位在左；bit ${esc(String(def.bits[def.bits.length - 1]))}…${esc(String(def.bits[0]))}）</dd></div>
            <div class="detail-row"><dt>字段位置</dt><dd>Frame Control 的 bit ${esc(bitList)}</dd></div>
            <div class="detail-row"><dt>本页来源</dt><dd>${esc(f.source)}</dd></div>
          </dl>
          <div class="detail-caveat"><strong>读法：</strong>空口按 octet 传输时低位先发；页面为了便于阅读，把字段按逻辑位分组，组内高位在左。不要把显示顺序误当成空口比特流的发送顺序。</div>
        </div>`;
    }

    function openFrameInInspector(frameId, fieldId = "fc", scroll = true) {
      selectFrame(frameId, { fieldId });
      if (scroll) {
        const section = document.querySelector("#frames");
        if (section) section.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
      }
    }

    inspectorOpenFrame = openFrameInInspector;
    selectFrame("qos", { fieldId: "fc" });
  }

  /* ============================================================
     ASSOCIATION FLOW
     ============================================================ */

  function initAssociation() {
    const flow = $("#assocFlow");
    const detail = $("#assocDetail");
    if (!flow || !detail) return;
    const steps = DATA.assocSteps;

    const render = (id) => {
      const step = steps[id];
      if (!step) return;
      $$(".assoc-step", flow).forEach((button) => {
        const active = button.dataset.assoc === id;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-selected", String(active));
      });
      detail.innerHTML = `
        <div class="assoc-detail-head">
          <span class="type-badge">${esc(step.badge)}</span>
          <span class="mono">${esc(step.frame)}</span>
        </div>
        <h3>${esc(step.title)}</h3>
        <p>${esc(step.desc)}</p>
        <div class="assoc-frame-row">
          ${step.frames
            .map(
              (frame, index) => `${index ? '<span class="arrow-pill" aria-hidden="true">→</span>' : ""}<span class="assoc-frame-chip">${esc(frame.name)} <small>${esc(frame.sub)}</small></span>`
            )
            .join("")}
        </div>
        <div class="assoc-term-row">
          ${(step.terms || [])
            .filter((key) => DATA.terms?.[key])
            .map((key) => `<button class="term-link" type="button" data-term="${key}">${esc(DATA.terms[key].label)}</button>`)
            .join("")}
        </div>
        <p class="assoc-footnote">${esc(step.note)}</p>
      `;
    };

    $$(".assoc-step", flow).forEach((button) => {
      button.addEventListener("click", () => render(button.dataset.assoc));
    });
    render("scan");
  }

  /* ============================================================
     CONNECTION JOURNEY
     ============================================================ */

  function initJourney() {
    const stepper = $("#journeyStepper");
    const detail = $("#journeyDetail");
    if (!stepper || !detail || !DATA.assocSteps) return;
    const steps = DATA.assocSteps;
    const order = ["scan", "auth", "assoc", "security", "data"];
    const shortState = {
      scan: "候选 BSS",
      auth: "802.11 认证",
      assoc: "AID + 成员",
      security: "PTK / GTK",
      data: "承载 IP",
    };
    let current = "scan";

    const renderStepper = () => {
      stepper.innerHTML = order
        .map((id, index) => {
          const step = steps[id];
          return `<button class="journey-stage${id === current ? " is-active" : ""}" type="button" role="tab" aria-selected="${id === current}" data-journey="${id}">
            <span class="journey-stage-top"><span class="journey-stage-no">0${index + 1}</span><span class="journey-stage-en">${esc(step.en)}</span></span>
            <strong>${esc(step.stage)}</strong>
            <small>${esc(shortState[id])}</small>
          </button>`;
        })
        .join("");
    };

    const renderDetail = () => {
      const step = steps[current];
      const termButtons = (step.terms || [])
        .filter((key) => DATA.terms?.[key])
        .map((key) => `<button class="term-link" type="button" data-term="${key}">${esc(DATA.terms[key].label)}</button>`)
        .join("");
      detail.innerHTML = `
        <div class="journey-detail-main">
          <div class="journey-detail-kicker"><span class="phase-pill">阶段 ${order.indexOf(current) + 1} / 5</span><span class="mono">${esc(step.en)}</span></div>
          <h4>${esc(step.stage)}</h4>
          <p class="journey-detail-lead">${esc(step.desc)}</p>
          <div class="journey-detail-line"><span>序列</span><strong>${esc(step.sequence)}</strong></div>
          <div class="journey-detail-terms">${termButtons}</div>
        </div>
        <div class="journey-detail-side">
          <div class="journey-fact"><span class="journey-fact-label">完成后拥有</span><p>${esc(step.state)}</p></div>
          <div class="journey-fact journey-fact-warn"><span class="journey-fact-label">常见误区</span><p>${esc(step.pitfall)}</p></div>
          <a class="journey-read" href="${esc(step.chapter)}">细读这一阶段 <span aria-hidden="true">↓</span></a>
        </div>
        <div class="journey-detail-next"><span class="journey-next-label">下一阶段</span><p>${esc(step.next)}</p><span class="journey-next-arrow" aria-hidden="true">→</span></div>
      `;
    };

    const render = (id) => {
      if (!steps[id]) return;
      current = id;
      renderStepper();
      renderDetail();
    };

    stepper.addEventListener("click", (event) => {
      const button = event.target.closest("[data-journey]");
      if (button) render(button.dataset.journey);
    });
    stepper.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const buttons = [...stepper.querySelectorAll("[data-journey]")];
      const index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next = (index + (event.key === "ArrowRight" ? 1 : -1) + order.length) % order.length;
      buttons[next].focus();
      render(order[next]);
    });

    render("scan");
  }

  /* ============================================================
     GLOSSARY
     ============================================================ */

  function initGlossary() {
    const overlay = $("#termOverlay");
    const panel = $("#termPanel");
    const body = $("#termBody");
    const title = $("#termPanelTitle");
    const kicker = $("#termPanelKicker");
    const back = $("#termBackBtn");
    const close = $("#termCloseBtn");
    const navOpen = $("#glossaryNavLink");
    if (!overlay || !panel || !body || !DATA.terms) return;
    const terms = DATA.terms;
    const categoryOrder = [
      "设备与网络",
      "扫描与入网",
      "安全与认证",
      "信道接入",
      "省电与漫游",
      "多用户 / PHY",
      "帧与物理层",
      "可靠传输",
      "Wi-Fi 7",
      "上层协议",
      "代际与标准",
    ];
    const order = Object.keys(terms);
    let view = { type: "index" };
    let history = [];
    let query = "";
    let lastFocus = null;
    let savedScroll = 0;

    const termLabel = (key) => esc(terms[key]?.label || key);
    const updateHeader = () => {
      if (view.type === "index") {
        title.textContent = "术语表";
        kicker.textContent = "GLOSSARY / 全站概念";
      } else {
        const term = terms[view.key];
        title.textContent = term?.label || "术语表";
        kicker.textContent = term ? `${term.category} / ${term.en}` : "GLOSSARY";
      }
      back.textContent = history.length ? "← 返回上一页" : "← 返回正文";
    };

    const openLayer = () => {
      if (!overlay.hidden) return;
      lastFocus = document.activeElement;
      savedScroll = window.scrollY;
      overlay.hidden = false;
      document.documentElement.classList.add("term-open");
      window.requestAnimationFrame(() => close.focus());
    };

    const closeLayer = () => {
      overlay.hidden = true;
      document.documentElement.classList.remove("term-open");
      const target = lastFocus;
      lastFocus = null;
      history = [];
      view = { type: "index" };
      query = "";
      if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
      window.scrollTo({ top: savedScroll, behavior: "auto" });
    };

    const goBack = () => {
      if (!history.length) {
        closeLayer();
        return;
      }
      view = history.pop();
      render();
    };

    const renderIndexList = () => {
      const list = $("#termIndexList");
      const count = $("#termCount");
      if (!list) return;
      const normalized = query.trim().toLowerCase();
      const matches = order.filter((key) => {
        const term = terms[key];
        const haystack = `${term.label} ${term.en} ${term.category} ${term.short} ${term.body.join(" ")}`.toLowerCase();
        return !normalized || haystack.includes(normalized);
      });
      if (count) count.textContent = `${matches.length} 个术语`;
      if (!matches.length) {
        list.innerHTML = '<p class="term-empty">没有匹配的术语。换个关键词试试，例如 “SAE”“RU”“Block Ack”。</p>';
        return;
      }
      list.innerHTML = categoryOrder
        .map((category) => {
          const items = matches.filter((key) => terms[key].category === category);
          if (!items.length) return "";
          return `<section class="term-index-group"><div class="term-index-group-head"><h3>${esc(category)}</h3><span class="mono">${items.length}</span></div><div class="term-index-grid">${items
            .map((key) => `<button class="term-index-item" type="button" data-term-key="${key}"><strong>${esc(terms[key].label)}</strong><span>${esc(terms[key].en)}</span><small>${esc(terms[key].short)}</small></button>`)
            .join("")}</div></section>`;
        })
        .join("");
    };

    const renderIndex = () => {
      title.textContent = "术语表";
      kicker.textContent = "GLOSSARY / 全站概念";
      body.innerHTML = `
        <p class="term-index-intro">把页面里出现的设备、帧、安全、信道接入和多用户术语集中在一处。点击条目查看解释；从正文打开时，可以用“返回正文”回到原位置。</p>
        <div class="term-search-row">
          <label class="term-search" for="termSearch"><span aria-hidden="true">⌕</span><input id="termSearch" type="search" placeholder="搜索 SSID、SAE、RU、Block Ack…" autocomplete="off" /></label>
          <span class="mono" id="termCount">${order.length} 个术语</span>
        </div>
        <div class="term-index-list" id="termIndexList"></div>
      `;
      const input = $("#termSearch");
      input.value = query;
      input.addEventListener("input", () => {
        query = input.value;
        renderIndexList();
      });
      renderIndexList();
      updateHeader();
      window.requestAnimationFrame(() => input.focus());
    };

    const renderTerm = (key) => {
      const term = terms[key];
      if (!term) {
        renderIndex();
        return;
      }
      title.textContent = term.label;
      kicker.textContent = `${term.category} / ${term.en}`;
      const related = (term.related || [])
        .filter((item) => terms[item])
        .map((item) => `<button class="term-chip" type="button" data-term-key="${item}">${termLabel(item)}</button>`)
        .join("");
      const sections = (term.sections || [])
        .map((item) => `<a class="term-section-link" href="${esc(item.href)}" data-term-section="${esc(item.href)}">${esc(item.label)} <span aria-hidden="true">↗</span></a>`)
        .join("");
      body.innerHTML = `
        <div class="term-detail">
          <div class="term-meta"><span class="type-badge">${esc(term.category)}</span><span class="mono">${esc(term.en)}</span></div>
          <p class="term-short">${esc(term.short)}</p>
          <div class="term-copy">${term.body.map((paragraph) => `<p>${esc(paragraph)}</p>`).join("")}</div>
          <div class="term-ref"><span>标准 / 来源</span><p>${esc(term.ref)}</p></div>
          ${related ? `<div class="term-related"><span>相关术语</span><div>${related}</div></div>` : ""}
          ${sections ? `<div class="term-related"><span>在页面中</span><div class="term-sections">${sections}</div></div>` : ""}
        </div>
      `;
      updateHeader();
      window.requestAnimationFrame(() => back.focus());
    };

    const render = () => {
      if (view.type === "index") renderIndex();
      else renderTerm(view.key);
    };

    const showIndex = ({ reset = false } = {}) => {
      if (reset) history = [];
      view = { type: "index" };
      render();
    };

    const showTerm = (key, { push = false } = {}) => {
      if (!terms[key]) return;
      if (push) history.push(view);
      view = { type: "term", key };
      render();
    };

    const openIndex = () => {
      const wasOpen = !overlay.hidden;
      if (!wasOpen) openLayer();
      history = [];
      view = { type: "index" };
      query = "";
      render();
    };

    const openTermFromPage = (key, opener) => {
      if (overlay.hidden) openLayer();
      if (opener) lastFocus = opener;
      history = [];
      view = { type: "term", key };
      query = "";
      render();
      window.requestAnimationFrame(() => panel.focus());
    };

    document.addEventListener("click", (event) => {
      const opener = event.target.closest("[data-term]");
      if (opener) {
        event.preventDefault();
        if (overlay.hidden) openLayer();
        lastFocus = opener;
        openTermFromPage(opener.dataset.term, opener);
        return;
      }
      const indexItem = event.target.closest("[data-term-key]");
      if (indexItem) {
        event.preventDefault();
        showTerm(indexItem.dataset.termKey, { push: true });
        return;
      }
      const sectionLink = event.target.closest("[data-term-section]");
      if (sectionLink) {
        event.preventDefault();
        const href = sectionLink.dataset.termSection;
        closeLayer();
        const target = document.querySelector(href);
        if (target) {
          const root = document.documentElement;
          const previousBehavior = root.style.scrollBehavior;
          root.style.scrollBehavior = "auto";
          target.scrollIntoView({ behavior: "auto", block: "start" });
          root.style.scrollBehavior = previousBehavior;
        }
        return;
      }
      if (event.target.closest("[data-term-dismiss]")) {
        closeLayer();
        return;
      }
      if (event.target.closest("[data-open-glossary]")) {
        event.preventDefault();
        openIndex();
      }
    });

    if (navOpen) {
      navOpen.addEventListener("click", (event) => {
        event.preventDefault();
        openIndex();
      });
    }
    back.addEventListener("click", goBack);
    close.addEventListener("click", closeLayer);
    document.addEventListener("keydown", (event) => {
      if (overlay.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeLayer();
      }
      if (event.key === "Tab") {
        const focusables = [...panel.querySelectorAll('button, a[href], input, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
    window.addEventListener("hashchange", () => {
      if (location.hash === "#glossary") openIndex();
    });
    if (location.hash === "#glossary") openIndex();
  }

  /* ============================================================
     ABBREVIATION LINKS
     ============================================================ */

  function initGlossaryAutoLinks() {
    const aliases = DATA.glossaryAliases;
    const terms = DATA.terms || {};
    if (!aliases || !Object.keys(aliases).length) return;
    const validAliases = Object.keys(aliases)
      .filter((alias) => terms[aliases[alias]])
      .sort((a, b) => b.length - a.length);
    if (!validAliases.length) return;
    const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(
      `(?<![A-Za-z0-9])(${validAliases.map(escapeRegex).join("|")})(?![A-Za-z0-9])`,
      "g"
    );

    // Existing <abbr> elements already communicate a term on hover. Convert
    // the known ones into the same keyboard-accessible term buttons instead
    // of wrapping a button inside <abbr> (invalid nested interactive content).
    document.querySelectorAll("main abbr").forEach((abbr) => {
      const alias = abbr.textContent.trim();
      const key = aliases[alias];
      if (!key || !terms[key]) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "term-link term-auto term-abbr";
      button.dataset.term = key;
      button.textContent = alias;
      button.title = abbr.title ? `${abbr.title} · 查看术语` : `查看术语：${terms[key].label}`;
      abbr.replaceWith(button);
    });

    const skipSelector = [
      "script", "style", "noscript", "canvas", "svg", "button", "a", "code", "pre",
      "abbr", ".term-link", ".term-overlay", ".main-nav", ".site-header", ".hero-visual",
      ".lab-side", ".mu-stage", ".window-lab", ".ba-stage-top", ".ppdu-card",
      ".frame-workbench", ".journey-lab", ".security-lab", ".timeline-stage", ".scrubber-row", ".timeline-legend",
      ".timeline-transport", ".stage-chips", ".wait-board", "h1", "h2", "h3", "h4", "h5", "h6",
      ".section-index", ".panel-label", ".source-pill", ".mini-badge", ".type-badge", ".mono",
    ].join(",");
    const walker = document.createTreeWalker(
      document.querySelector("main") || document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const parent = node.parentElement;
          if (!parent || parent.closest(skipSelector)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      }
    );
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      const text = node.nodeValue;
      let cursor = 0;
      let found = false;
      const fragment = document.createDocumentFragment();
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(text))) {
        const alias = match[0];
        const key = aliases[alias];
        if (!key || !terms[key]) continue;
        if (match.index > cursor) {
          fragment.appendChild(document.createTextNode(text.slice(cursor, match.index)));
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "term-link term-auto";
        button.dataset.term = key;
        button.title = `查看术语：${terms[key].label}`;
        button.textContent = alias;
        fragment.appendChild(button);
        cursor = match.index + alias.length;
        found = true;
      }
      if (!found) return;
      if (cursor < text.length) fragment.appendChild(document.createTextNode(text.slice(cursor)));
      node.replaceWith(fragment);
    });
  }

  /* ============================================================
     PPDU STRUCTURE
     ============================================================ */

  const ppduFieldNotes = {
    "L-STF": "Legacy Short Training Field：传统短训练序列，用于信号检测、粗同步与自动增益控制。",
    "L-LTF": "Legacy Long Training Field：传统长训练序列，用于细同步和传统信道估计。",
    "L-SIG": "Legacy Signal：携带传统速率/长度等参数，让旧设备能正确判断空口占用并退避。",
    "RL-SIG": "Repeated Legacy Signal：重复 L-SIG，增强 HE/EHT 自动检测并保持向后兼容。",
    "U-SIG": "Universal Signal：携带 PHY 版本、上下行、BSS Color、PPDU 类型等公共信息；EHT 使用 U-SIG 后接 EHT-SIG。",
    "EHT-SIG": "EHT Signal：MU PPDU 中携带公共字段与用户字段；SU PPDU 中主要只有公共字段；TB PPDU 中没有 EHT-SIG。",
    "EHT-STF": "EHT Short Training Field：EHT 自动增益控制与同步。",
    "EHT-LTF": "EHT Long Training Field：MIMO/OFDMA 信道估计；空间流越多，所需 LTF 越多。",
    DATA: "Data：承载 PSDU（含 MAC 帧 / A-MPDU），按 RU 与空间流分配到用户。",
    PE: "Packet Extension：包扩展，给接收机额外处理时间；不是 MAC 载荷。",
  };

  function initPpdu() {
    const tabs = $("#ppduTabs");
    const bar = $("#ppduBar");
    const detail = $("#ppduDetail");
    const caption = $("#ppduCaption");
    if (!tabs || !bar || !detail) return;

    const render = (id) => {
      const type = DATA.ppduTypes[id];
      if (!type) return;
      $$(".segmented", tabs).forEach((button) => {
        button.classList.toggle("is-active", button.dataset.ppdu === id);
      });
      bar.innerHTML = type.fields
        .map(
          (field) => `
          <button type="button" class="ppdu-field"
            style="--ppdu-color:${field.color}; --ppdu-flex:${field.flex}; --ppdu-min:${field.min}px"
            data-ppdu-field="${esc(field.name)}"
            aria-label="${esc(field.name)}：${esc(field.note)}">
            <b>${esc(field.name)}</b>
            <span>${esc(field.note)}</span>
          </button>`
        )
        .join("");
      detail.innerHTML = type.details
        .map((item) => `<div class="ppdu-detail-item"><strong>${esc(item.strong)}</strong><p>${esc(item.p)}</p></div>`)
        .join("");
      caption.textContent = type.caption;
      bar.querySelectorAll(".ppdu-field").forEach((button) => {
        button.addEventListener("click", () => {
          const name = button.dataset.ppduField;
          caption.textContent = `${name} — ${ppduFieldNotes[name] || "参见 IEEE 802.11be-2024 的 EHT PHY 相关条款。"} `;
          bar.querySelectorAll(".ppdu-field").forEach((el) => el.classList.remove("is-selected"));
          button.classList.add("is-selected");
        });
      });
    };

    tabs.querySelectorAll(".segmented").forEach((button) => {
      button.addEventListener("click", () => render(button.dataset.ppdu));
    });
    render("mu");
  }

  /* ============================================================
     4096-QAM THUMBNAIL
     ============================================================ */

  function initConstellation() {
    const el = $("#qamConstellation");
    if (!el) return;
    // A readable crop of the dense 4096-QAM grid, not a full constellation plot.
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 256; i += 1) {
      const dot = document.createElement("i");
      if (i === 149) dot.className = "hot";
      fragment.appendChild(dot);
    }
    el.appendChild(fragment);
    el.title = "4096-QAM 密集星座的局部缩略图；一个符号携带 12 bit。";
  }

  /* ============================================================
     INIT
     ============================================================ */

  function init() {
    initNav();
    initFrameInspector();
    initAssociation();
    initJourney();
    initGlossary();
    initPpdu();
    initConstellation();
    if (typeof initDataJourney === "function") initDataJourney();
    if (typeof initAirLab === "function") initAirLab();
    if (typeof initMultiuser === "function") initMultiuser();
    if (typeof initBlockAck === "function") initBlockAck();
    if (typeof initSecurityLab === "function") initSecurityLab();
    initGlossaryAutoLinks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  /* ============================================================
     AIR CONTENTION LAB
     ============================================================ */

  function initAirLab() {
    const canvas = $("#airCanvas");
    const stage = $("#timelineStage");
    const tip = $("#canvasTip");
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d");

    const timing = { sifs: 16, slot: 9, difs: 34 };
    const dur = { data: 240, ack: 24, rts: 40, cts: 28, ba: 34, trigger: 64, timeout: 24, beacon: 180 };
    const colors = {
      data: "#79b8ff",
      ack: "#79e6a4",
      ba: "#79e6a4",
      rts: "#ffc16b",
      cts: "#ffc16b",
      trigger: "#ee8fdd",
      beacon: "#bca1ff",
      nav: "#bca1ff",
      collision: "#ff6f7d",
      ghost: "#ff6f7d",
    };
    const labels = { data: "DATA", ack: "ACK", ba: "BA", rts: "RTS", cts: "CTS", trigger: "TRIG", beacon: "BCN", ghost: "DATA?" };
    const baseLanes = () => [
      { id: "AP", label: "AP", sub: "BSSID · 44:55", color: "#5ce6d4", ap: true },
      { id: "A", label: "STA-A", sub: "TID 0 · BE", color: "#79e6a4" },
      { id: "B", label: "STA-B", sub: "TID 0 · BE", color: "#ffc16b" },
      { id: "C", label: "STA-C", sub: "TID 0 · BE", color: "#bca1ff" },
    ];

    const ui = {
      scenarioTitle: $("#scenarioTitle"),
      scenarioSubtitle: $("#scenarioSubtitle"),
      statePhase: $("#statePhase"),
      stateTime: $("#stateTime"),
      stateTitle: $("#stateTitle"),
      stateDesc: $("#stateDesc"),
      stateFormula: $("#stateFormula"),
      metricCw: $("#metricCw"),
      metricBackoff: $("#metricBackoff"),
      metricRetry: $("#metricRetry"),
      metricSlot: $("#metricSlot"),
      eventLog: $("#eventLog"),
      logCount: $("#logCount"),
      timeReadout: $("#timeReadout"),
      scrubEnd: $("#scrubEnd"),
      scrub: $("#timeScrub"),
      playBtn: $("#playBtn"),
      stepBtn: $("#stepBtn"),
      resetBtn: $("#resetBtn"),
      seedBtn: $("#seedBtn"),
      speedRange: $("#speedRange"),
      speedLabel: $("#speedLabel"),
      badge: $("#canvasBadge"),
      waitCards: $("#waitCards"),
      waitClock: $("#waitClock"),
      waitBoardTitle: $("#waitBoardTitle"),
      waitBoardIfsLegend: $("#waitBoardIfsLegend"),
      waitBoardNote: $("#waitBoardNote"),
      gapMode: $("#airGapMode"),
      selectedFrame: $("#selectedFrame"),
      selectedTag: $("#selectedTag"),
      openFrameBtn: $("#openFrameBtn"),
    };

    let state = {
      scenario: null,
      scenarioKey: "collision",
      seed: 13,
      currentTime: 0,
      playing: false,
      speed: 1,
      selectedEvent: null,
      phaseIndex: -1,
      visibleLogs: -1,
      rafId: 0,
      lastTs: 0,
      w: 0,
      h: 0,
      hitboxes: [],
    };

    function makeScene(key, title, subtitle) {
      return {
        id: key,
        title,
        subtitle,
        duration: 0,
        lanes: baseLanes(),
        events: [],
        markers: [],
        bands: [],
        logs: [],
        phases: [],
        notes: [],
      };
    }

    function phase(scene, t, code, title, desc, formula, focus, cw, backoff, retry) {
      scene.phases.push({ t, code, title, desc, formula, focus, cw, backoff, retry });
    }

    function log(scene, t, text) {
      scene.logs.push({ t, text });
    }

    function marker(scene, kind, lane, start, end, label, value) {
      scene.markers.push({ kind, lane, start, end, label, value });
    }

    function band(scene, kind, start, end, label) {
      scene.bands.push({ kind, start, end, label });
    }

    function frame(scene, lane, start, duration, kind, label, sub, detail, frameId, extra = {}) {
      const event = Object.assign(
        {
          id: `${scene.id}-${scene.events.length}`,
          lane,
          start,
          end: start + duration,
          duration,
          kind,
          label,
          sub,
          detail,
          frameId,
          fieldId: "fc",
          collision: false,
          ghost: false,
        },
        extra
      );
      scene.events.push(event);
      return event;
    }

    function finishScene(scene, duration) {
      scene.duration = duration;
      scene.phases.sort((a, b) => a.t - b.t);
      scene.logs.sort((a, b) => a.t - b.t);
      scene.events.sort((a, b) => a.start - b.start);
      return scene;
    }

    function buildCollision(seed) {
      const rng = mulberry32(seed * 7919 + 21);
      const scene = makeScene(
        "collision",
        "碰撞与退避",
        "DCF：两个站抽到了同一个时隙；第二次竞争 C 先拿到空口"
      );
      const d = dur.data;
      const a = dur.ack;
      const sifs = timing.sifs;
      const colStart = 52;
      const colEnd = colStart + d;
      const timeoutEnd = colEnd + 34;
      const reDifsEnd = timeoutEnd + 34;
      const cStart = reDifsEnd + 3 * timing.slot;
      const cEnd = cStart + d;
      const ackStart = cEnd + sifs;
      const ackEnd = ackStart + a;
      const secA = randomInt(rng, 8, 15);
      const secB = randomInt(rng, 4, 7);

      scene.lanes[1].sub = "DCF · BO2";
      scene.lanes[2].sub = "DCF · BO2";
      scene.lanes[3].sub = "DCF · 未撞车";

      band(scene, "idle", 0, 34, "DIFS 34 µs");
      band(scene, "collision", colStart, colEnd, "COLLISION");
      band(scene, "timeout", colEnd, timeoutEnd, "NO ACK");
      band(scene, "idle", timeoutEnd, reDifsEnd, "DIFS 34 µs（重新竞争）");

      marker(scene, "backoff", "A", 34, colStart, "BO 2", 2);
      marker(scene, "backoff", "B", 34, colStart, "BO 2", 2);
      marker(scene, "backoff", "C", 34, colStart, "BO 5", 5);
      marker(scene, "backoff", "A", reDifsEnd, cStart, `BO ${secA}`, secA);
      marker(scene, "backoff", "B", reDifsEnd, cStart, `BO ${secB}`, secB);
      marker(scene, "backoff", "C", reDifsEnd, cStart, "BO 3", 3);
      marker(scene, "gap", "A", 0, 34, "DIFS 34 µs");
      marker(scene, "gap", "A", colEnd, timeoutEnd, "ACK 超时");
      marker(scene, "gap", "B", colEnd, timeoutEnd, "ACK 超时");
      marker(scene, "gap", "A", timeoutEnd, reDifsEnd, "DIFS 34 µs");
      marker(scene, "gap", "AP", cEnd, ackStart, "SIFS 16 µs");

      frame(
        scene, "A", colStart, d, "data", "DATA", "A → AP",
        "A 与 B 在同一时隙把退避计数减到 0，于是同时发射。AP 收到的是两路叠加信号，无法正确解码。",
        "qos", { collision: true, fieldId: "fc" }
      );
      frame(
        scene, "B", colStart, d, "data", "DATA", "B → AP",
        "B 也抽到了 2。两帧在时间上完全重叠；发送方无法从空中直接“看见”碰撞，只能等 ACK。",
        "qos", { collision: true, fieldId: "fc" }
      );
      frame(
        scene, "C", cStart, d, "data", "DATA", "C → AP",
        "第二次竞争里，C 剩余的退避计数最小，抢到 TXOP。它发送一个正常的单播数据帧。",
        "qos", { fieldId: "fc" }
      );
      frame(
        scene, "AP", ackStart, a, "ack", "ACK", "AP → C",
        "AP 在 SIFS 后回 ACK。C 收到确认；A/B 仍在等待下一次机会，它们的计数器在 C 占用期间继续冻结。",
        "ack", { fieldId: "ra" }
      );

      phase(scene, 0, "空闲", "信道空闲", "所有站都在听。空闲持续超过 DIFS 后，才允许开始退避计数。", "DIFS = SIFS 16 + 2 × slot 9 = 34 µs", "A", 15, 2, 0);
      phase(scene, 34, "退避", "开始退避", "A/B 抽到 2，C 抽到 5。每经过一个空闲 slot，计数器减 1；一旦信道忙就冻结。", "slot = 9 µs；BO ∈ [0, CW]，CW = 15", "A", 15, 2, 0);
      phase(scene, 43, "退避", "一个空闲时隙过去", "A=1、B=1、C=4。再来一个空闲时隙，A 与 B 同时归零。", "退避计数器在每个空闲 slot 边界递减", "A", 15, 1, 0);
      phase(scene, colStart, "碰撞", "碰撞正在发生", "A 与 B 同时开始发射。没有中央仲裁者告诉它们“撞了”；接收端会把叠加信号判为失败。", "两个 PPDU 在 AP 处时间重叠 → FCS 失败 / 无法解码", "A", 15, 0, 0);
      phase(scene, colEnd, "超时", "ACK 超时", "SIFS + ACK 的等待窗口内没有收到有效确认。发送方把这次尝试记为失败，准备扩大 CW。", "ACK timeout → 重试计数 +1；CW: 15 → 31", "A", 15, "—", 0);
      phase(scene, timeoutEnd, "退避", "CW 翻倍，重新等待 DIFS", "ACK 超时结束后，A/B 把 CW 从 15 增大到 31，但还不能立刻退避：所有站要先再等一个 DIFS=34 µs。", "CWnew = min(2 × 15 + 1, 1023) = 31；DIFS = 34 µs", "A", 31, "—", 1);
      phase(scene, reDifsEnd, "退避", "DIFS 结束，开始第二轮 BO", "新的 DIFS 结束后，A/B 才从新的 [0,31] 抽 BO；C 没参与碰撞，保留原来的 3。", "DIFS 结束 → 重新开始 BO；C 的 BO=3", "A", 31, secA, 1);
      phase(scene, cStart, "发送", "C 抢到空口", "C 的计数器先到 0。它开始在空口上发送；A/B 的计数器冻结，直到这次交换结束并再等一个 DIFS。", "BO=0 时即可开始传输；其他站检测到忙 → 冻结", "C", 15, 0, 0);
      phase(scene, cEnd, "确认", "等待确认", "C 的数据已经发完，接下来是 SIFS + ACK。其他站即使也想要空口，也没有 SIFS 的优先级。", "SIFS = 16 µs；ACK 优先级高于新竞争", "C", 15, 0, 0);
      phase(scene, ackStart, "成功", "C 确认成功", "AP 回 ACK，C 的重试计数归零，CW 复位到 CWmin。一次完整的 CSMA/CA 循环结束。", "成功 → CW 回到 CWmin（15）；其他人继续竞争", "C", 15, 0, 0);

      log(scene, 0, "信道空闲：所有站在等 DIFS。");
      log(scene, 34, "DIFS 结束，A/B/C 的退避计数开始。");
      log(scene, 43, "一个空闲 slot 过去：A=1、B=1、C=4。");
      log(scene, colStart, "A 与 B 同时归零，开始发射 → 碰撞。");
      log(scene, colEnd, "到 SIFS+ACK 时限仍没有有效 ACK。");
      log(scene, timeoutEnd, `尝试失败：CW 15→31，A/B 重试+1；先重新等待 DIFS 34 µs。`);
      log(scene, reDifsEnd, `DIFS 结束；新 BO A=${secA}、B=${secB}，C 保留 3，三个站重新计数。`);
      log(scene, cStart, "C 的计数先到 0，获得空口。");
      log(scene, cEnd, "C 发完数据，等 AP 的 ACK。");
      log(scene, ackStart, "AP 在 SIFS 后回 ACK：C 成功，CW 复位。");
      scene.notes.push("第一轮抽签固定为 A=B=2，专门用来制造碰撞。重新抽签只改变第二轮。");
      return finishScene(scene, ackEnd + 46);
    }

    function buildNormal(seed) {
      const rng = mulberry32(seed * 4211 + 5);
      const scene = makeScene("normal", "正常竞争", "DCF：错开退避，谁先归零谁先发");
      const boA = randomInt(rng, 0, 2);
      const boB = boA + 2 + randomInt(rng, 0, 2);
      const boC = boB + 2 + randomInt(rng, 0, 2);
      const start = 34 + boA * timing.slot;
      const end = start + dur.data;
      const ackStart = end + timing.sifs;
      const ackEnd = ackStart + dur.ack;

      scene.lanes[1].sub = "DCF · 先归零";
      scene.lanes[2].sub = "DCF · 退避更大";
      scene.lanes[3].sub = "DCF · 退避更大";

      marker(scene, "gap", "A", 0, 34, "DIFS 34 µs");
      marker(scene, "backoff", "A", 34, start, `BO ${boA}`, boA);
      marker(scene, "backoff", "B", 34, start, `BO ${boB}`, boB);
      marker(scene, "backoff", "C", 34, start, `BO ${boC}`, boC);
      marker(scene, "gap", "AP", end, ackStart, "SIFS 16 µs");

      frame(
        scene, "A", start, dur.data, "data", "DATA", "A → AP",
        "A 的退避计数最先到 0，获得 TXOP。B/C 的计数器在这段占用期间冻结。",
        "qos", { fieldId: "fc" }
      );
      frame(
        scene, "AP", ackStart, dur.ack, "ack", "ACK", "AP → A",
        "AP 成功接收后在 SIFS 后回 ACK。A 成功，CW 复位。",
        "ack", { fieldId: "ra" }
      );

      phase(scene, 0, "空闲", "信道空闲", "所有站在听信道。此时还没有任何帧被发送。", "DIFS = SIFS 16 + 2 × slot 9 = 34 µs", "A", 15, boA, 0);
      phase(scene, 34, "退避", "开始退避", `三个站各自从 [0,15] 抽到 ${boA} / ${boB} / ${boC}。每次空闲 slot 减 1。`, "随机退避把“同时想发”拆开", "A", 15, boA, 0);
      phase(scene, start, "发送", "A 获得 TXOP", `A 的计数先到 0，发射数据。B/C 的计数冻结在 ${boB} / ${boC}。`, "发送期间其他站检测到忙 → 暂停倒计时", "A", 15, 0, 0);
      phase(scene, end, "确认", "SIFS 保护 ACK", "数据已经发完，但空口还没有立刻进入新的竞争：SIFS 后接收方拥有最高的确认优先级。", "SIFS = 16 µs < DIFS，因此 ACK 能插队", "A", 15, 0, 0);
      phase(scene, ackStart, "成功", "ACK 到达", "A 收到 ACK，这次单播传输成功。它的 CW 复位到 CWmin；B/C 仍需重新等 DIFS 后继续。", "成功 → CW=CWmin；其他站恢复退避", "A", 15, 0, 0);

      log(scene, 0, "信道空闲，三站都有数据要发。");
      log(scene, 34, `退避抽签：A=${boA}, B=${boB}, C=${boC}。`);
      log(scene, start, "A 的计数器先到 0，开始发送。");
      log(scene, end, "A 发完，进入 SIFS。");
      log(scene, ackStart, "AP 回 ACK。A 成功，B/C 继续等下一次机会。");
      return finishScene(scene, ackEnd + 50);
    }

    function buildHidden(seed) {
      const rng = mulberry32(seed * 1907 + 33);
      const scene = makeScene("hidden", "RTS / CTS", "DCF + RTS/CTS：C 听不到 A 的 RTS，但听得到 AP 的 CTS");
      const boA = randomInt(rng, 0, 2);
      const rtsStart = 34 + boA * timing.slot;
      const rtsEnd = rtsStart + dur.rts;
      const ctsStart = rtsEnd + timing.sifs;
      const ctsEnd = ctsStart + dur.cts;
      const dataStart = ctsEnd + timing.sifs;
      const dataEnd = dataStart + dur.data;
      const ackStart = dataEnd + timing.sifs;
      const ackEnd = ackStart + dur.ack;

      scene.lanes[0].sub = "AP · 接收两边";
      scene.lanes[1].sub = "DCF · 与 C 互相隐藏";
      scene.lanes[2].sub = "DCF · 旁观/听到 CTS";
      scene.lanes[3].sub = "DCF · 与 A 互相隐藏";

      marker(scene, "gap", "A", 0, 34, "DIFS 34 µs");
      marker(scene, "backoff", "A", 34, rtsStart, `BO ${boA}`, boA);
      marker(scene, "gap", "AP", rtsEnd, ctsStart, "SIFS 16 µs");
      marker(scene, "gap", "AP", ctsEnd, dataStart, "SIFS 16 µs");
      marker(scene, "gap", "AP", dataEnd, ackStart, "SIFS 16 µs");
      marker(scene, "nav", "B", ctsEnd, ackEnd, "NAV");
      marker(scene, "nav", "C", ctsEnd, ackEnd, "NAV ← 关键");

      frame(
        scene, "A", rtsStart, dur.rts, "rts", "RTS", "A → AP",
        "A 先用 RTS 试探并预约空口。这个短控制帧只有 AP 能收到；C 因为与 A 互相隐藏，听不到它。",
        "rts", { fieldId: "duration" }
      );
      frame(
        scene, "AP", ctsStart, dur.cts, "cts", "CTS", "AP → A",
        "AP 在 SIFS 后回 CTS。CTS 的 RA 指向 A，但它的传播范围覆盖到 C——这就是隐藏节点能听见的“保护令牌”。",
        "rts", { fieldId: "duration" }
      );
      frame(
        scene, "A", dataStart, dur.data, "data", "DATA", "A → AP",
        "A 收到 CTS 后发数据。C 已经被 CTS 的 Duration 设置 NAV，因此即使听不到 A，也不会在 C 自己认为空闲时乱发。",
        "qos", { fieldId: "fc" }
      );
      frame(
        scene, "C", dataStart, dur.data, "ghost", "DATA?", "C → AP（反事实）",
        "反事实分支：如果 C 没收到 CTS，它可能在这段时间也发。两个信号将在 AP 处碰撞。这个虚线帧不会真的发生。",
        "qos", { ghost: true, fieldId: "fc" }
      );
      frame(
        scene, "AP", ackStart, dur.ack, "ack", "ACK", "AP → A",
        "AP 在 SIFS 后确认 A。C 的 NAV 覆盖到 ACK 结束，之后才重新参与竞争。",
        "ack", { fieldId: "ra" }
      );

      phase(scene, 0, "空闲", "两个隐藏节点", "A 与 C 都能和 AP 通信，但彼此听不到。仅凭 A 的发射，C 可能误判信道空闲。", "隐藏节点问题：CCA 只能听到“能听到的”发送者", "A", 15, boA, 0);
      phase(scene, 34, "退避", "A 开始退避", "A 抽到较短的退避。C 不在同一个退避时间线上，它的危险在于听不到 A 的 RTS。", "RTS/CTS 是可选的碰撞避免机制", "A", 15, boA, 0);
      phase(scene, rtsStart, "控制", "A 发送 RTS", "RTS 很短。它让 AP 知道 A 想发多久，也为 CTS 的 Duration 提供依据。", "RTS 是控制帧；RA=AP，TA=A", "A", 15, 0, 0);
      phase(scene, ctsStart, "控制", "AP 回 CTS", "CTS 被 B 和 C 听到。C 虽然听不到 A，却能从 AP 的 CTS 得知：接下来一段时间不要发。", "CTS 的 Duration 覆盖 DATA + SIFS + ACK", "C", 15, 0, 0);
      phase(scene, dataStart, "发送", "A 发送数据", "C 的 NAV 正在倒计时，因此空口对 C 来说是“不可用”的。隐藏节点被控制帧保护住了。", "NAV 是虚拟载波侦听；与物理 CCA 互补", "A", 15, 0, 0);
      phase(scene, ackStart, "成功", "ACK 与 NAV 结束", "A 收到 ACK。NAV 结束后，C 才能重新竞争。注意：RTS/CTS 降低碰撞概率，不提供绝对保证。", "保护期结束 → 其他站开始新的 DIFS", "A", 15, 0, 0);

      log(scene, 0, "A 与 C 位于 AP 两侧，互相听不到对方的发射。");
      log(scene, 34, `A 抽到 BO=${boA}，准备发送 RTS。`);
      log(scene, rtsStart, "A → AP：RTS。C 听不到这个 RTS。");
      log(scene, ctsStart, "AP → A：CTS。B/C 听到 CTS，设置 NAV。");
      log(scene, dataStart, `A 开始发送数据。C 的 NAV 持续到 ${Math.round(ackEnd)} µs。`);
      log(scene, ackStart, "AP 回 ACK，A 成功；C 等 NAV 结束后再竞争。");
      return finishScene(scene, ackEnd + 48);
    }

    function buildEdca(seed) {
      const rng = mulberry32(seed * 6607 + 11);
      const boVO = 2;
      const boBE = randomInt(rng, 3, 6);
      const boBERemaining = Math.max(0, boBE - 1);
      const voiceStart = 34 + boVO * timing.slot;
      const voiceEnd = voiceStart + dur.data;
      const ackStart = voiceEnd + timing.sifs;
      const ackEnd = ackStart + dur.ack;
      const beResume = ackEnd + 43;
      const scene = makeScene("edca", "EDCA 优先级", "AIFS 更短、CW 更小的语音流量先拿到空口");

      scene.lanes[1].sub = "VO · TID 6";
      scene.lanes[2].sub = "BE · TID 0";
      scene.lanes[3].sub = "空闲";

      marker(scene, "gap", "A", 0, 34, "AIFS[VO] 34 µs");
      marker(scene, "gap", "B", 0, 43, "AIFS[BE] 43 µs");
      marker(scene, "backoff", "A", 34, voiceStart, "BO 2", boVO);
      marker(scene, "backoff", "B", 43, voiceStart, `BO ${boBE}`, boBE);
      marker(scene, "gap", "AP", voiceEnd, ackStart, "SIFS 16 µs");
      marker(scene, "gap", "B", ackEnd, beResume, "AIFS[BE] 43 µs");

      frame(
        scene, "A", voiceStart, dur.data, "data", "DATA", "A → AP · VO",
        "语音业务使用独立的 EDCA 队列。它的 AIFS 与 CWmin 更小，因此在同样的竞争条件下更容易先发。",
        "qos", { fieldId: "qos" }
      );
      frame(
        scene, "AP", ackStart, dur.ack, "ack", "ACK", "AP → A",
        "AP 在 SIFS 后确认。语音帧本身仍遵守 CSMA/CA 和 ACK 可靠传输，不是“无条件优先”。",
        "ack", { fieldId: "ra" }
      );

      phase(scene, 0, "空闲", "两个队列在竞争", "A 有语音帧（VO），B 有尽力而为帧（BE）。两者都属于 EDCA 的不同接入类别。", "AIFS[AC] = SIFS + AIFSN[AC] × slot", "A", 3, boVO, 0);
      phase(scene, 34, "退避", "语音的 AIFS 先结束", "VO 的 AIFSN=2 → AIFS=34 µs。它先开始退避；BE 的 AIFSN=3 → AIFS=43 µs，仍在等待。", "AIFS[VO] = 16 + 2×9 = 34 µs", "A", 3, boVO, 0);
      phase(scene, 43, "退避", "BE 的 AIFS 也结束", "BE 这时才获准开始倒计时。它的 CWmin 也更大（15 vs 3），短期抢到空口的概率更低。", "AIFS[BE] = 16 + 3×9 = 43 µs", "B", 15, boBE, 0);
      phase(scene, voiceStart, "发送", "语音先发", "VO 的退避计数先到 0。即使 BE 也空闲，它必须等这次 TXOP 结束并重新经过自己的 AIFS。", "AIFSN 与 CW 参数通常由 AP 在 EDCA Parameter Set 中通告", "A", 3, 0, 0);
      phase(scene, voiceEnd, "确认", "等待 SIFS + ACK", "VO 帧发完，进入 SIFS。ACK 仍然享受最高优先级；EDCA 不会取消链路层确认。", "SIFS 16 µs", "A", 3, 0, 0);
      phase(scene, ackStart, "成功", "语音确认完成", "A 成功。B 的 BE 流量继续等待；ACK 结束不等于 BE 立即开始倒计时，它还要等自己的 AIFS[BE]。实际 AP 的 EDCA 参数可能不同；这里的数值是常见 WMM 默认值的教学参考。", "成功 → 该 AC 的 CW 复位；其他 AC 继续排队", "A", 3, 0, 0);
      phase(scene, ackEnd, "退避", "ACK 之后，BE 还要等 AIFS", "VO 的 DATA 和 ACK 都结束后，B 仍必须等信道空闲 AIFS[BE]=43 µs，之后才从剩余 BO 继续倒计时。它不会在 ACK 结束的瞬间立刻发，也不会重新抽一个新的 BO。", "AIFS[BE] = SIFS 16 + 3×9 = 43 µs；BO 从剩余值继续", "B", 15, boBERemaining, 0);
      phase(scene, beResume, "退避", "BE 从剩余 BO 继续", "AIFS[BE] 结束，B 从之前在 VO 占用期间冻结的剩余退避值继续倒计时；它现在才重新获得竞争机会，但仍然不是立刻发送。", "AIFS[BE] 结束；剩余 BO 继续倒数", "B", 15, boBERemaining, 0);

      log(scene, 0, "VO 与 BE 两个队列都有帧等待发送。");
      log(scene, 34, "VO 的 AIFS（34 µs）结束，开始退避；BE 还在等自己的 AIFS。");
      log(scene, 43, "BE 的 AIFS（43 µs）结束；但 VO 已经更接近发送。");
      log(scene, voiceStart, `VO 计数归零，拿到 TXOP；BE 已走完 1 个空闲 slot，冻结在剩余 BO=${boBERemaining}。`);
      log(scene, ackStart, "AP 回 ACK，VO 成功。BE 继续排队。");
      log(scene, ackEnd, "ACK 结束；BE 还要空闲 AIFS[BE]=43 µs，之后继续剩余 BO。");
      log(scene, beResume, "AIFS[BE] 结束，BE 从剩余 BO 继续；还没发送。");
      scene.notes.push("VO/BE 参数为常见 WMM 默认值的教学参考：VO AIFSN=2, CWmin=3；BE AIFSN=3, CWmin=15。实际值由 AP 通告与厂商实现决定。");
      scene.notes.push("BE 在 VO 占用期间冻结的是剩余退避计数；ACK 后的 AIFS[BE] 结束，才继续从该剩余值倒计时。");
      scene.waitRows = [
        {
          lane: "A",
          label: scene.lanes[1].label,
          ac: scene.lanes[1].sub,
          target: 34,
          aifsLabel: "AIFS[VO]",
          windows: [{ aifsStart: 0, aifsEnd: 34, boStart: 34, boEnd: voiceStart, initial: boVO, label: "首次竞争" }],
        },
        {
          lane: "B",
          label: scene.lanes[2].label,
          ac: scene.lanes[2].sub,
          target: 43,
          aifsLabel: "AIFS[BE]",
          windows: [
            { aifsStart: 0, aifsEnd: 43, boStart: 43, boEnd: voiceStart, initial: boBE, label: "首次竞争" },
            { aifsStart: ackEnd, aifsEnd: beResume, boStart: beResume, boEnd: beResume + boBERemaining * timing.slot, initial: boBERemaining, label: "ACK 后重新竞争" },
          ],
        },
        {
          lane: "C",
          label: scene.lanes[3].label,
          ac: "无待发帧",
          target: null,
          aifsLabel: "空闲",
          windows: [],
        },
      ];
      return finishScene(scene, beResume + 80);
    }

    function buildScenario(key, seed) {
      if (key === "normal") return buildNormal(seed);
      if (key === "hidden") return buildHidden(seed);
      if (key === "edca") return buildEdca(seed);
      return buildCollision(seed);
    }

    function getPhase(t) {
      const phases = state.scenario.phases;
      let index = 0;
      for (let i = 0; i < phases.length; i += 1) {
        if (phases[i].t <= t + 0.01) index = i;
        else break;
      }
      return { phase: phases[index] || phases[phases.length - 1], index };
    }

    function renderLog() {
      const visible = state.scenario.logs.filter((entry) => entry.t <= state.currentTime + 0.01);
      if (visible.length === state.visibleLogs) return;
      state.visibleLogs = visible.length;
      ui.eventLog.innerHTML = visible
        .map(
          (entry, index) => `
          <li class="${index === visible.length - 1 ? "is-active" : ""}">
            <time>${Math.round(entry.t)}</time>
            <span>${esc(entry.text)}</span>
          </li>`
        )
        .join("");
      ui.logCount.textContent = `${visible.length} / ${state.scenario.logs.length}`;
      ui.eventLog.scrollTop = ui.eventLog.scrollHeight;
    }

    function updateSelected() {
      const ev = state.selectedEvent;
      if (!ev) {
        ui.selectedTag.textContent = "未选择";
        ui.selectedFrame.innerHTML = '<p class="muted">点击时间轴上的彩色帧，查看 Frame Control、地址与用途。</p>';
        ui.openFrameBtn.disabled = true;
        ui.openFrameBtn.textContent = "在「帧字段」中打开 ↗";
        return;
      }
      ui.selectedTag.textContent = ev.collision ? "碰撞帧" : ev.ghost ? "反事实" : "已选中";
      ui.selectedFrame.innerHTML = `
        <div class="selected-frame-head">
          <span class="selected-frame-name">${esc(labels[ev.kind] || ev.kind)}</span>
          <span class="mini-badge">${esc(ev.sub)}</span>
        </div>
        <p class="selected-frame-desc">${esc(ev.detail)}</p>
        <div class="selected-meta">
          <span>${Math.round(ev.start)} → ${Math.round(ev.end)} µs</span>
          <span>${Math.round(ev.end - ev.start)} µs</span>
          <span>${esc(ev.lane === "AP" ? "AP" : "STA-" + ev.lane)}</span>
        </div>
      `;
      ui.openFrameBtn.disabled = !ev.frameId;
      ui.openFrameBtn.textContent = ev.frameId ? "在「帧字段」中打开 ↗" : "此帧没有独立字段页";
    }

    function buildWaitRows(scene) {
      if (scene.waitRows) return scene.waitRows;
      return scene.lanes
        .filter((lane) => lane.id !== "AP")
        .map((lane) => {
          const markers = scene.markers.filter((marker) => marker.kind === "backoff" && marker.lane === lane.id);
          if (!markers.length) {
            return {
              lane: lane.id,
              label: lane.label,
              ac: lane.sub,
              target: null,
              aifsLabel: "空闲",
              windows: [],
            };
          }
          return {
            lane: lane.id,
            label: lane.label,
            ac: lane.sub,
            target: 34,
            aifsLabel: "DIFS",
            windows: markers.map((marker, index) => ({
              aifsStart: Math.max(0, marker.start - 34),
              aifsEnd: marker.start,
              boStart: marker.start,
              boEnd: marker.end,
              initial: marker.value,
              label: index ? "重新竞争" : "首次竞争",
            })),
          };
        });
    }

    function renderWaitBoard() {
      if (!ui.waitCards || !state.scenario) return;
      const isEdca = state.scenarioKey === "edca";
      if (ui.waitBoardTitle) ui.waitBoardTitle.textContent = `每个 STA 的等待时钟 / ${isEdca ? "AIFS" : "DIFS"} + BO`;
      if (ui.waitBoardIfsLegend) ui.waitBoardIfsLegend.textContent = `${isEdca ? "AIFS" : "DIFS"}：固定门限`;
      if (ui.gapMode) ui.gapMode.textContent = `当前场景：${isEdca ? "EDCA / AIFS" : "DCF / DIFS"}`;
      if (ui.waitBoardNote) {
        if (state.scenarioKey === "collision") {
          ui.waitBoardNote.textContent = "碰撞后：ACK 超时 34 µs → 新 DIFS 34 µs → 新 BO；CW 15→31，A/B 冻结的是剩余 BO。";
        } else if (isEdca) {
          ui.waitBoardNote.textContent = "VO：AIFS[VO] 34 µs；BE：AIFS[BE] 43 µs。ACK 后 BE 重新等 AIFS[BE]，再从剩余 BO 继续。";
        } else {
          ui.waitBoardNote.textContent = "当前场景使用 DCF / DIFS；AIFS 只出现在单独的 EDCA 场景。";
        }
      }
      const rows = buildWaitRows(state.scenario);
      state.waitRows = rows;
      const maxAifs = Math.max(1, ...rows.map((row) => row.target || 0));
      const maxBo = Math.max(1, ...rows.flatMap((row) => row.windows.map((window) => window.initial)));
      ui.waitCards.innerHTML = rows
        .map((row) => {
          const aifsSpan = row.target ? (row.target / maxAifs) * 100 : 0;
          const slots = Array.from({ length: maxBo }, (_, index) => `<i class="wait-slot is-unused" data-wait-slot="${index}"></i>`).join("");
          return `<article class="wait-card${row.windows.length ? "" : " is-idle"}" data-wait-lane="${esc(row.lane)}" style="--wait-aifs-span:${aifsSpan}%">
            <div class="wait-card-head">
              <span class="wait-sta">${esc(row.label)}</span>
              <span class="wait-ac">${esc(row.ac)}</span>
              <span class="wait-state" data-wait-state>${row.windows.length ? "等待" : "无待发帧"}</span>
            </div>
            <div class="wait-aifs-row">
              <span class="wait-kicker" data-wait-aifs-label>${esc(row.target ? `${row.aifsLabel} ${row.target}µs` : row.aifsLabel)}</span>
              <div class="wait-aifs-track"><i data-wait-aifs-fill></i></div>
              <span class="wait-value" data-wait-aifs-value>${row.target ? `0/${row.target} µs` : "—"}</span>
            </div>
            <div class="wait-bo-row">
              <span class="wait-kicker">BO 随机</span>
              <div class="wait-slots" data-wait-slots>${slots}</div>
              <span class="wait-value" data-wait-bo-value>—</span>
            </div>
            <div class="wait-note" data-wait-note>${row.windows[0] ? esc(row.windows[0].label) : "无待发帧"}</div>
          </article>`;
        })
        .join("");
    }

    function updateWaitBoard() {
      if (!ui.waitCards || !state.scenario || !state.waitRows) return;
      const scenario = state.scenario;
      const time = state.currentTime;
      ui.waitClock.textContent = `t = ${Math.round(time)} µs`;
      state.waitRows.forEach((row) => {
        const card = ui.waitCards.querySelector(`[data-wait-lane="${row.lane}"]`);
        if (!card) return;
        const stateEl = card.querySelector("[data-wait-state]");
        const aifsLabel = card.querySelector("[data-wait-aifs-label]");
        const aifsFill = card.querySelector("[data-wait-aifs-fill]");
        const aifsValue = card.querySelector("[data-wait-aifs-value]");
        const boValue = card.querySelector("[data-wait-bo-value]");
        const note = card.querySelector("[data-wait-note]");
        const slots = [...card.querySelectorAll("[data-wait-slot]")];
        const activeEvent = scenario.events.find((ev) => ev.lane === row.lane && time >= ev.start && time < ev.end);
        let window = null;
        for (const item of row.windows) {
          if (time >= item.aifsStart - 0.01) window = item;
        }
        if (!row.windows.length) {
          card.classList.remove("is-frozen", "is-tx");
          card.classList.add("is-idle");
          stateEl.textContent = "无待发帧";
          aifsFill.style.width = "0%";
          aifsValue.textContent = "—";
          boValue.textContent = "—";
          note.textContent = "无待发帧";
          return;
        }
        const target = row.target || 1;
        const aifsElapsed = window
          ? clamp(time < window.aifsStart ? 0 : time >= window.aifsEnd ? target : time - window.aifsStart, 0, target)
          : 0;
        let remaining = window ? window.initial : 0;
        if (window) {
          if (time >= window.boEnd) {
            remaining = Math.max(0, window.initial - Math.floor((window.boEnd - window.boStart) / timing.slot));
          } else if (time >= window.boStart) {
            remaining = Math.max(0, window.initial - Math.floor((time - window.boStart) / timing.slot));
          }
        }
        const nextWindow = window ? row.windows.find((item) => item.aifsStart > time + 0.01) : null;
        const otherActive = scenario.events.some((ev) => ev.lane !== row.lane && time >= ev.start && time < ev.end);
        let stateText = "等待";
        if (window && time < window.aifsEnd) stateText = `${row.aifsLabel} 等待`;
        else if (activeEvent) stateText = activeEvent.lane === "AP" ? "发送 ACK/BA" : activeEvent.collision ? "发送（碰撞）" : "发送 DATA";
        else if (window && time < window.boEnd) stateText = "BO 倒计时";
        else if (nextWindow || otherActive) stateText = "冻结 / 等待";
        else stateText = "已发送 / 完成";
        const frozen = stateText.includes("冻结");
        const tx = Boolean(activeEvent);
        card.classList.toggle("is-frozen", frozen);
        card.classList.toggle("is-tx", tx);
        card.classList.remove("is-idle");
        stateEl.textContent = stateText;
        aifsLabel.textContent = row.target ? `${row.aifsLabel} ${row.target}µs` : row.aifsLabel;
        aifsFill.style.width = `${(aifsElapsed / target) * 100}%`;
        aifsValue.textContent = `${Math.round(aifsElapsed)}/${target} µs`;
        boValue.textContent = `${remaining}/${window ? window.initial : 0}`;
        const elapsed = window ? Math.max(0, window.initial - remaining) : 0;
        slots.forEach((slot, index) => {
          slot.classList.toggle("is-unused", !window || index >= window.initial);
          slot.classList.toggle("is-elapsed", Boolean(window) && index < window.initial && index < elapsed);
          slot.classList.toggle("is-frozen", Boolean(window) && frozen && index >= elapsed && index < window.initial);
        });
        note.textContent = `${window.label} · slot ${timing.slot} µs${window.initial > 0 ? ` · BO ${window.initial} → ${remaining}` : ""}`;
      });
    }

    function updateUI(force = false) {
      const scenario = state.scenario;
      if (!scenario) return;
      const { phase: p, index } = getPhase(state.currentTime);
      if (index !== state.phaseIndex || force) {
        state.phaseIndex = index;
        ui.statePhase.textContent = p.code;
        ui.stateTitle.textContent = p.title;
        ui.stateDesc.textContent = p.desc;
        ui.stateFormula.textContent = p.formula;
        ui.metricCw.textContent = p.cw == null ? "—" : String(p.cw);
        ui.metricBackoff.textContent = p.backoff == null ? "—" : String(p.backoff);
        ui.metricRetry.textContent = String(p.retry);
        ui.metricSlot.textContent = String(timing.slot);
      }
      ui.stateTime.textContent = `t = ${Math.round(state.currentTime)} µs · 焦点 ${p.focus}`;
      ui.timeReadout.textContent = formatTime(state.currentTime);
      ui.badge.innerHTML = `TIME <span class="mono">${Math.round(state.currentTime)} µs</span>`;
      const progress = scenario.duration ? state.currentTime / scenario.duration : 0;
      ui.scrub.value = String(state.currentTime);
      ui.scrub.style.setProperty("--scrub-progress", `${progress * 100}%`);
      ui.scrubEnd.textContent = `${Math.round(scenario.duration)} µs`;
      updateWaitBoard();
      renderLog();
      if (force) updateSelected();
      drawAir();
    }

    function selectEvent(ev) {
      state.selectedEvent = ev;
      updateSelected();
      setPlaying(false);
      drawAir();
    }

    function clearSelection() {
      state.selectedEvent = null;
      updateSelected();
    }

    function setPlaying(value) {
      if (!state.scenario) return;
      if (value && state.currentTime >= state.scenario.duration - 0.01) {
        state.currentTime = 0;
        state.phaseIndex = -1;
        state.visibleLogs = -1;
      }
      state.playing = value;
      ui.playBtn.classList.toggle("is-playing", value);
      ui.playBtn.setAttribute("aria-label", value ? "暂停" : "播放");
      if (value) {
        state.lastTs = 0;
        cancelAnimationFrame(state.rafId);
        state.rafId = requestAnimationFrame(tick);
      } else {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
    }

    function tick(ts) {
      if (!state.playing || !state.scenario) return;
      if (!state.lastTs) state.lastTs = ts;
      const dt = Math.min(ts - state.lastTs, 80);
      state.lastTs = ts;
      const fullDurationMs = 9500;
      const increment = (dt / (fullDurationMs / state.speed)) * state.scenario.duration;
      state.currentTime = Math.min(state.scenario.duration, state.currentTime + increment);
      if (state.currentTime >= state.scenario.duration) {
        updateUI();
        setPlaying(false);
        return;
      }
      updateUI();
      state.rafId = requestAnimationFrame(tick);
    }

    function stepTimes() {
      const s = state.scenario;
      if (!s) return [];
      const times = new Set([0, s.duration]);
      s.phases.forEach((p) => times.add(p.t));
      s.logs.forEach((entry) => times.add(entry.t));
      s.events.forEach((ev) => {
        times.add(ev.start);
        times.add(ev.end);
      });
      s.bands.forEach((b) => times.add(b.start));
      return Array.from(times).filter((t) => t >= 0).sort((a, b) => a - b);
    }

    function stepForward() {
      setPlaying(false);
      const times = stepTimes();
      const next = times.find((t) => t > state.currentTime + 0.5);
      if (next == null) {
        state.currentTime = 0;
        state.phaseIndex = -1;
        state.visibleLogs = -1;
      } else {
        state.currentTime = next;
      }
      updateUI();
    }

    function resetPlayback() {
      setPlaying(false);
      state.currentTime = 0;
      state.phaseIndex = -1;
      state.visibleLogs = -1;
      clearSelection();
      updateUI(true);
    }

    function loadScenario(key, opts = {}) {
      setPlaying(false);
      state.scenarioKey = key;
      if (opts.newSeed) state.seed = (state.seed * 13 + 7) % 100000 + 1;
      state.scenario = buildScenario(key, state.seed);
      state.currentTime = 0;
      state.phaseIndex = -1;
      state.visibleLogs = -1;
      state.selectedEvent = null;
      $$(".scenario-tab").forEach((tab) => {
        const active = tab.dataset.scenario === key;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      ui.scenarioTitle.textContent = state.scenario.title;
      ui.scenarioSubtitle.textContent = state.scenario.subtitle;
      ui.scrub.max = String(state.scenario.duration);
      ui.scrub.value = "0";
      clearSelection();
      renderWaitBoard();
      updateUI(true);
    }

    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      state.w = rect.width;
      state.h = rect.height;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawAir();
    }

    function drawAxis(x0, x1, axisY, duration) {
      const target = state.w < 620 ? 4 : 7;
      const raw = duration / target;
      const pow = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
      const n = raw / pow;
      const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
      const tick = Math.max(1, mult * pow);
      ctx.save();
      ctx.font = "9px " + getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
      ctx.fillStyle = "rgba(124, 156, 159, 0.75)";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.strokeStyle = "rgba(125, 190, 193, 0.07)";
      ctx.lineWidth = 1;
      for (let t = 0; t <= duration + 0.01; t += tick) {
        const x = x0 + (t / duration) * (x1 - x0);
        ctx.beginPath();
        ctx.moveTo(x, axisY + 8);
        ctx.lineTo(x, state.h - 15);
        ctx.stroke();
        if (t > 0 && t < duration) ctx.fillText(String(Math.round(t)), x, axisY + 3);
      }
      ctx.fillStyle = "rgba(107, 139, 143, 0.8)";
      ctx.textAlign = "left";
      ctx.font = "8px " + getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
      ctx.fillText("µs", x0, axisY - 10);
      ctx.restore();
    }

    function drawAir() {
      if (!state.scenario || !state.w || !state.h) return;
      const scenario = state.scenario;
      const w = state.w;
      const h = state.h;
      const compact = w < 620;
      const left = compact ? 67 : 105;
      const x0 = left;
      const x1 = w - 18;
      const axisY = compact ? 27 : 31;
      const laneTop = compact ? 56 : 70;
      const laneH = (h - laneTop - 26) / 4;
      const frameH = clamp(laneH - 28, 19, 30);
      const scale = (x1 - x0) / Math.max(scenario.duration, 1);
      const xFor = (t) => x0 + t * scale;
      const laneY = (i) => laneTop + i * laneH;
      const frameY = (i) => laneY(i) + (laneH - frameH) / 2 + 9;
      const laneIndex = Object.fromEntries(scenario.lanes.map((lane, index) => [lane.id, index]));
      const time = state.currentTime;
      const fontMono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
      const fontSans = getComputedStyle(document.documentElement).getPropertyValue("--font-sans");

      ctx.clearRect(0, 0, w, h);
      ctx.save();

      // Background lane rows.
      scenario.lanes.forEach((lane, index) => {
        const y = laneY(index);
        ctx.fillStyle = index % 2 === 0 ? "rgba(126, 191, 193, 0.022)" : "rgba(0, 0, 0, 0.08)";
        ctx.fillRect(x0, y + 2, x1 - x0, laneH - 2);
        ctx.strokeStyle = "rgba(130, 192, 195, 0.08)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, y + laneH);
        ctx.lineTo(x1, y + laneH);
        ctx.stroke();
      });

      drawAxis(x0, x1, axisY, scenario.duration);

      // Bands behind frames.
      scenario.bands.forEach((b) => {
        const bx = xFor(b.start);
        const bw = Math.max(1, xFor(b.end) - bx);
        if (b.kind === "collision") {
          const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
          grad.addColorStop(0, "rgba(255, 111, 125, 0.12)");
          grad.addColorStop(0.5, "rgba(255, 111, 125, 0.06)");
          grad.addColorStop(1, "rgba(255, 111, 125, 0.12)");
          ctx.fillStyle = grad;
          ctx.fillRect(bx, laneTop - 6, bw, h - laneTop - 18);
          ctx.strokeStyle = "rgba(255, 111, 125, 0.26)";
          ctx.setLineDash([3, 4]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx, laneTop - 6);
          ctx.lineTo(bx, h - 20);
          ctx.moveTo(bx + bw, laneTop - 6);
          ctx.lineTo(bx + bw, h - 20);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (b.kind === "timeout") {
          ctx.fillStyle = "rgba(255, 111, 125, 0.035)";
          ctx.fillRect(bx, laneTop - 6, bw, h - laneTop - 18);
          ctx.strokeStyle = "rgba(255, 193, 107, 0.2)";
          ctx.setLineDash([2, 4]);
          ctx.beginPath();
          ctx.moveTo(bx, laneTop - 4);
          ctx.lineTo(bx, h - 20);
          ctx.moveTo(bx + bw, laneTop - 4);
          ctx.lineTo(bx + bw, h - 20);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.fillStyle = "rgba(92, 230, 212, 0.025)";
          ctx.fillRect(bx, laneTop - 6, bw, h - laneTop - 18);
        }
        if (bw > 36) {
          ctx.save();
          ctx.font = "8px " + fontMono;
          ctx.textAlign = "left";
          ctx.textBaseline = "bottom";
          ctx.fillStyle = b.kind === "collision" ? "rgba(255, 143, 151, 0.9)" : "rgba(119, 151, 153, 0.9)";
          const label = fitText(ctx, b.label, bw - 8);
          ctx.fillText(label, bx + 4, laneTop - 8);
          ctx.restore();
        }
      });

      // NAV bars.
      scenario.markers
        .filter((m) => m.kind === "nav")
        .forEach((m) => {
          const index = laneIndex[m.lane];
          if (index == null) return;
          const nx = xFor(m.start);
          const nw = Math.max(2, xFor(m.end) - nx);
          const ny = frameY(index) + frameH + 3;
          ctx.save();
          ctx.fillStyle = "rgba(188, 161, 255, 0.1)";
          ctx.strokeStyle = "rgba(188, 161, 255, 0.4)";
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          roundRect(ctx, nx, ny, nw, 9, 3);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.rect(nx, ny, nw, 9);
          ctx.clip();
          ctx.strokeStyle = "rgba(188, 161, 255, 0.16)";
          for (let hx = nx - 12; hx < nx + nw + 20; hx += 8) {
            ctx.beginPath();
            ctx.moveTo(hx, ny + 9);
            ctx.lineTo(hx + 10, ny);
            ctx.stroke();
          }
          ctx.restore();
          if (nw > 30) {
            ctx.save();
            ctx.font = "8px " + fontMono;
            ctx.fillStyle = "rgba(198, 178, 255, 0.9)";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(fitText(ctx, m.label, nw - 7), nx + 4, ny + 4.5);
            ctx.restore();
          }
        });

      // Gap brackets.
      scenario.markers
        .filter((m) => m.kind === "gap")
        .forEach((m) => {
          const index = laneIndex[m.lane];
          if (index == null) return;
          const gx = xFor(m.start);
          const gw = Math.max(1, xFor(m.end) - gx);
          const gy = laneY(index) + 4;
          ctx.save();
          ctx.strokeStyle = "rgba(255, 193, 107, 0.64)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx, gy + 5);
          ctx.moveTo(gx, gy + 2.5);
          ctx.lineTo(gx + gw, gy + 2.5);
          ctx.moveTo(gx + gw, gy);
          ctx.lineTo(gx + gw, gy + 5);
          ctx.stroke();
          ctx.font = "8px " + fontMono;
          ctx.fillStyle = "rgba(216, 181, 118, 0.9)";
          ctx.textAlign = gw > 44 ? "center" : "left";
          ctx.textBaseline = "bottom";
          const label = fitText(ctx, m.label, Math.max(48, gw - 2));
          ctx.fillText(label, gw > 44 ? gx + gw / 2 : gx, gy - 1);
          ctx.restore();
        });

      // Frame events.
      const nextHitboxes = [];
      scenario.events.forEach((ev) => {
        const index = laneIndex[ev.lane];
        if (index == null) return;
        const ex = xFor(ev.start);
        const ew = Math.max(2.5, xFor(ev.end) - ex);
        const ey = frameY(index);
        const isFuture = time < ev.start;
        const isActive = time >= ev.start && time < ev.end;
        const isPast = time >= ev.end;
        const isSelected = state.selectedEvent && state.selectedEvent.id === ev.id;
        let alpha = isFuture ? 0.28 : isActive ? 1 : 0.88;
        if (ev.ghost) alpha = Math.min(alpha, isFuture ? 0.2 : 0.5);
        if (ew < 5) alpha *= 0.82;

        const baseColor = ev.collision ? colors.collision : colors[ev.kind] || colors.data;
        ctx.save();
        if (isActive) {
          ctx.shadowColor = rgba(baseColor, 0.5);
          ctx.shadowBlur = 16;
        }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = rgba(baseColor, isActive ? 0.34 : isFuture ? 0.09 : 0.24);
        ctx.strokeStyle = rgba(baseColor, isActive ? 0.95 : ev.ghost ? 0.72 : isFuture ? 0.3 : 0.65);
        ctx.lineWidth = isSelected ? 1.8 : 1;
        if (isSelected) {
          ctx.strokeStyle = "#edfffb";
          ctx.shadowColor = rgba(baseColor, 0.6);
          ctx.shadowBlur = 13;
        }
        ctx.setLineDash(ev.ghost || isFuture ? [4, 4] : []);
        roundRect(ctx, ex, ey, ew, frameH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        // Top accent line.
        ctx.globalAlpha = alpha * (isActive ? 1 : 0.72);
        ctx.fillStyle = baseColor;
        ctx.fillRect(ex, ey, Math.min(ew, 26), 2);
        // Collision cross-hatch.
        if (ev.collision) {
          ctx.globalAlpha = alpha * 0.55;
          ctx.strokeStyle = rgba(colors.collision, 0.4);
          ctx.lineWidth = 1;
          for (let hx = ex + 6; hx < ex + ew; hx += 9) {
            ctx.beginPath();
            ctx.moveTo(hx, ey + 3);
            ctx.lineTo(hx + frameH - 5, ey + frameH - 2);
            ctx.stroke();
          }
        }
        ctx.restore();

        if (ew > 27 && (!isFuture || ew > 44)) {
          ctx.save();
          ctx.globalAlpha = isFuture ? 0.64 : 1;
          const activeAlpha = isActive ? 1 : 0.9;
          ctx.font = `500 ${compact ? 8 : 9}px ${fontMono}`;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillStyle = rgba("#f2fffc", activeAlpha);
          const label = ev.collision ? "× " + (labels[ev.kind] || ev.kind) : ev.ghost ? "DATA?" : labels[ev.kind] || ev.label;
          ctx.fillText(fitText(ctx, label, ew - 10), ex + 5, ey + (ew > 64 ? frameH / 2 - 4 : frameH / 2));
          if (ew > 58 && frameH > 24) {
            ctx.font = `8px ${fontMono}`;
            ctx.fillStyle = rgba("#d5eeeb", 0.68);
            ctx.fillText(fitText(ctx, ev.sub, ew - 10), ex + 5, ey + frameH - 8);
          }
          ctx.restore();
        } else if (!isFuture && ew > 9) {
          ctx.save();
          ctx.font = `500 7.5px ${fontMono}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillStyle = rgba(baseColor, 0.92);
          ctx.fillText(labels[ev.kind] || ev.label, ex + ew / 2, ey - 2);
          ctx.restore();
        }

        if (!ev.ghost) {
          nextHitboxes.push({ x: ex, y: ey, w: Math.max(ew, 6), h: frameH, event: ev });
        } else {
          nextHitboxes.push({ x: ex, y: ey, w: Math.max(ew, 6), h: frameH, event: ev, ghost: true });
        }
      });
      state.hitboxes = nextHitboxes;

      // Lane labels and dynamic backoff badges.
      scenario.lanes.forEach((lane, index) => {
        const y = laneY(index);
        const ly = y + Math.min(laneH * 0.28, 17);
        ctx.save();
        ctx.beginPath();
        ctx.fillStyle = lane.color;
        ctx.arc(compact ? 14 : 18, ly + 4, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `600 ${compact ? 9 : 10.5}px ${fontMono}`;
        ctx.fillStyle = "#d2e8e4";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(lane.label, compact ? 23 : 28, y + 10);
        if (!compact) {
          ctx.font = `8px ${fontSans}`;
          ctx.fillStyle = "rgba(124, 151, 154, 0.92)";
          ctx.fillText(fitText(ctx, lane.sub, left - 37), 28, y + 25);
        }
        const marker = scenario.markers.find(
          (m) => m.kind === "backoff" && m.lane === lane.id && time >= m.start - 0.01 && time <= m.end + 0.01
        );
        if (marker) {
          ctx.font = `8px ${fontMono}`;
          ctx.fillStyle = "rgba(255, 193, 107, 0.95)";
          const value = Math.max(0, marker.value - Math.floor((time - marker.start) / timing.slot));
          ctx.fillText(`BO ${value}`, compact ? 23 : 28, y + (compact ? 28 : 42));
        }
        ctx.restore();
      });

      // Playhead.
      const px = xFor(Math.min(time, scenario.duration));
      ctx.save();
      const lineGrad = ctx.createLinearGradient(0, laneTop - 8, 0, h - 18);
      lineGrad.addColorStop(0, "rgba(138, 247, 231, 0.9)");
      lineGrad.addColorStop(1, "rgba(92, 230, 212, 0.06)");
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(px, laneTop - 8);
      ctx.lineTo(px, h - 18);
      ctx.stroke();
      ctx.fillStyle = "#8af7e7";
      ctx.shadowColor = "rgba(92, 230, 212, 0.8)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(px, laneTop - 8, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Canvas fallback label.
      ctx.save();
      ctx.font = `8px ${fontMono}`;
      ctx.fillStyle = "rgba(103, 130, 134, 0.7)";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText("TIME →", x1, h - 5);
      ctx.restore();

      canvas.setAttribute(
        "aria-label",
        `空口时序图，${scenario.title}。当前 ${Math.round(time)} 微秒，共 ${Math.round(scenario.duration)} 微秒。按单步可查看关键时刻。`
      );
    }

    function showTip(ev, clientX, clientY) {
      const rect = stage.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const future = ev && state.currentTime < ev.start;
      tip.innerHTML = ev
        ? `<strong>${esc(labels[ev.kind] || ev.label)} · ${esc(ev.sub)}</strong>
           <span>${esc(ev.detail)}</span>
           ${future ? '<span class="tip-future">未来事件 · 点击查看详情</span>' : ""}`
        : "";
      tip.classList.add("is-visible");
      tip.setAttribute("aria-hidden", "false");
      const maxLeft = Math.max(8, stage.clientWidth - 292);
      tip.style.left = `${clamp(x + 14, 8, maxLeft)}px`;
      const tipHeight = tip.offsetHeight || 70;
      tip.style.top = `${clamp(y - tipHeight - 12, 8, stage.clientHeight - tipHeight - 8)}px`;
    }

    function hideTip() {
      tip.classList.remove("is-visible");
      tip.setAttribute("aria-hidden", "true");
    }

    function findHit(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      for (let i = state.hitboxes.length - 1; i >= 0; i -= 1) {
        const box = state.hitboxes[i];
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return box.event;
      }
      return null;
    }

    canvas.addEventListener("pointermove", (event) => {
      const hit = findHit(event.clientX, event.clientY);
      if (hit) {
        canvas.style.cursor = "pointer";
        showTip(hit, event.clientX, event.clientY);
      } else {
        canvas.style.cursor = "crosshair";
        hideTip();
      }
    });
    canvas.addEventListener("pointerleave", hideTip);
    canvas.addEventListener("pointerdown", (event) => {
      const hit = findHit(event.clientX, event.clientY);
      if (!hit) return;
      event.preventDefault();
      selectEvent(hit);
      showTip(hit, event.clientX, event.clientY);
    });

    ui.playBtn.addEventListener("click", () => setPlaying(!state.playing));
    ui.stepBtn.addEventListener("click", stepForward);
    ui.resetBtn.addEventListener("click", resetPlayback);
    ui.seedBtn.addEventListener("click", () => loadScenario(state.scenarioKey, { newSeed: true }));
    ui.speedRange.addEventListener("input", () => {
      state.speed = Number(ui.speedRange.value);
      ui.speedLabel.textContent = `${state.speed.toFixed(state.speed % 1 === 0 ? 0 : 2).replace(/0+$/, "").replace(/\.$/, "")}×`;
    });
    ui.scrub.addEventListener("input", () => {
      setPlaying(false);
      state.currentTime = Number(ui.scrub.value);
      state.phaseIndex = -1;
      state.visibleLogs = -1;
      updateUI();
    });
    $$(".scenario-tab").forEach((tab) => {
      tab.addEventListener("click", () => loadScenario(tab.dataset.scenario));
    });
    ui.openFrameBtn.addEventListener("click", () => {
      const ev = state.selectedEvent;
      if (!ev || !ev.frameId || !inspectorOpenFrame) return;
      inspectorOpenFrame(ev.frameId, ev.fieldId || "fc", true);
    });

    let resizeRaf = 0;
    const scheduleResize = () => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(resizeCanvas);
    };
    if ("ResizeObserver" in window) {
      new ResizeObserver(scheduleResize).observe(canvas);
    } else {
      window.addEventListener("resize", scheduleResize);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && state.playing) setPlaying(false);
    });

    loadScenario("collision");
    requestAnimationFrame(resizeCanvas);
  }

  /* ============================================================
     MULTI-USER LAB · timeline edition
     ============================================================ */

  function initMultiuser() {
    const refs = {
      mode: $("#muMode"),
      width: $("#muWidth"),
      stations: $("#muStations"),
      mruToggle: $("#mruToggle"),
      reset: $("#muResetBtn"),
      stageKicker: $("#muStageKicker"),
      stageTitle: $("#muStageTitle"),
      modeChip: $("#muModeChip"),
      dirChip: $("#muDirChip"),
      widthChip: $("#muWidthChip"),
      spectrum: $("#spectrumPanel"),
      spectrumLabel: $("#spectrumWidthLabel"),
      ruStrip: $("#ruStrip"),
      ruLegend: $("#ruLegend"),
      spatial: $("#spatialPanel"),
      spatialCount: $("#spatialCount"),
      spatialRows: $("#spatialRows"),
      spatialNote: $("#spatialNote"),
      frameTimeline: $("#muFrameTimeline"),
      segments: $("#muSegments"),
      play: $("#muPlayBtn"),
      prev: $("#muPrevBtn"),
      next: $("#muNextBtn"),
      replay: $("#muReplayBtn"),
      speedRange: $("#muSpeedRange"),
      speedLabel: $("#muSpeedLabel"),
      scrub: $("#muScrub"),
      timeReadout: $("#muTimeReadout"),
      phasePill: $("#muPhasePill"),
      phaseTime: $("#muPhaseTime"),
      phaseTitle: $("#muPhaseTitle"),
      phaseDesc: $("#muPhaseDesc"),
      phaseFields: $("#muPhaseFields"),
      phaseSource: $("#muPhaseSource"),
      caption: $("#muStageCaption"),
      title: $("#muTitle"),
      desc: $("#muDesc"),
      facts: $("#muFacts"),
      explainTag: $("#muExplainTag"),
    };
    if (!refs.mode || !refs.frameTimeline) return;

    const stations = {
      A: { label: "STA-A", color: "#69e2cb", short: "A" },
      B: { label: "STA-B", color: "#ffc16b", short: "B" },
      C: { label: "STA-C", color: "#bca1ff", short: "C" },
    };
    const bandLabels = {
      20: "20 MHz",
      40: "40 MHz",
      80: "80 MHz",
      160: "160 MHz",
      320: "320 MHz · 6 GHz",
    };
    const halfTone = { 20: "106", 40: "242", 80: "484", 160: "996", 320: "2×996" };
    const fullTone = { 20: "242-tone", 40: "484-tone", 80: "996-tone", 160: "2×996-tone", 320: "4×996-tone" };

    const state = {
      mode: "ofdma",
      width: 80,
      active: ["A", "B", "C"],
      mru: false,
    };
    let scenario = null;
    let player = null;
    let lastPhaseIndex = -1;
    let lastActivityKey = "";

    const f = (label, value) => ({ label, value });

    function activeStations() {
      return state.active.map((id) => ({ id, ...stations[id] }));
    }

    function stationNames() {
      return activeStations().map((item) => item.short).join(" / ");
    }

    function streamPlan(active) {
      const plan = active.map((item) => ({ ...item }));
      if (active.length >= 2 && plan.length < 4) plan.push({ ...active[0], extra: true });
      return plan.slice(0, 4);
    }

    function streamsFor(id, active) {
      return streamPlan(active).filter((item) => item.id === id).length;
    }

    function updateSwitchState() {
      const ofdmaMode = state.mode === "ofdma" || state.mode === "ofdma-dl";
      const canMru = ofdmaMode && state.active.length >= 2;
      refs.mruToggle.disabled = !canMru;
      if (!canMru) {
        state.mru = false;
        refs.mruToggle.checked = false;
      } else {
        refs.mruToggle.checked = state.mru;
      }
      const row = refs.mruToggle.closest(".switch-row");
      if (row) row.classList.toggle("is-disabled", !canMru);
    }

    function getRuPieces(active) {
      if (state.mode === "mimo") {
        return [{
          id: "ALL",
          color: "#5ce6d4",
          weight: 1,
          tool: "MU-MIMO",
          label: "ALL USERS",
          sub: "同一段时频资源",
        }];
      }
      if (active.length === 1) {
        return [{
          id: active[0].id,
          color: active[0].color,
          weight: 1,
          tool: "RU · 全信道",
          label: active[0].label,
          sub: `${fullTone[state.width]} / 单用户`,
        }];
      }
      if (state.mru) {
        const pieces = [
          { id: active[0].id, color: active[0].color, weight: 0.3, tool: "RU 1", label: active[0].label, sub: "主 RU" },
          { id: active[1].id, color: active[1].color, weight: 0.27, tool: "RU 2", label: active[1].label, sub: "独立 RU" },
        ];
        if (active[2]) {
          pieces.push({ id: active[2].id, color: active[2].color, weight: 0.21, tool: "RU 3", label: active[2].label, sub: "独立 RU" });
        }
        pieces.push({ id: active[0].id, color: active[0].color, weight: 0.22, tool: "MRU", label: active[0].label, sub: "附加 RU" });
        return pieces;
      }
      if (state.width === 20 && active.length === 3) {
        const sizes = [106, 106, 26];
        return active.map((item, index) => ({
          id: item.id,
          color: item.color,
          weight: sizes[index] / 242,
          tool: index === 2 ? "26-tone" : "106-tone",
          label: item.label,
          sub: "RU 频率块",
        }));
      }
      if (active.length === 2) {
        return active.map((item, index) => ({
          id: item.id,
          color: item.color,
          weight: 0.5,
          tool: `RU ${index + 1}`,
          label: item.label,
          sub: `${halfTone[state.width]}-tone 级`,
        }));
      }
      const weights = [0.4, 0.34, 0.26];
      return active.map((item, index) => ({
        id: item.id,
        color: item.color,
        weight: weights[index] || 0.25,
        tool: `RU ${index + 1}`,
        label: item.label,
        sub: "教学分区",
      }));
    }

    function renderSpectrum(active) {
      const pieces = getRuPieces(active);
      refs.ruStrip.innerHTML = pieces
        .map(
          (piece) => `
          <div class="ru-segment" data-station="${esc(piece.id)}" style="--ru-color:${piece.color};--ru-grow:${piece.weight}">
            <span class="ru-tool">${esc(piece.tool)}</span>
            <div class="ru-user"><strong>${esc(piece.label)}</strong><span>${esc(piece.sub)}</span></div>
          </div>`
        )
        .join("");
      const used = Array.from(new Set(pieces.map((piece) => piece.id)));
      refs.ruLegend.innerHTML =
        used
          .map((id) => {
            const name = id === "ALL" ? "ALL USERS（同一频率）" : stations[id]?.label || id;
            const color = id === "ALL" ? "#5ce6d4" : stations[id]?.color || "#5ce6d4";
            return `<span><i style="background:${color}"></i>${name}</span>`;
          })
          .join("") +
        (state.mode === "mimo"
          ? '<span class="legend-note-ru">MU-MIMO 不在频率维切分</span>'
          : state.mru
          ? '<span class="legend-note-ru">MRU：一个 STA 可占多个 RU；组合受标准约束</span>'
          : '<span class="legend-note-ru">RU 布局为教学示意，非完整 Allocation 表</span>');
      refs.spectrum.hidden = false;
      refs.spectrumLabel.textContent = bandLabels[state.width];
    }

    function renderSpatial(active) {
      refs.spatial.hidden = state.mode === "ofdma" || state.mode === "ofdma-dl";
      if (refs.spatial.hidden) return;
      const plan = streamPlan(active);
      refs.spatialRows.innerHTML = plan
        .map((item, index) => {
          const sublabel = state.mode === "hybrid" ? `${item.label} · RU ${(index % Math.max(active.length, 1)) + 1}` : item.label;
          return `<div class="spatial-row" data-station="${esc(item.id)}">
            <span class="spatial-label">SS ${String(index + 1).padStart(2, "0")}</span>
            <div class="spatial-bar" style="--spatial-color:${item.color}">
              <b>${esc(sublabel)}</b>
              <span>SS ${index + 1} · ${state.mode === "hybrid" ? "RU + SS" : "全信道"}</span>
            </div>
          </div>`;
        })
        .join("");
      refs.spatialCount.textContent = `${plan.length} SS`;
      refs.spatialNote.textContent =
        state.mode === "mimo"
          ? "同一时频资源上的多个空间流。空间流数量受天线、信道秩、CSI 质量和设备能力限制。"
          : "联合示意：RU 划频率，空间流划空间。标准对哪些 RU 支持 MU-MIMO 有具体约束。";
    }

    function modeMeta(active) {
      const names = active.map((item) => item.short).join(" / ");
      const count = active.length;
      const mode = state.mode;
      if (mode === "ofdma") {
        return {
          kicker: "UPLINK OFDMA · TRIGGERED",
          stageTitle: "Trigger → 多用户同时上行 → Multi-STA BA",
          modeChip: "OFDMA · UL",
          dir: "UL",
          explainTag: "UL · HE / EHT",
          title: "频率切分：同一时间，让多个 STA 上行",
          desc: "AP 竞争一次空口，然后用 Trigger 把不同 RU 分给多个 STA。被点名的 STA 在 SIFS 后同时发 TB PPDU，AP 用 Multi-STA BA 统一确认。",
          facts: [
            "同一时间 + 不同频率块 = OFDMA；调度单位是 RU。",
            `本次上行：${names || "—"}，${state.width} MHz。`,
            "Trigger 的 User Info 指定 AID12、RU、MCS、空间流和目标 RSSI。",
          ],
          caption: "关键对比：OFDMA 是频率维的并行；MU-MIMO 是空间维的并行。",
        };
      }
      if (mode === "ofdma-dl") {
        return {
          kicker: "DOWNLINK OFDMA · MU PPDU",
          stageTitle: "AP 赢得 TXOP → EHT MU PPDU → 各用户确认",
          modeChip: "OFDMA · DL",
          dir: "DL",
          explainTag: "DL · HE / EHT",
          title: "频率切分：一个 MU PPDU 同时服务多个 STA",
          desc: "AP 先赢得 TXOP，然后直接发送 EHT MU PPDU；EHT-SIG 里携带每个用户的 RU、MCS、空间流。这里没有 Trigger——Trigger 是上行调度用的。",
          facts: [
            "下行 OFDMA 不需要 Trigger；RU 分配在 EHT-SIG。",
            "接收方按自己的 RU 解调；确认按 QoS Data 的 Ack Policy 进行。",
            state.width === 320 ? "320 MHz 主要依赖 6 GHz 频谱。" : "同一 PPDU 内，不同 RU 可以承载不同用户的数据。",
          ],
          caption: "没有 Trigger，不代表没有调度：调度信息在 PPDU 的 EHT-SIG 中。",
        };
      }
      if (mode === "mimo") {
        return {
          kicker: "MU-MIMO · SPATIAL REUSE",
          stageTitle: "CSI 探测 → MU PPDU（空间流）→ BA",
          modeChip: "MU-MIMO",
          dir: "DL",
          explainTag: "CSI / SM",
          title: "空间复用：同一时频资源，分成多束空间流",
          desc: "AP 先发 NDPA + NDP 收集 CSI，再用预编码把不同空间流指向多个 STA。频率没有被切成 RU；多用户复用发生在空间维。",
          facts: [
            "MU-MIMO 复用空间流，不切频率；与 OFDMA 是不同维度。",
            "802.11ac 引入 DL MU-MIMO；802.11ax 增加 Trigger-based UL MU-MIMO。",
            "Wi-Fi 7 的标准空间流上限为 16；实际取 AP、STA 与信道能力的最小值。",
          ],
          caption: "空间流不是凭空增加的：AP 必须知道每个用户的空间信道，才能把干扰压下去。",
        };
      }
      return {
        kicker: "OFDMA × MU-MIMO · JOINT",
        stageTitle: "Trigger → RU × 空间流 → Multi-STA BA",
        modeChip: "OFDMA + MU-MIMO",
        dir: "UL",
        explainTag: "JOINT",
        title: "频率 × 空间：同时分配两种资源",
        desc: "上行 Trigger 可以同时给出每个 STA 的 RU 和空间流。频率维决定“哪些子载波”，空间维决定“在同一资源上还能叠几束数据”。",
        facts: [
          "RU 是频率资源单位；空间流是空间资源单位。",
          "两者可以组合，但不是同一维度；标准对可用 RU 与 MU-MIMO 条件有约束。",
          "这是调度概念示意，不展开完整 Trigger/EHT-SIG 位级编码。",
        ],
        caption: "先看频率有没有切分，再看空间有没有复用；两个问题分开问，就不会混。",
      };
    }

    function renderMode(active) {
      const meta = modeMeta(active);
      refs.stageKicker.textContent = meta.kicker;
      refs.stageTitle.textContent = meta.stageTitle;
      refs.modeChip.textContent = meta.modeChip;
      refs.dirChip.textContent = meta.dir;
      refs.widthChip.textContent = bandLabels[state.width];
      refs.title.textContent = meta.title;
      refs.desc.textContent = meta.desc;
      refs.facts.innerHTML = meta.facts.map((fact) => `<li>${esc(fact)}</li>`).join("");
      refs.caption.innerHTML = `<span class="caption-mark" aria-hidden="true">▸</span><span>${esc(meta.caption)}</span>`;
      refs.explainTag.textContent = meta.explainTag;
      refs.spectrumLabel.textContent = bandLabels[state.width];
    }

    function renderControls() {
      $$(".segmented", refs.mode).forEach((button) => {
        const active = button.dataset.muMode === state.mode;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      $$("button[data-width]", refs.width).forEach((button) => {
        const active = Number(button.dataset.width) === state.width;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      $$(".station-toggle", refs.stations).forEach((button) => {
        const active = state.active.includes(button.dataset.station);
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
    }

    function buildScenario(active) {
      const mode = state.mode;
      const count = active.length;
      const names = active.map((item) => item.short).join(" / ");
      const pieces = getRuPieces(active);
      let duration = 9;
      let steps = [];
      let frames = [];
      let gaps = [];
      let frameCounter = 0;

      const addStep = (at, end, highlight, title, desc, fields, source) => {
        steps.push({ at, end, highlight, title, desc, fields, source });
      };
      const addGap = (start, end, kind, label, short, desc, real) => {
        gaps.push({ start, end, kind, label, short, desc, real });
      };
      const addFrame = (lane, start, end, label, sub, kind, extra = {}) => {
        frames.push({
          id: `${mode}-${lane}-${frameCounter++}`,
          lane,
          start,
          end,
          label,
          sub,
          kind,
          ...extra,
        });
      };
      const baseLanes = [
        {
          id: "AP",
          label: "AP",
          sub: mode === "mimo" ? "探测 / 发送" : "调度 / 发送",
          color: "#5ce6d4",
        },
        ...active.map((item) => ({
          id: item.id,
          label: item.label,
          sub:
            mode === "mimo"
              ? "CSI / RX"
              : mode === "ofdma-dl"
              ? "接收 / 确认"
              : "发送 / 确认",
          color: item.color,
        })),
      ];

      if (mode === "ofdma" || mode === "hybrid") {
        const hybrid = mode === "hybrid";
        duration = 9;
        addStep(
          0,
          2,
          "control",
          hybrid ? "AP 用 Trigger 同时分配 RU 与空间流" : "AP 先竞争，再广播 Trigger",
          hybrid
            ? "AP 先用 EDCA 赢得一次 TXOP，再发 Trigger。User Info 同时指定 RU、UL MCS、空间流和目标 RSSI。"
            : "AP 先用 EDCA 赢得一次 TXOP，再发 Trigger。Trigger 不承载用户数据，它只负责告诉 STA：你在哪里、用什么参数发。",
          [
            f("Trigger Type", hybrid ? "UL OFDMA + MU-MIMO" : "Basic"),
            f("UL BW", `${state.width} MHz`),
            f("User Info", `${count} 个用户 · AID12 / RU / MCS${hybrid ? " / SS" : ""}`),
            f("RA / TA", "广播 / AP"),
          ],
          "IEEE 802.11ax-2021 Trigger frame"
        );
        addStep(
          2,
          6.7,
          "data",
          hybrid ? "STA 同时使用不同 RU 和空间流" : "多个 STA 在各自 RU 上同时发 TB PPDU",
          hybrid
            ? `STA ${names} 在 SIFS 后同时发送。频率维分成不同 RU，空间维再叠加空间流；这是一个“联合调度”的教学示意，实际组合受标准约束。`
            : `STA ${names} 在 SIFS 后同时发送。每个 STA 只在自己的 RU 上发 TB PPDU；TB PPDU 不需要 EHT-SIG，因为 RU/MCS 已由 Trigger 给出。`,
          [
            f("发送者", names),
            f("每用户 RU", active.map((item, index) => `${item.short}: RU ${index + 1}`).join(" · ")),
            f(hybrid ? "空间流" : "TB PPDU", hybrid ? active.map((item) => `${item.short}: ${streamsFor(item.id, active)} SS`).join(" · ") : "无 EHT-SIG；参数来自 Trigger"),
            f("时间关系", "SIFS 后同时开始"),
          ],
          "HE/EHT TB PPDU"
        );
        addStep(
          6.7,
          9,
          "ack",
          "AP 用 Multi-STA BA 一次确认多个 STA",
          "AP 对多个 STA 的上行数据统一响应；每个 STA 在 Multi-STA BA 里收到自己的确认信息，不必逐个轮询。",
          [
            f("确认帧", "Multi-STA BA"),
            f("对象", names),
            f("每用户信息", "AID/TID + BA Starting Sequence + Bitmap"),
            f("方向", "AP → 多个 STA"),
          ],
          "IEEE 802.11ax-2021 Multi-STA BA"
        );
        addFrame("AP", 0.35, 1.55, "TRIGGER", hybrid ? "AP → 广播 · RU + SS" : "AP → 广播 · User Info", "control");
        active.forEach((item, index) => {
          addFrame(
            item.id,
            2,
            6,
            hybrid ? "TB PPDU + SS" : "TB PPDU",
            `${item.short} → AP · RU ${index + 1}${hybrid ? ` · ${streamsFor(item.id, active)} SS` : ""}`,
            "data",
            { color: item.color }
          );
        });
        addFrame("AP", 6.7, 8.1, "MULTI-STA BA", `AP → ${names}`, "ack");
        addGap(0, 0.35, "access", "AIFS + BO", "AIFS", "AP 先通过 EDCA 赢得 TXOP；真实等待由 AIFS 与随机退避决定，这里压缩显示。", "EDCA 竞争等待");
        addGap(1.55, 2, "sifs", "SIFS", "SIFS", "Trigger 结束后的短帧间间隔；被调度的 STA 在 SIFS 后同时开始 TB PPDU。", "通常 16 µs 级");
        addGap(6, 6.7, "sifs", "SIFS", "SIFS", "TB PPDU 结束后，AP 在 SIFS 后发送 Multi-STA BA。", "通常 16 µs 级");
        addGap(8.1, 9, "idle", "收尾留白", "留白", "教学时间轴尾部没有额外空口帧；真实交换在 BA 结束后就完成了。", "无空口事件");
      } else if (mode === "ofdma-dl") {
        duration = 9.5;
        addStep(
          0,
          1.5,
          "control",
          "AP 用 EDCA 赢得 TXOP",
          "下行数据不需要 Trigger。AP 像普通发送一样先竞争信道，赢得 TXOP 后直接准备 MU PPDU。",
          [
            f("接入", "EDCA · AIFS + 随机退避"),
            f("Trigger", "不需要（Trigger 用于上行调度）"),
            f("发送方向", "AP → 多个 STA"),
            f("确认策略", "由 QoS Data 的 Ack Policy 指示"),
          ],
          "IEEE 802.11-2024 EDCA"
        );
        addStep(
          1.5,
          5.8,
          "data",
          "AP 发一个 EHT MU PPDU，内部切成多个 RU",
          `AP 把 ${names} 的数据放进同一个 EHT MU PPDU。EHT-SIG 告诉每个 STA 自己的 RU、MCS 和空间流；所有用户同时接收，不需要分别竞争。`,
          [
            f("PPDU", "EHT MU PPDU（Wi-Fi 7）"),
            f("RU 分配", "EHT-SIG 的 RU Allocation"),
            f("用户字段", "每用户 AID / RU / MCS / SS"),
            f("同时性", "同一 PPDU 内多用户同时接收"),
          ],
          "IEEE 802.11be-2024 EHT PPDU"
        );
        addStep(
          5.8,
          9.5,
          "ack",
          "各 STA 按 Ack Policy 确认",
          "STA 根据接收帧的 Ack Policy 返回 ACK/BA。多用户确认的具体调度形式可能不同；这里只展示“需要确认”的高层关系，不把它固定成唯一时序。",
          [
            f("Ack Policy", "Normal Ack / Block Ack 等"),
            f("确认方向", "STA → AP"),
            f("本页边界", "不展开 DL MU ACK 的完整调度"),
            f("关键判断", "先看 Ack Policy，不要默认所有确认同时发生"),
          ],
          "IEEE 802.11-2024 Ack Policy"
        );
        addFrame("AP", 1.5, 5.8, "EHT MU PPDU", `AP → ${names} · ${state.width} MHz`, "data", {
          segments: pieces.map((piece) => ({ color: piece.color, weight: piece.weight })),
        });
        active.forEach((item, index) => {
          addFrame(item.id, 1.5, 5.8, "RX", `来自 AP · RU ${index + 1}`, "rx", { color: item.color, rx: true });
          addFrame(item.id, 6.9 + index * 0.25, 7.7 + index * 0.25, "ACK / BA", `${item.short} → AP`, "ack");
        });
        const ackTail = 6.9 + (count - 1) * 0.25 + 0.8;
        addGap(0, 1.5, "access", "AIFS + BO", "AIFS", "AP 在发送 MU PPDU 前先竞争 TXOP；这段包含 AIFS、随机退避和发送准备，压缩显示。", "EDCA 竞争等待");
        addGap(5.8, 6.1, "sifs", "SIFS", "SIFS", "MU PPDU 结束后的短帧间间隔，接收方优先获得确认机会。", "通常 16 µs 级");
        addGap(6.1, 6.9, "process", "确认展示 / 调度", "确认", "演示把多个 STA 的确认错开显示，便于观察；真实多用户确认时序由 Ack Policy 与调度决定，不是固定的 0.8 秒。", "非固定间隔");
        addGap(ackTail, 9.5, "idle", "收尾留白", "留白", "最后一个确认帧结束后的教学留白，没有额外空口帧。", "无空口事件");
      } else if (mode === "mimo") {
        duration = 9.5;
        addStep(
          0,
          2.15,
          "csi",
          "先探测 CSI，才谈空间复用",
          "AP 发 NDPA + NDP；STA 根据 NDP 估计信道并回压缩波束成形报告。没有 CSI，AP 无法可靠地把多个空间流指向不同用户。",
          [
            f("NDPA", "NDP Announcement"),
            f("NDP", "Null Data Packet"),
            f("反馈", "Compressed Beamforming Report"),
            f("目的", "获得 CSI 后做预编码"),
          ],
          "IEEE 802.11-2021/2024 Sounding"
        );
        addStep(
          2.15,
          5.9,
          "data",
          "同一时频资源上，AP 发多个空间流",
          `AP 使用预编码向 ${names} 发送 MU PPDU。这里没有把频率切成 RU；不同用户的数据在同一频率上沿不同空间流并行。`,
          [
            f("PPDU", "MU PPDU"),
            f("多址维度", "空间流（同一时频）"),
            f("用户 / SS", active.map((item) => `${item.short}: ${streamsFor(item.id, active)} SS`).join(" · ")),
            f("关键条件", "CSI 质量 + 预编码 + 干扰抑制"),
          ],
          "IEEE 802.11ac/ax/be MU-MIMO"
        );
        addStep(
          5.9,
          9.5,
          "ack",
          "STA 按 Ack Policy 确认",
          "STA 回到确认阶段；具体用 ACK 还是 BA，与数据帧的 Ack Policy 和聚合方式有关。",
          [
            f("确认", "ACK / BA"),
            f("方向", "STA → AP"),
            f("对比", "这里频率没有切分，但空间流被切分"),
            f("边界", "不展开多用户确认的具体调度"),
          ],
          "IEEE 802.11 MAC Ack Policy"
        );
        addFrame("AP", 0.35, 0.75, "NDPA", "AP → 所有 STA", "control");
        addFrame("AP", 0.95, 1.35, "NDP", "AP → 所有 STA", "control");
        active.forEach((item) => {
          addFrame(item.id, 1.55, 2.15, "CSI REPORT", `${item.short} → AP · 反馈`, "sounding", { color: item.color });
          addFrame(item.id, 3, 5.9, "RX", `${streamsFor(item.id, active)} 条空间流`, "rx", { color: item.color, rx: true });
          addFrame(item.id, 6.9 + active.indexOf(item) * 0.25, 7.7 + active.indexOf(item) * 0.25, "ACK / BA", `${item.short} → AP`, "ack");
        });
        addFrame("AP", 3, 5.9, "MU PPDU", `AP → ${names} · ${streamPlan(active).length} SS · 同一频率`, "data", {
          layers: streamPlan(active).map((item, index) => ({
            color: item.color,
            label: `SS${index + 1} ${item.label}`,
          })),
        });
        const ackTail = 6.9 + (count - 1) * 0.25 + 0.8;
        addGap(0, 0.35, "access", "AIFS + BO", "AIFS", "AP 先竞争信道；真实等待由 AIFS 与随机退避决定，压缩显示。", "EDCA 竞争等待");
        addGap(0.75, 0.95, "sifs", "SIFS", "SIFS", "NDPA 结束后的短帧间间隔；AP 再发 NDP。", "通常 16 µs 级");
        addGap(1.35, 1.55, "sifs", "SIFS", "SIFS", "NDP 结束后的短帧间间隔；STA 开始回 CSI 反馈。", "通常 16 µs 级");
        addGap(2.15, 3, "process", "CSI 处理 / 预编码", "处理", "AP 收到 CSI 后需要处理并计算预编码/调度；这不是固定的空口帧间间隔。", "非固定处理时间");
        addGap(5.9, 6.1, "sifs", "SIFS", "SIFS", "MU PPDU 结束后的短帧间间隔；STA 准备确认。", "通常 16 µs 级");
        addGap(6.1, 6.9, "process", "确认展示 / 调度", "确认", "多个 STA 的确认被错开绘制以便阅读；真实确认时序由 Ack Policy 与调度决定。", "非固定间隔");
        addGap(ackTail, 9.5, "idle", "收尾留白", "留白", "最后一个确认帧结束后的教学留白，没有额外空口帧。", "无空口事件");
      }
      return { duration, steps, frames, gaps, lanes: baseLanes };
    }

    function updateInspector(step, index) {
      if (!step) return;
      refs.phasePill.textContent = `阶段 ${index + 1} / ${scenario.steps.length}`;
      refs.phaseTime.textContent = `${formatSeconds(step.at)}–${formatSeconds(step.end)}`;
      refs.phaseTitle.textContent = step.title;
      refs.phaseDesc.textContent = step.desc;
      refs.phaseFields.innerHTML = step.fields
        .map((field) => `<div class="stage-field"><b>${esc(field.label)}</b><span>${esc(field.value)}</span></div>`)
        .join("");
      refs.phaseSource.textContent = step.source;
    }

    function updateResourceActivity(step) {
      if (!step) return;
      const dataActive = step.highlight === "data";
      const key = `${step.highlight}-${state.mode}-${state.mru}-${state.active.join("")}`;
      if (key === lastActivityKey) return;
      lastActivityKey = key;
      refs.ruStrip.querySelectorAll(".ru-segment").forEach((segment) => {
        segment.classList.toggle("is-pulsed", dataActive);
      });
      refs.spatialRows.querySelectorAll(".spatial-bar").forEach((bar) => {
        bar.classList.toggle("is-active", dataActive);
      });
    }

    function onTick(time, meta) {
      updateFrameTimeline(refs.frameTimeline, time);
      updateTimelineSegments(refs.segments, time);
      const index = meta.phaseIndex;
      if (index !== lastPhaseIndex) {
        lastPhaseIndex = index;
        updateInspector(scenario.steps[index], index);
      }
      updateResourceActivity(scenario.steps[index]);
    }

    function onFrameClick(frame) {
      if (!player) return;
      player.pause();
      player.seek(frame.start + 0.03);
    }

    function rebuild() {
      updateSwitchState();
      const active = activeStations();
      renderControls();
      scenario = buildScenario(active);
      renderMode(active);
      renderSpectrum(active);
      renderSpatial(active);
      lastPhaseIndex = -1;
      lastActivityKey = "";
      renderFrameTimeline(refs.frameTimeline, scenario, onFrameClick);
      renderTimelineSegments(refs.segments, scenario, onFrameClick);
      if (!player) {
        player = createTimelinePlayer({
          duration: scenario.duration,
          steps: scenario.steps,
          speed: Number(refs.speedRange.value) || 0.75,
          controls: {
            play: refs.play,
            prev: refs.prev,
            next: refs.next,
            replay: refs.replay,
            speedRange: refs.speedRange,
            speedLabel: refs.speedLabel,
            scrub: refs.scrub,
            time: refs.timeReadout,
          },
          onChange: onTick,
        });
      } else {
        player.setConfig({ duration: scenario.duration, steps: scenario.steps });
      }
    }

    const setMode = (mode) => {
      state.mode = mode;
      if (mode === "mimo") state.mru = false;
      rebuild();
    };
    const setWidth = (width) => {
      state.width = width;
      rebuild();
    };
    const toggleStation = (id) => {
      if (state.active.includes(id)) {
        if (state.active.length === 1) return;
        state.active = state.active.filter((item) => item !== id);
      } else {
        state.active.push(id);
        state.active.sort((a, b) => "ABC".indexOf(a) - "ABC".indexOf(b));
      }
      rebuild();
    };

    refs.mode.addEventListener("click", (event) => {
      const button = event.target.closest("[data-mu-mode]");
      if (button) setMode(button.dataset.muMode);
    });
    refs.width.addEventListener("click", (event) => {
      const button = event.target.closest("[data-width]");
      if (button) setWidth(Number(button.dataset.width));
    });
    refs.stations.addEventListener("click", (event) => {
      const button = event.target.closest("[data-station]");
      if (button) toggleStation(button.dataset.station);
    });
    refs.mruToggle.addEventListener("change", () => {
      state.mru = refs.mruToggle.checked;
      rebuild();
    });
    refs.reset.addEventListener("click", () => {
      state.mode = "ofdma";
      state.width = 80;
      state.active = ["A", "B", "C"];
      state.mru = false;
      rebuild();
    });

    rebuild();
  }

  /* ============================================================
     BLOCK ACK LAB · timeline edition
     ============================================================ */

  function initBlockAck() {
    const refs = {
      frameTimeline: $("#baFrameTimeline"),
      segments: $("#baSegments"),
      play: $("#baPlayBtn"),
      prev: $("#baPrevBtn"),
      next: $("#baNextBtn"),
      replay: $("#baReplayBtn"),
      reset: $("#baResetBtn"),
      speedRange: $("#baSpeedRange"),
      speedLabel: $("#baSpeedLabel"),
      scrub: $("#baScrub"),
      timeReadout: $("#baTimeReadout"),
      phasePill: $("#baPhasePill"),
      phaseTime: $("#baPhaseTime"),
      phaseTitle: $("#baPhaseTitle"),
      phaseDesc: $("#baPhaseDesc"),
      phaseFields: $("#baPhaseFields"),
      phaseSource: $("#baPhaseSource"),
      lossControls: $("#lossControls"),
      lossChips: $("#lossChips"),
      txWindow: $("#txWindow"),
      txCaption: $("#txCaption"),
      txState: $("#txState"),
      txWindowTitle: $("#txWindowTitle"),
      rxScoreboard: $("#rxScoreboard"),
      rxWindowTitle: $("#rxWindowTitle"),
      baStart: $("#baStartLabel"),
      bitmap: $("#baBitmap"),
      bitmapHex: $("#bitmapHex"),
      bitmapNote: $("#bitmapNote"),
      bitReadout: $("#bitReadout"),
    };
    if (!refs.frameTimeline || !refs.txWindow) return;

    const WINDOW = 12;
    const BASE_SN = 100;
    const T = {
      sendStart: 1.3,
      sendEnd: 3.0,
      ba1Start: 3.5,
      ba1End: 4.2,
      retryStart: 5.4,
      retryEnd: 6.6,
      ba2Start: 7.0,
      ba2End: 7.6,
      slide: 7.6,
      duration: 9.5,
    };
    let lost = new Set([104]);
    let player = null;
    let scenario = null;
    let lastPhaseIndex = -1;
    let lastStateKey = "";
    let lastChipsKey = "";

    const f = (label, value) => ({ label, value });
    const lostList = () => Array.from(lost).sort((a, b) => a - b);
    const slots = (start) => Array.from({ length: WINDOW }, (_, index) => start + index);

    function buildSteps() {
      const missing = lostList();
      const missingText = missing.length ? missing.map((sn) => `SN ${sn}`).join("、") : "无（演示全部成功）";
      return [
        {
          at: 0,
          end: 1.3,
          title: "窗口就绪：先选要丢的帧",
          desc: "发送窗口为 SN 100–111。点击帧编号可以预设哪些 MPDU 在空口失败；改设置会把时间轴复位到起点。",
          fields: [
            f("发送窗口", "SN 100–111"),
            f("模拟丢失", missingText),
            f("窗口大小", "12 / 64 格（教学）"),
            f("时间轴", "示意时间，可拖动"),
          ],
          source: "IEEE 802.11 Block Ack",
        },
        {
          at: 1.3,
          end: 3.0,
          title: "发一个 A-MPDU：多个 MPDU 一次空口",
          desc: "发送端把窗口内的 MPDU 聚合进一个 A-MPDU。接收端按每个 MPDU 的序列号记分，不会为每个 MPDU 单独回 ACK。",
          fields: [
            f("聚合", "A-MPDU（多个 MPDU）"),
            f("序列号", "发送时分配，重传时保持不变"),
            f("Retry", "首次发送为 0"),
            f("Ack Policy", "Block Ack / Implicit BA"),
          ],
          source: "IEEE 802.11-2024 MAC aggregation",
        },
        {
          at: 3.0,
          end: 4.2,
          title: "BA① 返回：位图标出缺口",
          desc: "接收端回 Block Ack：位图 bit i 对应 Starting Sequence + i。1 表示收到，0 表示缺失；发送窗口不会越过最老的缺口。",
          fields: [
            f("BA Control", "压缩位图示例"),
            f("Starting Sequence", "SN 100 · fragment 0"),
            f("Bitmap", "bit i → SN 100 + i"),
            f("缺失", missingText),
          ],
          source: "802.11-2024 BA bitmap",
        },
        {
          at: 4.2,
          end: 7.0,
          title: "只重传缺口，不重发整批",
          desc: "发送端只重传位图中为 0 的 MPDU。序列号不变，Retry 位置 1；接收方按序列号合并，而不是把它当成新数据。",
          fields: [
            f("重传对象", missingText),
            f("序列号", "不变"),
            f("Retry", "置 1"),
            f("窗口规则", "重传窗口不越过最老缺口"),
          ],
          source: "802.11 Block Ack retransmission",
        },
        {
          at: 7.0,
          end: 9.5,
          title: "后续 BA 补齐 → 窗口前移",
          desc: "缺口补齐后，后续 BA 把位图补为全 1；发送窗口向前滑动到 SN 112–123。连续确认是窗口推进的前提。",
          fields: [
            f("后续 BA", missing.length ? "位图补齐为全 1" : "无需重传"),
            f("旧窗口", "SN 100–111 完成"),
            f("新窗口", "SN 112–123"),
            f("序列号空间", "12 bit，按 4096 回绕"),
          ],
          source: "802.11 Block Ack window",
        },
      ];
    }

    function buildScenario() {
      const steps = buildSteps();
      const missing = lostList();
      const frames = [
        {
          id: "ba-ampdu",
          lane: "AP",
          start: T.sendStart,
          end: T.sendEnd,
          label: "A-MPDU",
          sub: `${WINDOW} MPDUs · SN 100–111`,
          kind: "data",
        },
        {
          id: "ba-ba1",
          lane: "STA",
          start: T.ba1Start,
          end: T.ba1End,
          label: "BA①",
          sub: "位图 + Starting Sequence",
          kind: "ack",
        },
      ];
      if (missing.length) {
        frames.push({
          id: "ba-retry",
          lane: "AP",
          start: T.retryStart,
          end: T.retryEnd,
          label: "RETRY",
          sub: `${missing.length} 个缺口 MPDU`,
          kind: "data",
        });
        frames.push({
          id: "ba-ba2",
          lane: "STA",
          start: T.ba2Start,
          end: T.ba2End,
          label: "BA②",
          sub: "补齐后的位图",
          kind: "ack",
        });
      }
      const gaps = [
        {
          start: 0,
          end: T.sendStart,
          kind: "idle",
          label: "准备阶段",
          short: "准备",
          desc: "窗口与 BA agreement 已就绪；这里没有空口帧，也不是 SIFS。播放从这里开始时只是准备时间。",
          real: "无空口事件",
        },
        {
          start: T.sendEnd,
          end: T.ba1Start,
          kind: "sifs",
          label: "SIFS",
          short: "SIFS",
          desc: "A-MPDU 结束后，接收端在 SIFS 后回 Block Ack。真实间隔是微秒级，这里被压缩。",
          real: "通常 16 µs 级",
        },
        ...(missing.length
          ? [
              {
                start: T.ba1End,
                end: T.retryStart,
                kind: "process",
                label: "BA① 处理 / 重传准备",
                short: "处理",
                desc: "发送端解析位图并准备重传；这一段不是固定的空口帧间间隔，长度是教学压缩。",
                real: "非固定处理时间",
              },
              {
                start: T.retryEnd,
                end: T.ba2Start,
                kind: "sifs",
                label: "SIFS",
                short: "SIFS",
                desc: "重传的 A-MPDU 结束后，接收端在 SIFS 后回后续 BA。",
                real: "通常 16 µs 级",
              },
            ]
          : [
              {
                start: T.ba1End,
                end: T.ba2Start,
                kind: "idle",
                label: "无需重传",
                short: "留白",
                desc: "没有缺口，不需要 RETRY/BA②；这一段只表示窗口状态推进，没有空口帧。",
                real: "无空口事件",
              },
            ]),
        {
          start: missing.length ? T.ba2End : T.ba2Start,
          end: T.duration,
          kind: "idle",
          label: "收尾 / 窗口滑动",
          short: "收尾",
          desc: "窗口向前滑动是发送端/接收端的状态更新，不是空口帧；时间轴尾部留白。",
          real: "无空口事件",
        },
      ];
      return {
        duration: T.duration,
        steps,
        frames,
        gaps,
        lanes: [
          { id: "AP", label: "AP / 发送端", sub: "A-MPDU", color: "#5ce6d4" },
          { id: "STA", label: "STA-A / 接收端", sub: "BA bitmap", color: "#79e6a4" },
        ],
      };
    }

    function derive(time) {
      const sentCount =
        time < T.sendStart
          ? 0
          : time >= T.sendEnd
          ? WINDOW
          : Math.min(WINDOW, Math.max(0, Math.floor(((time - T.sendStart) / (T.sendEnd - T.sendStart)) * WINDOW) + 1));
      const sent = new Set(slots(BASE_SN).slice(0, sentCount));
      const beforeFinalBa = time < T.ba2Start;
      const received = new Set();
      slots(BASE_SN).forEach((sn) => {
        if (!sent.has(sn)) return;
        if (!lost.has(sn)) {
          received.add(sn);
        } else if (!beforeFinalBa) {
          received.add(sn);
        }
      });
      const advanced = time >= T.slide;
      const windowStart = advanced ? BASE_SN + WINDOW : BASE_SN;
      const windowSNs = slots(windowStart);
      const missing = lostList().filter((sn) => !received.has(sn));
      const statusFor = (sn) => {
        if (advanced) return "unsent";
        if (received.has(sn)) return "acked";
        if (lost.has(sn)) {
          if (time >= T.retryStart) return "retrying";
          if (time >= T.ba1Start) return "lost";
        }
        if (sent.has(sn)) return "ready";
        return "unsent";
      };
      const bits = slots(BASE_SN).map((sn) => (received.has(sn) ? 1 : 0));
      const baVisible = time >= T.ba1Start;
      const finalBaVisible = time >= T.ba2Start;
      return {
        time,
        sentCount,
        sent,
        received,
        advanced,
        windowStart,
        windowSNs,
        missing,
        statusFor,
        bits,
        baVisible,
        finalBaVisible,
        displayBits: advanced || finalBaVisible ? slots(BASE_SN).map(() => 1) : bits,
        baLabel: advanced
          ? "最后一次 BA · start SN = 100"
          : finalBaVisible
          ? "BA② · start SN = 100"
          : baVisible
          ? "BA① · start SN = 100"
          : "BA start SN = 100",
      };
    }

    function statusLabel(status) {
      return {
        unsent: "UNSENT",
        ready: "SENT",
        lost: "MISS",
        retrying: "RETRY",
        acked: "ACKED",
      }[status];
    }

    function renderLossChips(derived) {
      const chipStart = derived.advanced ? BASE_SN + WINDOW : BASE_SN;
      const key = `${chipStart}-${derived.advanced}-${Array.from(lost).sort((a, b) => a - b).join(",")}`;
      if (key === lastChipsKey) return;
      lastChipsKey = key;
      refs.lossChips.innerHTML = "";
      slots(chipStart).forEach((sn) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `loss-chip${!derived.advanced && lost.has(sn) ? " is-lost" : ""}`;
        button.textContent = String(sn);
        button.title = derived.advanced ? "窗口已前移；重播或重置后再修改" : `${lost.has(sn) ? "取消" : "模拟"}丢失 SN ${sn}`;
        button.disabled = derived.advanced;
        button.addEventListener("click", () => {
          if (derived.advanced) return;
          if (lost.has(sn)) lost.delete(sn);
          else lost.add(sn);
          player.pause();
          rebuildForLoss();
        });
        refs.lossChips.appendChild(button);
      });
    }

    function renderWindow(derived) {
      refs.txWindow.innerHTML = "";
      refs.txWindowTitle.textContent = `发送端窗口 · SN ${derived.windowStart}–${derived.windowStart + WINDOW - 1}`;
      derived.windowSNs.forEach((sn) => {
        const status = derived.statusFor(sn);
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = `win-cell is-${status}`;
        cell.disabled = derived.advanced;
        cell.innerHTML = `<span class="win-sn">${sn}</span><span class="win-status">${statusLabel(status)}</span>${
          status === "retrying" ? '<span class="retry-mark">RETRY</span>' : ""
        }`;
        cell.title = derived.advanced ? "窗口已前移" : `SN ${sn} · 点击模拟丢失（会重置时间轴）`;
        cell.addEventListener("click", () => {
          if (derived.advanced || !lost.has(sn) && lost.size >= WINDOW) return;
          if (lost.has(sn)) lost.delete(sn);
          else lost.add(sn);
          player.pause();
          rebuildForLoss();
        });
        refs.txWindow.appendChild(cell);
      });
      refs.txState.textContent = derived.advanced ? "SLIDE" : derived.time < T.sendStart ? "READY" : derived.time < T.ba1Start ? "TX" : derived.time < T.retryStart ? "BA" : derived.time < T.ba2Start ? "RETRY" : "DONE";
      if (derived.advanced) {
        refs.txCaption.textContent = "上一轮已成功推进窗口。新窗口内的 MPDU 仍是未发送状态。";
      } else if (derived.time < T.sendStart) {
        refs.txCaption.textContent = "当前窗口就绪。点击帧编号预设丢失，再播放或单步观察 BA。";
      } else if (derived.time < T.ba1Start) {
        refs.txCaption.textContent = `A-MPDU 正在发送：已离开发送端 ${derived.sentCount}/${WINDOW} 个 MPDU。`;
      } else if (derived.time < T.retryStart) {
        const oldest = derived.missing[0];
        refs.txCaption.textContent = derived.missing.length
          ? `BA① 返回：${derived.missing.length} 个缺口，最老是 SN ${oldest}。窗口不能越过它。`
          : "BA① 返回：全部为 1，没有缺口；窗口可以继续推进。";
      } else if (derived.time < T.ba2Start) {
        const retryText = derived.missing.length ? derived.missing.map((sn) => `SN ${sn}`).join("、") : "无需重传";
        refs.txCaption.textContent = `只重传缺口：${retryText}；序列号保持不变。`;
      } else if (derived.time < T.slide) {
        refs.txCaption.textContent = "BA② 补齐：位图全为 1，窗口即将从 SN 100–111 滑到 112–123。";
      } else {
        refs.txCaption.textContent = `连续确认后，窗口从 SN 100–111 滑到 SN 112–123。`;
      }
    }

    function renderScoreboard(derived) {
      refs.rxScoreboard.innerHTML = "";
      refs.rxWindowTitle.textContent = derived.advanced ? "接收端记分板 · 下一窗口（尚未收到）" : "接收端记分板（scoreboard）";
      derived.windowSNs.forEach((sn) => {
        const sent = derived.sent.has(sn);
        const got = derived.received.has(sn);
        const cell = document.createElement("div");
        cell.className = `score-cell${sent ? (got ? " got" : " miss") : ""}`;
        cell.innerHTML = `<b>${sn}</b><span>${sent ? (got ? "✓" : "—") : "·"}</span>`;
        refs.rxScoreboard.appendChild(cell);
      });
    }

    function renderBitmap(derived) {
      refs.baStart.textContent = derived.baLabel;
      const ready = derived.baVisible || derived.advanced;
      refs.bitmap.innerHTML = derived.displayBits
        .map((bit, index) => {
          const sn = BASE_SN + index;
          const meaning = buttonMeaning(bit, sn, ready);
          return `<button type="button" class="bitmap-bit ${bit ? "is-one" : "is-zero"}" data-bit="${index}" data-sn="${sn}" data-value="${bit}" data-ready="${ready}" title="bit ${index} → SN ${sn} · ${meaning}">
            <b>${bit}</b><span>${index}</span>
          </button>`;
        })
        .join("");
      refs.bitmapHex.textContent = `0b${derived.displayBits.join("")}`;
      if (refs.bitReadout) {
        refs.bitReadout.textContent = ready
          ? "读法：bit 0 → SN 100；bit 4 → SN 104。点击任意 bit 试读。"
          : "BA 尚未返回：此时每位只是占位 0，不能用来判断收没收到。";
      }
      if (derived.advanced) {
        refs.bitmapNote.textContent = "这是上一轮最后一次 BA 的位图（全 1）。发送窗口已切换到 SN 112–123。";
      } else if (derived.finalBaVisible) {
        refs.bitmapNote.textContent = "后续 BA：缺口已被补齐，位图为全 1。只有连续确认后才能整体前移窗口。";
      } else if (derived.baVisible) {
        refs.bitmapNote.textContent = derived.missing.length
          ? `bit 0 对应 SN 100，bit 4 对应 SN 104。当前为 0：${derived.missing.map((sn) => `SN ${sn}`).join("、")}；窗口会停在最老的缺口。`
          : "bit 0 对应 SN 100。全部位为 1：当前窗口内的 MPDU 都已确认。";
      } else {
        refs.bitmapNote.textContent = "BA 尚未返回。位图从 BA Starting Sequence Control 指定的序列号起算。";
      }
    }

    function buttonMeaning(bit, sn, ready) {
      if (!ready) return "BA 尚未返回，不能判断";
      return bit ? `1 · 已收到 SN ${sn}` : `0 · 缺失 SN ${sn}`;
    }

    function renderInspector(index) {
      const step = scenario.steps[index];
      if (!step) return;
      refs.phasePill.textContent = `阶段 ${index + 1} / ${scenario.steps.length}`;
      refs.phaseTime.textContent = `${formatSeconds(step.at)}–${formatSeconds(step.end)}`;
      refs.phaseTitle.textContent = step.title;
      refs.phaseDesc.textContent = step.desc;
      refs.phaseFields.innerHTML = step.fields.map((field) => `<div class="stage-field"><b>${esc(field.label)}</b><span>${esc(field.value)}</span></div>`).join("");
      refs.phaseSource.textContent = step.source;
    }

    function signatureFor(derived, phaseIndex) {
      return `${derived.sentCount}|${derived.received.size}|${derived.advanced}|${derived.missing.join(",")}|${phaseIndex}`;
    }

    function onTick(time, meta) {
      updateFrameTimeline(refs.frameTimeline, time);
      updateTimelineSegments(refs.segments, time);
      const derived = derive(time);
      const key = signatureFor(derived, meta.phaseIndex);
      if (key !== lastStateKey) {
        lastStateKey = key;
        renderWindow(derived);
        renderScoreboard(derived);
        renderBitmap(derived);
        renderLossChips(derived);
      }
      if (meta.phaseIndex !== lastPhaseIndex) {
        lastPhaseIndex = meta.phaseIndex;
        renderInspector(meta.phaseIndex);
      }
    }

    function onFrameClick(frame) {
      if (!player) return;
      player.pause();
      player.seek(frame.start + 0.03);
    }

    function rebuildForLoss() {
      player?.pause();
      scenario = buildScenario();
      renderFrameTimeline(refs.frameTimeline, scenario, onFrameClick);
      renderTimelineSegments(refs.segments, scenario, onFrameClick);
      lastPhaseIndex = -1;
      lastStateKey = "";
      lastChipsKey = "";
      if (!player) {
        player = createTimelinePlayer({
          duration: scenario.duration,
          steps: scenario.steps,
          speed: Number(refs.speedRange.value) || 0.75,
          controls: {
            play: refs.play,
            prev: refs.prev,
            next: refs.next,
            replay: refs.replay,
            speedRange: refs.speedRange,
            speedLabel: refs.speedLabel,
            scrub: refs.scrub,
            time: refs.timeReadout,
          },
          onChange: onTick,
        });
      } else {
        player.setConfig({ duration: scenario.duration, steps: scenario.steps });
      }
    }

    refs.bitmap.addEventListener("click", (event) => {
      const button = event.target.closest(".bitmap-bit");
      if (!button) return;
      const bit = Number(button.dataset.bit);
      const sn = Number(button.dataset.sn);
      const value = button.dataset.value;
      const ready = button.dataset.ready === "true";
      refs.bitmap.querySelectorAll(".bitmap-bit").forEach((item) => item.classList.remove("is-selected"));
      button.classList.add("is-selected");
      if (!ready) {
        refs.bitReadout.textContent = `bit ${bit} 对应 SN ${sn}，但 BA 尚未返回；此时的 0 只是占位，不代表缺失。`;
        return;
      }
      refs.bitReadout.textContent = value === "1"
        ? `bit ${bit} → SN ${sn}：位值 1，表示这个 MPDU 已正确收到。`
        : `bit ${bit} → SN ${sn}：位值 0，表示这个 MPDU 缺失；窗口不能越过 SN ${sn} 这个缺口。`;
    });

    refs.reset.addEventListener("click", () => {
      lost = new Set([104]);
      if (player) {
        player.pause();
        player.seek(0);
      }
      rebuildForLoss();
    });

    rebuildForLoss();
  }

  /* ============================================================
     00 · DATA JOURNEY
     A stage-based reading animation. It deliberately does not pretend
     that a logical stage is a fixed number of microseconds: the exact
     DIFS/AIFS/BO/SIFS timeline lives in the air lab.
     ============================================================ */

  function initDataJourney() {
    const lab = $("#journeyLab");
    const rail = $("#journeyRail");
    const packet = $("#journeyPacket");
    if (!lab || !rail || !packet) return;

    const NODES = [
      { name: "应用", sub: "HTTP" },
      { name: "IP / TCP", sub: "MSDU" },
      { name: "802.11 MAC", sub: "MPDU" },
      { name: "安全", sub: "CCMP / GCMP" },
      { name: "PHY", sub: "PPDU" },
      { name: "空口", sub: "DATA → ACK" },
      { name: "AP", sub: "解密 · 转发" },
      { name: "服务器", sub: "响应回程" },
    ];

    const STAGES = [
      {
        node: "应用",
        nodes: [0],
        packetLabel: "HTTP",
        packetNote: "应用层产生一个请求；此时还没有 802.11 帧，也没有 IP/TCP 头。",
        fields: [
          { label: "HTTP GET /index.html", sub: "应用数据", tone: "app", grow: 1 },
        ],
        title: "① 应用产生请求",
        desc: "浏览器要访问一个页面，应用层产生 HTTP 请求。从 802.11 的角度看，接下来它只是上层交下来的一串字节；Wi-Fi 不负责解释 HTTP。",
        rigor: "HTTP 属于应用层；802.11 MAC 只负责把上层交下来的 MSDU 送过空口。AP 若同时是路由器，上层转发逻辑另算。",
        link: ["#protocol", "先看入网与协议栈位置 →"],
      },
      {
        node: "IP / TCP",
        nodes: [1],
        packetLabel: "MSDU 载荷",
        packetNote: "IP/TCP 头 + HTTP 一起成为 MAC 的载荷。802.11 不解析 TCP 端口或 HTTP 内容。",
        fields: [
          { label: "IP 头", sub: "三层地址 / 路由", tone: "ip", grow: 1 },
          { label: "TCP 头", sub: "端口 / 序号 / 重传", tone: "tcp", grow: 1 },
          { label: "HTTP GET", sub: "应用数据", tone: "app", grow: 1.3 },
        ],
        title: "② 上层封装：IP / TCP",
        desc: "请求被 IP 和 TCP 封装。到 802.11 MAC 眼里，这些头加上 HTTP 数据合起来就是交给 MAC 服务的载荷（MSDU）。",
        rigor: "MSDU 是 802.11 MAC 服务数据单元；802.11 MAC 不解析 IP/TCP。IP 可达性、DHCP、DNS 与 TCP 语义不由 802.11 完成。",
        link: ["#protocol", "看“关联 ≠ IP 连通”的边界 →"],
      },
      {
        node: "802.11 MAC",
        nodes: [2],
        packetLabel: "MPDU",
        packetNote: "MAC 头 + payload + FCS（加密后帧体改变，最终 FCS 会按最终帧重新计算）。此刻 Protected=0，载荷还是明文。",
        fields: [
          { label: "802.11 MAC 头", sub: "类型 / 地址 / QoS / 序号", tone: "mac", grow: 1.25 },
          { label: "IP / TCP / HTTP", sub: "MSDU 载荷", tone: "app", grow: 1.4 },
          { label: "FCS", sub: "CRC 校验（不是加密）", tone: "fcs", grow: 0.5 },
        ],
        title: "③ 802.11 MAC 封装：成为 MPDU",
        desc: "MAC 加上 802.11 头：Frame Control、Duration、地址、Sequence Control、QoS Control 等，并在尾部加 FCS。802.11 帧和上层 IP 包不是同一个东西。",
        rigor: "FCS 是 CRC 错误检测，不是加密或身份认证；最终 FCS 在加密/保护处理之后按最终帧计算。MPDU 是 MAC 帧；PPDU 是 PHY 在空口实际发送的对象，两者层面不同。",
        link: ["#frames", "拆开 MPDU 的字段与地址 →"],
      },
      {
        node: "安全",
        nodes: [3],
        packetLabel: "受保护 MPDU",
        packetNote: "MAC 头仍可见（部分字段作为 AAD）；密钥不是“把整帧都涂黑”。",
        fields: [
          { label: "MAC 头（可见）", sub: "部分字段参与完整性校验", tone: "mac", grow: 1 },
          { label: "CCMP / GCMP 头 + PN", sub: "加密套件 / 重放计数", tone: "cipher", grow: 0.8 },
          { label: "密文 payload", sub: "AES 保护的内容", tone: "cipher", grow: 1.45 },
          { label: "MIC", sub: "完整性标签", tone: "mic", grow: 0.55 },
          { label: "FCS", sub: "CRC，不是保密", tone: "fcs", grow: 0.45 },
        ],
        title: "④ 安全封装：保护帧体",
        desc: "若网络启用 WPA2/WPA3，发送端用 PTK（单播）或 GTK（组播）做 CCMP/GCMP 保护：载荷变为密文，并附带 PN 与 MIC；Frame Control 的 Protected 位置 1。",
        rigor: "加密保护的是帧体与相应完整性字段；部分 MAC 头字段仍可见并作为 AAD 参与校验；最终 FCS 会随加密后的帧重新计算。FCS 不提供保密或身份认证。开放网络没有这一步。具体流程见 05 加密流程。",
        link: ["#security", "进入加密流程与 4-way 动画 →"],
      },
      {
        node: "PHY",
        nodes: [4],
        packetLabel: "PPDU",
        packetNote: "PSDU 里装着 MPDU / A-MPDU；PHY 前导负责同步与信令。",
        fields: [
          { label: "PHY 前导", sub: "同步 / 训练 / 信令", tone: "phy", grow: 0.9 },
          { label: "PSDU", sub: "受保护的 MPDU / A-MPDU", tone: "cipher", grow: 1.7 },
        ],
        title: "⑤ PHY 封装：形成 PPDU",
        desc: "PHY 在 PSDU 前加上前导和训练字段，选择带宽、MCS、GI、空间流，必要时通过 OFDMA 的 RU 或 MU-MIMO 发送给多个用户，组成 PPDU。",
        rigor: "PPDU 才是空口上实际发送的物理层对象；前导不是 MAC 帧头，也没有 STA 的 MAC 地址。DATA 的空中时长取决于 PPDU 参数，不是固定微秒数。",
        link: ["#multiuser", "看 OFDMA / MU-MIMO 与 PPDU →"],
      },
      {
        node: "空口",
        nodes: [4, 5],
        packetLabel: "空口交换",
        packetNote: "5 GHz 参考：AIFS[BE] 43 + BO 18（示例）→ DATA → SIFS 16 → ACK；DATA 长度随 PPDU。",
        fields: [
          { label: "AIFS + BO", sub: "先竞争；BO 到 0", tone: "air", grow: 1 },
          { label: "DATA", sub: "PPDU", tone: "data", grow: 1.5 },
          { label: "SIFS", sub: "短帧间间隔", tone: "sifs", grow: 0.5 },
          { label: "ACK", sub: "这一跳的确认", tone: "ack", grow: 0.6 },
        ],
        title: "⑥ 空口竞争与 DATA → ACK",
        desc: "STA 先按 EDCA 等 AIFS[AC] 并做随机 BO；BO=0 且信道空闲才发送 DATA。若启用 RTS/CTS，则先 RTS→SIFS→CTS→SIFS→DATA。接收端成功接收后在 SIFS 后回 ACK。",
        rigor: "这条阶段条不是微秒比例图：真正的 AIFS/DIFS、BO、SIFS、ACK 超时和碰撞重竞争在 01 实验用精确时间轴展示。ACK 只确认这一跳空口，不是 TCP/HTTP 的端到端确认。",
        link: ["#air", "看精确到微秒的 AIFS / BO / SIFS 时隙 →"],
      },
      {
        node: "AP",
        nodes: [6],
        packetLabel: "AP 内部",
        packetNote: "AP 做 PHY/MAC 接收、FCS 与安全校验、地址/转发判断；ACK 回到 STA，数据转到 802.3。",
        fields: [
          { label: "PHY 解码 / FCS", sub: "先验证空口帧", tone: "phy", grow: 1 },
          { label: "解密 / MIC / PN", sub: "安全校验后还原载荷", tone: "cipher", grow: 1 },
          { label: "MSDU", sub: "IP / TCP / HTTP", tone: "app", grow: 1.2 },
          { label: "802.3 / 上层", sub: "桥接 / 路由", tone: "eth", grow: 1 },
        ],
        title: "⑦ AP 接收、解密、转发",
        desc: "AP 先从空口正确收到并解码 PPDU，之后按安全与转发规则处理：受保护帧用相应密钥解密并校验 MIC/PN，再按地址把 MSDU 送进桥接/路由路径。STA 在空口侧收到 ACK。",
        rigor: "802.11 ACK 只说明 AP 收到了这一跳的空口帧；不等于服务器已经收到，也不等于 TCP 已确认。AP 内 FCS/安全/转发的具体先后与时延依实现和硬件架构而不同。",
        link: ["#protocol", "看 AP 与三层转发的边界 →"],
      },
      {
        node: "服务器",
        nodes: [7, 6, 5, 4, 3, 2, 1, 0],
        packetLabel: "HTTP 响应",
        packetNote: "响应沿反方向回来：服务器 → AP → 下行空口 → STA → 浏览器；下行同样要竞争、加密、ACK。",
        fields: [
          { label: "HTTP 200 OK", sub: "应用响应", tone: "app", grow: 1.2 },
          { label: "下行 DATA", sub: "AP → STA；再加密", tone: "data", grow: 1.3 },
          { label: "SIFS → ACK", sub: "由 STA 确认", tone: "ack", grow: 0.8 },
        ],
        title: "⑧ 服务器响应：沿反方向返回",
        desc: "服务器处理请求后返回响应。AP 把下行响应发往 STA，单向单播时用 STA 的 PTK 保护；下行同样需要 EDCA 竞争、DATA 与 ACK。STA 收到、校验后交给上层，浏览器才拿到 HTTP 响应。",
        rigor: "上行与下行的空口传输是两次独立传输；单播下行通常用 STA 的 PTK，组播/广播属于不同场景。802.11 ACK 不跨越 AP，也不等同于 TCP/HTTP 层确认。",
        link: ["#security", "回看单播 / 组播的密钥与保护范围 →"],
      },
    ];

    let stage = 0;
    let playing = false;
    let elapsed = 0;
    let lastTs = 0;
    let rafId = 0;
    let autoStarted = false;
    const STAGE_MS = 4300;
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function renderFields(fields) {
      return fields
        .map(
          (field) =>
            `<div class="journey-field tone-${field.tone}" style="flex-grow:${field.grow || 1}"><b>${esc(field.label)}</b><small>${esc(field.sub)}</small></div>`
        )
        .join("");
    }

    function renderRail() {
      rail.innerHTML = NODES.map(
        (node, index) =>
          `<button class="journey-node" type="button" role="tab" data-journey-stage="${index}" aria-selected="false" aria-label="阶段 ${index + 1}：${esc(node.name)}">
            <span class="journey-node-no">${String(index + 1).padStart(2, "0")}</span>
            <span class="journey-node-copy"><b>${esc(node.name)}</b><small>${esc(node.sub)}</small></span>
            <span class="journey-node-dot" aria-hidden="true"></span>
          </button>`
      ).join("");
    }

    function renderStage(index) {
      const item = STAGES[index];
      if (!item) return;
      document.querySelectorAll("#journeyRail .journey-node").forEach((button, nodeIndex) => {
        const active = nodeIndex === index;
        const passed = nodeIndex < index && !(index === STAGES.length - 1);
        const returning = index === STAGES.length - 1 && item.nodes.includes(nodeIndex);
        button.classList.toggle("is-active", active);
        button.classList.toggle("is-done", passed);
        button.classList.toggle("is-return", returning);
        button.setAttribute("aria-selected", String(active));
      });
      $("#journeyPacketLabel").textContent = item.packetLabel;
      $("#journeyPacket").innerHTML = renderFields(item.fields);
      $("#journeyPacket").dataset.stage = String(index);
      $("#journeyPacketNote").textContent = item.packetNote;
      $("#journeyStepCount").textContent = `${String(index + 1).padStart(2, "0")} / ${String(STAGES.length).padStart(2, "0")}`;
      $("#journeyNodeName").textContent = item.node;
      $("#journeyTitle").textContent = item.title;
      $("#journeyDesc").textContent = item.desc;
      $("#journeyRigor").textContent = `严谨边界：${item.rigor}`;
      const link = $("#journeyLink");
      link.href = item.link[0];
      link.textContent = item.link[1];
      $("#journeyProgressLabel").textContent = `逻辑阶段 ${index + 1} / ${STAGES.length}`;
      $("#journeyProgress").style.width = "0%";
      const play = $("#journeyPlay");
      if (play) {
        play.classList.toggle("is-playing", playing);
        play.setAttribute("aria-label", playing ? "暂停数据旅程" : "播放数据旅程");
        play.textContent = playing ? "❚❚ 暂停" : "▶ 播放";
      }
      lab.classList.toggle("is-returning", index === STAGES.length - 1);
    }

    function stop() {
      playing = false;
      elapsed = 0;
      lastTs = 0;
      cancelAnimationFrame(rafId);
      rafId = 0;
      const play = $("#journeyPlay");
      if (play) {
        play.classList.remove("is-playing");
        play.setAttribute("aria-label", "播放数据旅程");
        play.textContent = "▶ 播放";
      }
      $("#journeyProgress").style.width = "0%";
    }

    function tick(ts) {
      if (!playing) return;
      if (!lastTs) lastTs = ts;
      elapsed += ts - lastTs;
      lastTs = ts;
      const pct = Math.min(100, (elapsed / STAGE_MS) * 100);
      $("#journeyProgress").style.width = `${pct}%`;
      if (elapsed >= STAGE_MS) {
        if (stage < STAGES.length - 1) {
          stage += 1;
          elapsed = 0;
          renderStage(stage);
        } else {
          playing = false;
          elapsed = 0;
          lastTs = 0;
          cancelAnimationFrame(rafId);
          rafId = 0;
          $("#journeyProgress").style.width = "100%";
          const play = $("#journeyPlay");
          if (play) {
            play.classList.remove("is-playing");
            play.setAttribute("aria-label", "重播数据旅程");
            play.textContent = "↺ 重播";
          }
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    }

    function play() {
      if (playing) return;
      if (stage === STAGES.length - 1) {
        stage = 0;
        renderStage(0);
      }
      playing = true;
      elapsed = 0;
      lastTs = 0;
      const playBtn = $("#journeyPlay");
      if (playBtn) {
        playBtn.classList.add("is-playing");
        playBtn.setAttribute("aria-label", "暂停数据旅程");
        playBtn.textContent = "❚❚ 暂停";
      }
      rafId = requestAnimationFrame(tick);
    }

    function goTo(index) {
      stop();
      stage = Math.max(0, Math.min(STAGES.length - 1, index));
      renderStage(stage);
    }

    rail.addEventListener("click", (event) => {
      const button = event.target.closest("[data-journey-stage]");
      if (!button) return;
      autoStarted = true;
      goTo(Number(button.dataset.journeyStage));
    });

    $("#journeyPrev")?.addEventListener("click", () => {
      autoStarted = true;
      goTo(stage - 1);
    });
    $("#journeyNext")?.addEventListener("click", () => {
      autoStarted = true;
      goTo(stage + 1);
    });
    $("#journeyReplay")?.addEventListener("click", () => {
      autoStarted = true;
      stop();
      stage = 0;
      renderStage(0);
      play();
    });
    $("#journeyPlay")?.addEventListener("click", () => {
      autoStarted = true;
      if (playing) {
        stop();
        return;
      }
      play();
    });

    renderRail();
    renderStage(0);

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (autoStarted || reduceMotion) return;
          if (entries.some((entry) => entry.isIntersecting)) {
            autoStarted = true;
            window.setTimeout(() => {
              if (!playing && stage === 0) play();
            }, 550);
            observer.disconnect();
          }
        },
        { threshold: 0.28 }
      );
      observer.observe(lab);
    }
  }

  /* ============================================================
     05 · SECURITY / ENCRYPTION
     A logic-order teaching lab: modes, stage sequence, 4-way
     handshake, and the protected-frame shape. Timing is deliberately
     not drawn to scale; EAPOL-Key frames still contend like any other
     802.11 frames and are acknowledged after SIFS.
     ============================================================ */

  function initSecurityLab() {
    const lab = $("#securityLab");
    if (!lab) return;

    function openSystemStage() {
      return {
        short: "Open System",
        kind: "认证",
        title: "Open System 认证：先建立链路层身份",
        desc: "STA 先与 AP 完成 802.11 Authentication。Open System 几乎不验证用户身份，只是链路层的认证算法；WPA2/WPA3-Enterprise 常见先走这一步（WPA3-Personal 改用 SAE）。",
        points: [
          "Authentication 帧回答“能不能进入下一阶段”，不是“用户密码对不对”。",
          "Open System 不产生 PMK，也不加密数据。",
          "认证成功 → 才能发 Association Request；认证完成 ≠ 关联完成。",
        ],
        caution: "不要把 Open System 认证当作 WPA 的加密；它只是认证算法。",
        seq: [
          { from: "STA", to: "AP", label: "Authentication（Algorithm = Open System）", note: "请求" },
          { from: "AP", to: "STA", label: "Authentication Response（Success）", note: "响应" },
        ],
        seqNote: "两步认证在关联之前；没有密钥、没有加密。",
      };
    }

    function associationStage() {
      return {
        short: "Association",
        kind: "关联",
        title: "Association：加入 BSS，协商能力",
        desc: "STA 发送 Association Request，AP 回 Association Response，分配 AID，并在 RSNE 中交换 AKM、成对/组加密套件、PMF 等安全能力。",
        points: [
          "Association 决定“你是不是这个 BSS 的成员”，并分配 AID。",
          "RSNE 携带安全能力：AKM（PSK/SAE/802.1X）、加密套件、PMF 能力等。",
          "关联成功 ≠ 拿到 IP；DHCP 等上层流程还在后面。",
        ],
        caution: "关联本身不安装 PTK/GTK；密钥握手通常在关联之后。",
        seq: [
          { from: "STA", to: "AP", label: "Association Request（含 RSNE 等）", note: "请求加入" },
          { from: "AP", to: "STA", label: "Association Response（AID / 状态）", note: "接受/拒绝" },
        ],
        seqNote: "关联是管理帧交换；此时还是没有受保护的数据密钥。",
      };
    }

    function saeStage() {
      return {
        short: "SAE",
        kind: "认证（关联前）",
        title: "SAE：关联前的对等认证",
        desc: "WPA3-Personal 用 SAE（Dragonfly，对等同时认证）在 Authentication 帧中交换 Commit/Confirm，通过临时 DH 与 KDF 得到新的 PMK。它在关联之前完成，不是 Open System，也不是关联后的 4-way。",
        points: [
          "SAE 属于 Authentication 帧阶段，位于 Association 之前。",
          "SAE 是 PAKE：双方证明知道口令，但不在线路上直接发送口令；可抵抗离线字典攻击。",
          "口令用于证明知识，不是用 PBKDF2 直接生成静态 PMK；SAE 的结果是新的 PMK，后续关联后才进入 4-way。",
        ],
        caution: "SAE 不是“4-way 的一种”；SAE 产生 PMK，4-way 仍会在关联后运行。",
        seq: [
          { from: "STA", to: "AP", label: "SAE Commit", note: "承诺" },
          { from: "AP", to: "STA", label: "SAE Commit", note: "承诺" },
          { from: "STA", to: "AP", label: "SAE Confirm", note: "确认" },
          { from: "AP", to: "STA", label: "SAE Confirm", note: "确认" },
        ],
        seqNote: "SAE 消息在 Authentication 帧内；完成后双方得到 PMK，但还没关联。",
      };
    }

    function eapStage() {
      return {
        short: "802.1X / EAP",
        kind: "身份认证",
        title: "802.1X / EAP：企业身份认证",
        desc: "Enterprise 模式在关联后运行 802.1X/EAP。AP 是 Authenticator，把 EAP 消息在 STA 与后端认证服务器（常见 RADIUS）之间转发；具体 EAP 方法可以是 EAP-TLS、PEAP 等，不限定一种。",
        points: [
          "EAPOL 是 STA ↔ AP 之间的承载；EAP 是端到端认证协议，AP 通常只转发。",
          "EAP 方法由部署选择；EAP-TLS、PEAP 等的细节不在 802.11 标准中规定。",
          "认证成功后从 MSK 派生 PMK，再进入 4-way handshake 确认/安装 PTK/GTK。",
        ],
        caution: "EAP 认证不是 4-way，也不等于关联；Enterprise 的先后是 关联 → EAP → 4-way。",
        seq: [
          { from: "STA", to: "AP", label: "EAPOL / EAP 认证消息", note: "多种 EAP 方法" },
          { from: "AP", to: "认证服务器", label: "RADIUS / 后端认证", note: "转发" },
          { from: "AP", to: "STA", label: "EAP-Success + 进入 4-way", note: "PMK 来自 MSK" },
        ],
        seqNote: "EAP 的具体消息数和内容取决于方法；本图只示承载关系与先后。",
      };
    }

    function fourwayStage(pmkSource, pmfNote) {
      return {
        short: "4-way",
        kind: "密钥握手",
        title: "4-way handshake：确认 PMK，得到 PTK / GTK",
        desc: `关联后运行 4-way handshake。PMK 来自${pmkSource}；AP 与 STA 交换 ANonce/SNonce，派生 PTK，并在 M3 交付 GTK。${pmfNote}`,
        points: [
          "M1：AP 发送 ANonce；M2：STA 发送 SNonce 与 MIC；M3：AP 发送 ANonce、MIC 与加密的 GTK；M4：STA 用 MIC 确认。",
          "PTK 包含 KCK（确认 MIC）、KEK（保护 Key Data）、TK（保护数据）。",
          "GTK 用于组播/广播；单播数据使用 PTK 中的 TK。",
          "完整消息字段与动画见下方 4-way player。",
        ],
        caution: "4-way 不是用户认证；它确认双方拥有 PMK 并安装密钥，发生在关联之后。",
        seq: [
          { from: "AP", to: "STA", label: "M1 · ANonce", note: "启动握手" },
          { from: "STA", to: "AP", label: "M2 · SNonce + MIC", note: "确认 PMK" },
          { from: "AP", to: "STA", label: "M3 · ANonce + MIC + GTK", note: "交付组密钥" },
          { from: "STA", to: "AP", label: "M4 · MIC", note: "确认完成" },
        ],
        seqNote: "这是逻辑顺序；EAPOL-Key 帧也要竞争空口，真实时隙见 01 空口实验。",
        fourway: true,
      };
    }

    function dataStage(label, cipher) {
      return {
        short: "数据保护",
        kind: "受保护数据",
        title: `受保护数据：${label} 的 ${cipher}`,
        desc: `密钥安装后，数据帧的帧体被 ${cipher} 保护：载荷变成密文，带 PN 与 MIC，Frame Control 的 Protected 位置 1。MAC 头的大部分字段仍然可见。`,
        points: [
          "单播：使用 PTK 中的 TK；组播/广播：使用 GTK。",
          "PN 用于重放保护；MIC 用于完整性；FCS 仍是 CRC 错误检测。",
          "接收端校验后还原 MSDU，再交给上层；AP 转发时重新决定下一跳的保护方式。",
        ],
        caution: `${cipher} 不是加密地址字段；不要把 Protected 位理解成“整帧都不可见”。`,
        seq: [
          { from: "STA", to: "AP", label: `Protected DATA（${cipher}）`, note: "密文 + PN + MIC" },
          { from: "AP", to: "STA", label: "ACK（SIFS 后）", note: "这一跳确认" },
        ],
        seqNote: "数据保护发生在 MAC 层的帧体上；具体的竞争与 ACK 时序仍由 EDCA/CSMA 决定。",
      };
    }

    const MODES = {
      wpa2p: {
        label: "WPA2-Personal",
        badge: "PSK · CCMP",
        note: "常见家庭/小型网络路径：Open System → 关联 → 4-way；PMK 常见由 PSK/passphrase 经 PBKDF2-HMAC-SHA1 与 SSID 导出（802.11-2020 Annex J 参考，非正文强制）。PMF 可选，数据常见 CCMP；WPA2 的旧 TKIP 已不推荐。",
        order: ["Open System", "Association", "4-way", "受保护数据"],
        orderNote: "认证 → 关联 → 密钥握手 → 数据；关联前没有 PTK。",
        stages: [
          openSystemStage(),
          associationStage(),
          fourwayStage(" WPA2-PSK 的 PMK（常见由 PSK/passphrase 经 PBKDF2-HMAC-SHA1 与 SSID 导出；Annex J 参考）", "PMF 可选；常见数据加密为 CCMP。"),
          dataStage("WPA2-Personal", "CCMP"),
        ],
      },
      wpa3p: {
        label: "WPA3-Personal",
        badge: "SAE · PMF",
        note: "SAE 是在关联前完成的 Authentication 帧流程；PMK 由 SAE 得到。关联后仍要 4-way；WPA3-Personal 要求协商 PMF（WPA3-only 为 Required，transition mode 为 Capable）。常见数据套件为 CCMP-128；Wi-Fi 7/EHT 的更强套件另见规范。",
        order: ["SAE", "Association", "4-way", "受保护数据"],
        orderNote: "SAE 在关联前；4-way 在关联后；PMF 保护管理帧，不等于数据加密。",
        stages: [
          saeStage(),
          associationStage(),
          fourwayStage(" SAE 对等认证得到的 PMK", "WPA3-Personal 要求协商 PMF（WPA3-only 为 Required；transition mode 为 Capable）。"),
          dataStage("WPA3-Personal", "CCMP"),
        ],
      },
      wpa2e: {
        label: "WPA2-Enterprise",
        badge: "802.1X / EAP · CCMP",
        note: "企业模式路径：Open System → 关联 → 802.1X/EAP → 4-way。EAP 方法（如 EAP-TLS/PEAP）由部署选择；AP 把 EAP 转发给认证服务器。",
        order: ["Open System", "Association", "802.1X/EAP", "4-way", "受保护数据"],
        orderNote: "EAP 在关联后、4-way 前；PMK 来自 EAP 产生的 MSK，而不是用户口令直接当密钥。",
        stages: [
          openSystemStage(),
          associationStage(),
          eapStage(),
          fourwayStage(" EAP 认证产生的 MSK 派生的 PMK", "PMF 可选；常见数据加密为 CCMP。"),
          dataStage("WPA2-Enterprise", "CCMP"),
        ],
      },
      wpa3e: {
        label: "WPA3-Enterprise",
        badge: "802.1X / EAP · PMF",
        note: "Enterprise 的 EAP 框架不变，但 WPA3-Enterprise 要求协商 PMF；另有可选的 192-bit 安全模式（GCMP-256 等更强套件）。普通 WPA3-Enterprise 不等于一定是 192-bit。",
        order: ["Open System", "Association", "802.1X/EAP", "4-way", "受保护数据"],
        orderNote: "EAP → 4-way 的顺序与 WPA2-Enterprise 相同；差别在安全套件、PMF 与认证要求。",
        stages: [
          openSystemStage(),
          associationStage(),
          eapStage(),
          fourwayStage(" EAP 认证产生的 MSK 派生的 PMK", "WPA3 要求 PMF；可选的 192-bit 安全模式使用更强套件。"),
          dataStage("WPA3-Enterprise", "CCMP / GCMP（192-bit 模式为 GCMP-256）"),
        ],
      },
    };

    const FRAME_STATES = {
      plain: {
        state: "Protected = 0",
        key: "无保护",
        fields: [
          { label: "802.11 MAC 头", sub: "地址 / 类型 / 序号", tone: "mac", grow: 1.25 },
          { label: "payload 明文", sub: "IP / TCP / HTTP", tone: "app", grow: 1.5 },
          { label: "FCS", sub: "CRC 错误检测", tone: "fcs", grow: 0.5 },
        ],
        note: "Protected=0：帧体没有 CCMP/GCMP 保护；任何能收到空口帧的人都能读到载荷。FCS 只用于检错。",
      },
      protected: {
        state: "Protected = 1",
        key: "TK（单播）/ GTK（组播）",
        fields: [
          { label: "802.11 MAC 头（可见）", sub: "部分字段作为 AAD", tone: "mac", grow: 1 },
          { label: "CCMP / GCMP 头 + PN", sub: "套件 / 重放计数", tone: "cipher", grow: 0.85 },
          { label: "密文 payload", sub: "TK / GTK 加密", tone: "cipher", grow: 1.5 },
          { label: "MIC", sub: "完整性校验", tone: "mic", grow: 0.55 },
          { label: "FCS", sub: "CRC，不保密", tone: "fcs", grow: 0.45 },
        ],
        note: "Protected=1：帧体被 CCMP/GCMP 保护；地址等 MAC 头字段仍可见并参与完整性校验。FCS 仍是 CRC，不提供保密。",
      },
    };

    // The 4-way timeline reuses the same virtual-time transport, frame timeline,
    // segment anatomy and stage inspector as the MU/BA labs. EAPOL-Key is a
    // normal unicast data frame at the MAC layer, so contention and SIFS→ACK
    // are shown as first-class intervals rather than hidden inside arrows.
    const SEC_DURATION = 10.8;
    const SEC_LANES = [
      { id: "AP", label: "AP / Authenticator", sub: "M1 · M3 · ACK2 / ACK4", color: "#5ce6d4" },
      { id: "STA", label: "STA / Supplicant", sub: "M2 · M4 · ACK1 / ACK3", color: "#bca1ff" },
    ];
    const SEC_FRAMES = [
      { id: "sec-m1", lane: "AP", start: 0.7, end: 1.5, label: "M1", sub: "AP → STA · ANonce", kind: "data", color: "#bca1ff" },
      { id: "sec-ack1", lane: "STA", start: 1.7, end: 2.0, label: "ACK", sub: "AP 收", kind: "ack" },
      { id: "sec-m2", lane: "STA", start: 2.8, end: 3.6, label: "M2", sub: "SNonce + MIC", kind: "data", color: "#bca1ff" },
      { id: "sec-ack2", lane: "AP", start: 3.8, end: 4.1, label: "ACK", sub: "STA 收", kind: "ack" },
      { id: "sec-m3", lane: "AP", start: 4.9, end: 5.7, label: "M3", sub: "MIC + GTK（KEK 加密）", kind: "data", color: "#bca1ff" },
      { id: "sec-ack3", lane: "STA", start: 5.9, end: 6.2, label: "ACK", sub: "AP 收", kind: "ack" },
      { id: "sec-m4", lane: "STA", start: 7.0, end: 7.8, label: "M4", sub: "MIC 确认", kind: "data", color: "#bca1ff" },
      { id: "sec-ack4", lane: "AP", start: 8.0, end: 8.3, label: "ACK", sub: "STA 收", kind: "ack" },
      { id: "sec-data", lane: "STA", start: 9.1, end: 9.9, label: "PROTECTED DATA", sub: "Protected=1 · TK", kind: "data" },
      { id: "sec-ack5", lane: "AP", start: 10.1, end: 10.4, label: "ACK", sub: "STA 收", kind: "ack" },
    ];
    const SEC_GAPS = [
      { start: 0, end: 0.4, kind: "idle", label: "准备 / 教学留白", short: "准备", desc: "4-way 尚未开始；双方已有 PMK，还没有新的空口帧。", real: "非空口事件" },
      { start: 0.4, end: 0.7, kind: "access", label: "AP 竞争（AIFS + BO）", short: "竞争", desc: "EAPOL-Key 也是普通数据帧；AP 需要先通过 EDCA 竞争。真实等待取决于 AIFS/CW 与信道，图中压缩。", real: "非固定竞争等待" },
      { start: 1.5, end: 1.7, kind: "sifs", label: "SIFS", short: "SIFS", desc: "M1 结束后，STA 在 SIFS 后回普通单播 ACK。", real: "5 GHz OFDM 参考 16 µs" },
      { start: 2.0, end: 2.5, kind: "process", label: "STA 处理：生成 SNonce / 派生 PTK", short: "处理", desc: "STA 收到 M1 后生成 SNonce，结合 PMK、ANonce、SNonce 与双方 MAC 派生 PTK；这是处理时间，不是固定空口间隔。", real: "非固定处理时间" },
      { start: 2.5, end: 2.8, kind: "access", label: "STA 竞争（AIFS + BO）", short: "竞争", desc: "M2 也要先竞争空口；具体 AIFS/CW 取决于 AC 与实现。", real: "非固定竞争等待" },
      { start: 3.6, end: 3.8, kind: "sifs", label: "SIFS", short: "SIFS", desc: "M2 结束后，AP 在 SIFS 后回 ACK。", real: "5 GHz OFDM 参考 16 µs" },
      { start: 4.1, end: 4.6, kind: "process", label: "AP 处理：验证 MIC / 派生 PTK", short: "处理", desc: "AP 验证 M2 的 MIC，确认 STA 拥有 PMK，并派生 PTK。", real: "非固定处理时间" },
      { start: 4.6, end: 4.9, kind: "access", label: "AP 竞争（AIFS + BO）", short: "竞争", desc: "M3 也需要竞争空口；真实等待取决于 AC 与信道。", real: "非固定竞争等待" },
      { start: 5.7, end: 5.9, kind: "sifs", label: "SIFS", short: "SIFS", desc: "M3 结束后，STA 在 SIFS 后回 ACK。", real: "5 GHz OFDM 参考 16 µs" },
      { start: 6.2, end: 6.7, kind: "process", label: "STA 处理：校验 MIC / 用 KEK 解出 GTK", short: "处理", desc: "STA 验证 M3 的 MIC，并用 KEK 解密 Key Data 得到 GTK；随后发 M4。", real: "非固定处理时间" },
      { start: 6.7, end: 7.0, kind: "access", label: "STA 竞争（AIFS + BO）", short: "竞争", desc: "M4 也要竞争；真实等待取决于 AC 与信道。", real: "非固定竞争等待" },
      { start: 7.8, end: 8.0, kind: "sifs", label: "SIFS", short: "SIFS", desc: "M4 结束后，AP 在 SIFS 后回 ACK。", real: "5 GHz OFDM 参考 16 µs" },
      { start: 8.3, end: 8.8, kind: "process", label: "AP 处理：验证 M4 / 启用密钥", short: "处理", desc: "AP 验证 M4 后完成 4-way；标准要求 PTK 先于 GTK 安装，RX/TX 启用的确切时点依实现。", real: "非固定处理时间" },
      { start: 8.8, end: 9.1, kind: "access", label: "STA 竞争（AIFS + BO）", short: "竞争", desc: "密钥启用后，STA 仍需竞争才能发送第一帧受保护 DATA。", real: "非固定竞争等待" },
      { start: 9.9, end: 10.1, kind: "sifs", label: "SIFS", short: "SIFS", desc: "受保护 DATA 结束后，AP 在 SIFS 后回 ACK。", real: "5 GHz OFDM 参考 16 µs" },
      { start: 10.4, end: 10.8, kind: "idle", label: "完成 / 教学留白", short: "完成", desc: "4-way 已完成；后续数据继续按安全规则保护，但每帧仍需竞争与 ACK。", real: "非空口事件" },
    ];
    const SEC_STEPS = [
      {
        at: 0,
        end: 0.4,
        title: "准备：PMK 已就绪",
        desc: "4-way 开始前，双方已有 PMK（来自 WPA2-PSK 映射、WPA3 SAE 或 Enterprise EAP）。PMK 不是数据加密密钥；接下来用它派生 PTK。",
        fields: [
          { label: "PMK", value: "已就绪（PSK / SAE / EAP）" },
          { label: "PTK", value: "未派生" },
          { label: "GTK", value: "未交付" },
          { label: "角色", value: "AP = Authenticator；STA = Supplicant" },
        ],
        source: "IEEE 802.11-2020 12.7.4；12.7.6",
      },
      {
        at: 0.4,
        end: 2.0,
        title: "M1 · AP 发送 ANonce",
        desc: "AP 通过 EDCA 竞争后发送 EAPOL-Key M1，STA 在 SIFS 后回 ACK。M1 携带 ANonce，无 MIC；STA 收到后生成 SNonce 并派生 PTK。",
        fields: [
          { label: "方向", value: "AP → STA" },
          { label: "关键字段", value: "ANonce；Key Data 可空或带 PMKID" },
          { label: "MIC", value: "无（M1 不计算 MIC）" },
          { label: "确认", value: "STA 在 SIFS 后回 ACK" },
          { label: "派生", value: "STA 生成 SNonce → PTK" },
        ],
        source: "IEEE 802.11-2020 12.7.4 / 12.7.6.2–.3",
      },
      {
        at: 2.0,
        end: 4.1,
        title: "M2 · STA 回 SNonce + MIC",
        desc: "STA 用 KCK 计算 MIC 并发送 M2，AP 在 SIFS 后回 ACK。AP 验证 MIC 并派生 PTK；此时双方可得到同一份 PTK（KCK / KEK / TK）。",
        fields: [
          { label: "方向", value: "STA → AP" },
          { label: "关键字段", value: "SNonce、MIC、RSNE / RSNXE" },
          { label: "PTK", value: "由 PMK、ANonce、SNonce 与双方 MAC 派生" },
          { label: "确认", value: "AP 在 SIFS 后回 ACK" },
        ],
        source: "IEEE 802.11-2020 12.7.4 / 12.7.6.3–.4",
      },
      {
        at: 4.1,
        end: 6.2,
        title: "M3 · AP 下发 GTK",
        desc: "AP 验证 M2 后发送 M3：ANonce、MIC、Key Info 中 Install=1、Encrypted Key Data=1，并把 GTK 放在用 KEK 加密的 Key Data 中；STA 回 ACK。",
        fields: [
          { label: "方向", value: "AP → STA" },
          { label: "关键字段", value: "ANonce、MIC、GTK（KEK 加密）" },
          { label: "Key Info", value: "Install=1；Encrypted Key Data=1" },
          { label: "确认", value: "STA 在 SIFS 后回 ACK" },
        ],
        source: "IEEE 802.11-2020 12.7.4 / 12.7.6.4–.5",
      },
      {
        at: 6.2,
        end: 8.3,
        title: "M4 · STA 确认 M3",
        desc: "STA 校验 MIC、用 KEK 解出 GTK 后发送 M4（MIC）；AP 在 SIFS 后回 ACK。M4 通常没有 Key Data；它确认 STA 已收到 M3。",
        fields: [
          { label: "方向", value: "STA → AP" },
          { label: "关键字段", value: "MIC；Key Data 通常为空" },
          { label: "状态", value: "STA 进入密钥启用流程" },
          { label: "确认", value: "AP 在 SIFS 后回 ACK" },
        ],
        source: "IEEE 802.11-2020 12.7.4 / 12.7.6.5–.6",
      },
      {
        at: 8.3,
        end: 10.4,
        title: "密钥启用 & 首帧受保护 DATA",
        desc: "AP 验证 M4 后完成 4-way 的启用流程。PTK 先于 GTK 安装；RX/TX 启用与 GTK 安装的执行时点依实现。随后 STA 再次竞争，发送第一帧受保护 DATA（Protected=1，TK 加密），AP 在 SIFS 后回 ACK。",
        fields: [
          { label: "数据保护", value: "Protected=1" },
          { label: "加密套件", value: "CCMP / GCMP（由协商决定）" },
          { label: "单播密钥", value: "TK（来自 PTK）" },
          { label: "确认", value: "普通单播 ACK（SIFS 后）" },
        ],
        source: "IEEE 802.11-2020 12.7.4 / 12.7.6 / 12.7.9",
      },
      {
        at: 10.4,
        end: 10.8,
        title: "完成：后续数据受保护",
        desc: "4-way 已完成。后续单播数据使用 TK，组播/广播使用 GTK；每帧仍需要空口竞争与 ACK。初始 GTK 已在 M3 下发，后续组密钥更新才走 Group Key Handshake（Group Message 1/2）。",
        fields: [
          { label: "4-way", value: "完成" },
          { label: "PTK", value: "已派生并进入启用流程" },
          { label: "GTK", value: "已在 M3 交付" },
          { label: "下一步", value: "受保护数据；组密钥更新（如需）" },
        ],
        source: "IEEE 802.11-2020 12.7.4 / 12.7.7",
      },
    ];
    const SEC_SCENARIO = {
      duration: SEC_DURATION,
      lanes: SEC_LANES,
      frames: SEC_FRAMES,
      gaps: SEC_GAPS,
    };

    let modeKey = "wpa2p";
    let stageIndex = 0;
    let protectState = "protected";
    let secPlayer = null;
    let secPhaseIndex = -1;

    function renderOrder(mode) {
      $("#securityOrder").innerHTML = mode.order
        .map((item, index) => `<span class="security-order-item"><i>${String(index + 1).padStart(2, "0")}</i>${esc(item)}</span>${index < mode.order.length - 1 ? '<span class="security-order-arrow" aria-hidden="true">→</span>' : ""}`)
        .join("");
      $("#securityOrderNote").textContent = mode.orderNote;
    }

    function renderStage() {
      const mode = MODES[modeKey];
      const stage = mode.stages[stageIndex];
      const rail = $("#securityStageRail");
      rail.innerHTML = mode.stages
        .map(
          (item, index) =>
            `<button class="security-stage-tab${index === stageIndex ? " is-active" : ""}${item.fourway ? " is-fourway" : ""}" type="button" role="tab" aria-selected="${index === stageIndex}" data-security-stage="${index}"><span>${String(index + 1).padStart(2, "0")}</span>${esc(item.short)}</button>`
        )
        .join("");
      $("#securityStageNo").textContent = String(stageIndex + 1).padStart(2, "0");
      $("#securityStageKind").textContent = stage.kind;
      $("#securityStageTitle").textContent = stage.title;
      $("#securityStageDesc").textContent = stage.desc;
      $("#securityStagePoints").innerHTML = stage.points.map((point) => `<li>${esc(point)}</li>`).join("");
      $("#securityStageCaution").textContent = stage.caution;
      $("#securitySeqCount").textContent = `${stage.seq.length} 条逻辑消息`;
      $("#securitySeqRows").innerHTML = stage.seq
        .map(
          (row, index) =>
            `<div class="security-seq-row" style="--seq-delay:${index * 90}ms"><span class="security-seq-node">${esc(row.from)}</span><span class="security-seq-label"><b>${esc(row.label)}</b><small>${esc(row.note)}</small></span><span class="security-seq-node">${esc(row.to)}</span></div>`
        )
        .join("");
      $("#securitySeqNote").textContent = stage.seqNote;
      $("#securityStageProgress").textContent = `${stageIndex + 1} / ${mode.stages.length}`;
      $("#securityStagePrev").disabled = stageIndex === 0;
      $("#securityStageNext").disabled = stageIndex === mode.stages.length - 1;
      lab.dataset.fourway = stage.fourway ? "true" : "false";
    }

    function setMode(key) {
      if (!MODES[key]) return;
      modeKey = key;
      stageIndex = 0;
      const mode = MODES[key];
      lab.dataset.securityMode = key;
      document.querySelectorAll("[data-security-mode]").forEach((button) => {
        const active = button.dataset.securityMode === key;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-selected", String(active));
      });
      $("#securityFlowMode").textContent = `${mode.label} 的完整路径`;
      $("#securityFlowBadge").textContent = mode.badge;
      $("#securityModeNote").textContent = mode.note;
      renderOrder(mode);
      renderStage();
    }

    function renderSecurityPhase(index) {
      const step = SEC_STEPS[index];
      if (!step) return;
      $("#secPhasePill").textContent = `阶段 ${index + 1} / ${SEC_STEPS.length}`;
      $("#secPhaseTime").textContent = `${formatSeconds(step.at)}–${formatSeconds(step.end)}`;
      $("#secPhaseTitle").textContent = step.title;
      $("#secPhaseDesc").textContent = step.desc;
      $("#secPhaseFields").innerHTML = step.fields.map((field) => `<div class="stage-field"><b>${esc(field.label)}</b><span>${esc(field.value)}</span></div>`).join("");
      $("#secPhaseSource").textContent = step.source;
      const keys = [
        { label: "PMK", sub: "PSK / SAE / EAP", ready: true, current: index === 0 },
        { label: "PTK", sub: "M2 后派生", ready: index >= 2, current: index === 2 },
        { label: "GTK", sub: "M3 Key Data", ready: index >= 4, current: index === 4 },
        { label: "数据保护", sub: "M4 后启用", ready: index >= 5, current: index === 5 },
      ];
      $("#securityKeyState").innerHTML = keys
        .map(
          (key) =>
            `<div class="security-key-chip${key.ready ? " is-ready" : ""}${key.current ? " is-current" : ""}"><i></i><b>${key.label}</b><small>${esc(key.sub)}</small></div>`
        )
        .join("");
    }

    function initSecurityTimeline() {
      const timeline = $("#secFrameTimeline");
      const segments = $("#secSegments");
      if (!timeline || !segments) return;
      renderFrameTimeline(timeline, SEC_SCENARIO, (frame) => {
        if (!secPlayer) return;
        secPlayer.pause();
        secPlayer.seek(frame.start + 0.03);
      });
      renderTimelineSegments(segments, SEC_SCENARIO, (entry) => {
        if (!secPlayer) return;
        secPlayer.pause();
        secPlayer.seek(entry.start + 0.01);
      });
      secPlayer = createTimelinePlayer({
        duration: SEC_DURATION,
        steps: SEC_STEPS,
        speed: Number($("#secSpeedRange")?.value) || 0.75,
        controls: {
          play: $("#secPlayBtn"),
          prev: $("#secPrevBtn"),
          next: $("#secNextBtn"),
          replay: $("#secReplayBtn"),
          speedRange: $("#secSpeedRange"),
          speedLabel: $("#secSpeedLabel"),
          scrub: $("#secScrub"),
          time: $("#secTimeReadout"),
        },
        onChange: (time, meta) => {
          updateFrameTimeline(timeline, time);
          updateTimelineSegments(segments, time);
          if (meta.phaseIndex !== secPhaseIndex) {
            secPhaseIndex = meta.phaseIndex;
            renderSecurityPhase(secPhaseIndex);
          }
        },
      });
    }

    function renderProtection(stateKey) {


      protectState = stateKey;
      const frame = FRAME_STATES[stateKey];
      document.querySelectorAll("[data-protect]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.protect === stateKey);
      });
      $("#securityFrameState").textContent = frame.state;
      $("#securityFrameKey").textContent = frame.key;
      $("#securityFrameFields").innerHTML = frame.fields.map((field) => `<div class="security-frame-field tone-${field.tone}" style="flex-grow:${field.grow || 1}"><b>${esc(field.label)}</b><small>${esc(field.sub)}</small></div>`).join("");
      $("#securityFrameNote").textContent = frame.note;
    }

    // Mode tabs.
    document.querySelectorAll("[data-security-mode]").forEach((button) => {
      button.addEventListener("click", () => setMode(button.dataset.securityMode));
    });

    // Stage tabs and step navigation.
    $("#securityStageRail").addEventListener("click", (event) => {
      const button = event.target.closest("[data-security-stage]");
      if (!button) return;
      stageIndex = Number(button.dataset.securityStage);
      renderStage();
    });
    $("#securityStagePrev").addEventListener("click", () => {
      if (stageIndex > 0) {
        stageIndex -= 1;
        renderStage();
      }
    });
    $("#securityStageNext").addEventListener("click", () => {
      if (stageIndex < MODES[modeKey].stages.length - 1) {
        stageIndex += 1;
        renderStage();
      }
    });

    // Data-frame toggle.
    document.querySelectorAll("[data-protect]").forEach((button) => {
      button.addEventListener("click", () => renderProtection(button.dataset.protect));
    });

    setMode("wpa2p");
    renderProtection("protected");
    initSecurityTimeline();
  }

  // Expose only the small integration hook used by the air timeline.
  window.AIRLAB = { openFrame: (frameId, fieldId) => inspectorOpenFrame?.(frameId, fieldId, true) };
})();

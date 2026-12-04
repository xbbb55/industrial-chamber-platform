<template>
  <div
    v-if="enabled"
    class="desktop-resize-frame"
    :class="{ 'is-hidden': isFullscreen }"
    aria-hidden="true"
  >
    <span
      v-for="direction in directions"
      :key="direction"
      :class="['desktop-resize-handle', 'handle-' + direction]"
      @pointerdown="handlePointerDown($event, direction)"
      @pointermove="handlePointerMove"
      @pointerup="handlePointerEnd"
      @pointercancel="handlePointerEnd"
    />
  </div>
</template>

<script setup>
// Frameless transparent Electron windows lose the native Windows resize border,
// so the desktop shell resizes itself from an overlay of eight invisible grips.
// The overlay only exists in the Electron build; the browser build never sees it.
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const desktopWindow = window.desktopWindow;
const directions = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
const enabled = computed(() => Boolean(desktopWindow?.getBounds && desktopWindow?.setBounds));
const isFullscreen = ref(false);

let session = null;
let lastSentAt = 0;
let removeFullscreenListener;

// Resizing must not depend on animation frames: a background or occluded window
// throttles requestAnimationFrame and the drag would stall after the first step.
function flush() {
  if (!session?.pending) return;
  const next = session.pending;
  session.pending = null;
  lastSentAt = performance.now();
  desktopWindow.setBounds(next).catch(() => {});
}

function schedule() {
  if (performance.now() - lastSentAt >= 8) flush();
}

function nextBounds(event) {
  const { bounds, direction, originX, originY } = session;
  const dx = Math.round(event.screenX - originX);
  const dy = Math.round(event.screenY - originY);
  let { x, y, width, height } = bounds;
  if (direction.includes("e")) width += dx;
  if (direction.includes("s")) height += dy;
  if (direction.includes("w")) {
    width -= dx;
    x += dx;
  }
  if (direction.includes("n")) {
    height -= dy;
    y += dy;
  }
  return { x, y, width, height };
}

async function handlePointerDown(event, direction) {
  if (!enabled.value || isFullscreen.value || event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const element = event.currentTarget;
  const pointerId = event.pointerId;
  session = {
    direction,
    pointerId,
    element,
    originX: event.screenX,
    originY: event.screenY,
    bounds: null,
    pending: null,
  };
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Pointer capture is best effort; movement still works while the button is held.
  }
  const bounds = await desktopWindow.getBounds();
  if (!session || session.pointerId !== pointerId) return;
  session.bounds = bounds;
}

function handlePointerMove(event) {
  if (!session || !session.bounds || event.pointerId !== session.pointerId) return;
  session.pending = nextBounds(event);
  schedule();
}

function handlePointerEnd(event) {
  if (!session || event.pointerId !== session.pointerId) return;
  const { element, pointerId, pending } = session;
  session = null;
  try {
    element.releasePointerCapture(pointerId);
  } catch {
    // The pointer may already be released when the window loses focus.
  }
  if (pending) desktopWindow.setBounds(pending).catch(() => {});
}

onMounted(() => {
  if (!enabled.value) return;
  removeFullscreenListener = desktopWindow.onFullscreenChange?.(value => {
    isFullscreen.value = value;
  });
  desktopWindow.isFullscreen?.().then(value => {
    isFullscreen.value = value;
  }).catch(() => {});
});

onBeforeUnmount(() => {
  removeFullscreenListener?.();
  session = null;
});
</script>

<style scoped>
.desktop-resize-frame {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  pointer-events: none;
  /* No app-region here: a full-window no-drag layer would cancel the shell's
     drag regions (top bar, sidebar brand, login aside). */
}

.desktop-resize-frame.is-hidden {
  display: none;
}

.desktop-resize-handle {
  position: absolute;
  display: block;
  pointer-events: auto;
  touch-action: none;
  -webkit-app-region: no-drag;
}

.handle-n,
.handle-s {
  right: 12px;
  left: 12px;
  height: 6px;
  cursor: ns-resize;
}

.handle-n {
  top: 0;
}

.handle-s {
  bottom: 0;
}

.handle-e,
.handle-w {
  top: 12px;
  bottom: 12px;
  width: 6px;
  cursor: ew-resize;
}

.handle-w {
  left: 0;
}

.handle-e {
  right: 0;
}

.handle-nw,
.handle-ne,
.handle-sw,
.handle-se {
  width: 12px;
  height: 12px;
}

.handle-nw {
  top: 0;
  left: 0;
  cursor: nwse-resize;
}

.handle-se {
  right: 0;
  bottom: 0;
  cursor: nwse-resize;
}

.handle-ne {
  top: 0;
  right: 0;
  cursor: nesw-resize;
}

.handle-sw {
  bottom: 0;
  left: 0;
  cursor: nesw-resize;
}
</style>

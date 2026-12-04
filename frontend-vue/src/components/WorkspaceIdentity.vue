<template>
  <dl class="identity-status" aria-label="设备运行概况">
    <div>
      <dt>接入设备</dt>
      <dd>{{ total }}</dd>
    </div>
    <div>
      <dt>在线设备</dt>
      <dd class="online">{{ online }}</dd>
    </div>
    <div>
      <dt>运行中</dt>
      <dd>{{ running }}</dd>
    </div>
    <div>
      <dt>报警设备</dt>
      <dd :class="{ alarm: alarms > 0 }">{{ alarms }}</dd>
    </div>
  </dl>
</template>

<script setup>
defineProps({
  total: { type: Number, required: true },
  online: { type: Number, required: true },
  running: { type: Number, required: true },
  alarms: { type: Number, required: true }
});
</script>

<style scoped>
.identity-status {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 2px 4px 4px;
}
.identity-status div { display: grid; gap: 3px; min-width: 0; }
.identity-status dt { color: var(--system-ink-muted, #727c83); font-size: 11px; }
.identity-status dd { margin: 0; color: var(--system-ink, #202326); font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; }
.identity-status dd.online { color: #36866c; }
.identity-status dd.alarm { color: #b34949; }

</style>

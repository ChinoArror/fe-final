<script setup lang="ts">
import { Check, Minus } from '@lucide/vue'
</script>

<template>
  <span class="tick-box">
    <slot />
    <Check :size="16" :stroke-width="3.3" />
    <Minus :size="16" :stroke-width="3.3" />
  </span>
</template>

<style>
.tick-box {
  position: relative;
  display: inline-grid;
  flex: none;
  place-items: center;
  color: white;
}
.tick-box input[type=checkbox] {
  appearance: none;
  width: 19px;
  height: 19px;
  margin: 0;
  padding: 0;
  cursor: pointer;
  background: white;
  border-radius: 5px;
  border: 1.5px solid var(--control);
}
.tick-box input:is(:checked, :indeterminate) { background: var(--accent); border-color: var(--accent); }
.tick-box input:disabled { cursor: not-allowed; opacity: .6; }
.tick-box svg { position: absolute; pointer-events: none; opacity: 0; color: white; }
.tick-box input:checked:not(:indeterminate) + svg,
.tick-box input:indeterminate ~ .lucide-minus { opacity: 1; }
@media (prefers-reduced-motion: no-preference) {
  .tick-box input { transition: background-color 120ms, border-color 120ms; }
  .tick-box input:checked:not(:indeterminate) + svg path {
    stroke-dasharray: 24;
    animation: draw-check 210ms ease-out;
  }
  /* Lucide's Check path starts at the upper right. Draw from its other end. */
  @keyframes draw-check { from { stroke-dashoffset: -24; } to { stroke-dashoffset: 0; } }
}
@media (forced-colors: active) {
  .tick-box input[type=checkbox] { appearance: auto; }
  .tick-box svg { display: none; }
}
</style>

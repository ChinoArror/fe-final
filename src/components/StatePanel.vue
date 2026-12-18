<script setup lang="ts">
import { CircleAlert, LoaderCircle, MessagesSquare } from '@lucide/vue'

defineProps<{ title: string; detail?: string; kind?: 'loading' | 'error' | 'empty' }>()
</script>

<template>
  <div class="state" :role="kind === 'error' ? 'alert' : 'status'">
    <LoaderCircle v-if="kind === 'loading'" class="spinner" />
    <CircleAlert v-else-if="kind === 'error'" />
    <MessagesSquare v-else />
    <strong>{{ title }}</strong>
    <p v-if="detail">{{ detail }}</p>
    <slot />
  </div>
</template>

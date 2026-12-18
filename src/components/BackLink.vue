<script setup lang="ts">
import { useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'

const router = useRouter()
function back() {
  if (window.history.state?.back) router.back()
  else void router.replace('/')
}
</script>

<template>
  <button class="back" @click="back"><ArrowLeft :size="20" />返回</button>
</template>

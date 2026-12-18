<script setup lang="ts">
import { ref } from 'vue'
import { ImageOff } from '@lucide/vue'
import type { Picture } from '../api/forum'

defineProps<{ images: Picture[]; total?: number; postId: number }>()
const failed = ref(new Set<string>())
</script>

<template>
  <div v-if="images.length" class="media" :class="'media-' + Math.min(images.length, 3)">
    <div v-for="(image, index) in images.slice(0, 3)" :key="index">
      <RouterLink :to="{ name: 'post', params: { id: postId }, query: { image: index + 1 } }"
        :aria-label="'查看图片 ' + (index + 1) + '，共 ' + (total ?? images.length) + ' 张'">
        <img v-if="!failed.has(image.url)" :src="image.url" alt="" loading="lazy" @error="failed.add(image.url)" />
        <span v-else class="image-fallback"><ImageOff />图片暂不可用</span>
        <span v-if="index === 2 && (total ?? images.length) > 3" class="extra">+{{ (total ?? images.length) - 3 }}</span>
      </RouterLink>
    </div>
  </div>
</template>

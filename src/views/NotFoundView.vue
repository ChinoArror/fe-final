<script setup lang="ts">
import { Send, ArrowLeft } from '@lucide/vue'
const missingPost = history.state?.missingPost === true
</script>

<template>
  <main class="lost">
    <div class="airplane" aria-hidden="true">
      <i></i><i></i><i></i>
      <Send :stroke-width="1.5" />
    </div>
    <div>
      <h1>404 <span lang="en">Not Found!</span></h1>
      <p v-if="missingPost">帖子已删除或不存在</p>
      <RouterLink to="/"><ArrowLeft :size="18" />点击返回首页</RouterLink>
    </div>
  </main>
</template>

<style scoped>
.lost {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3vw;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 2rem;
  color: #17191c;
  background: var(--surface);
}
.airplane { position: relative; width: clamp(9rem, 32vw, 26rem); color: #050505; }
.airplane svg { width: 100%; height: auto; transform: rotate(17deg); }
.airplane i {
  position: absolute;
  width: 20%;
  height: 11%;
  border-radius: 100% 0 100% 100%;
  background: #59adec;
  transform: rotate(72deg);
  top: -2%;
  left: 16%;
}
.airplane i:nth-child(2) { top: -17%; left: 22%; transform: rotate(92deg) scale(.68); }
.airplane i:nth-child(3) { top: -19%; left: 40%; transform: rotate(126deg) scale(1.12); }
h1 {
  font: 800 clamp(5rem, 16vw, 15rem)/.95 'Post No Bills', sans-serif;
  text-align: center;
  text-shadow: .032em .028em #91969f;
}
h1 span { display: block; font-size: .42em; }
a { display: flex; align-items: center; justify-content: end; gap: .5rem; color: var(--accent-text);
  margin-top: 1.5rem; min-height: 44px; }
@media (max-width: 699px) {
  .lost { flex-direction: column; gap: 2rem; }
  a { justify-content: center; }
}
</style>

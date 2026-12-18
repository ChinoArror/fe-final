<script setup lang="ts">
import { useRoute } from 'vue-router'
import { catalog, preview } from '../app/catalog'
import { useSession } from '../stores/session'
import StatePanel from '../components/StatePanel.vue'

const route = useRoute()
const session = useSession()
const status = { normal: '正常', locked: '已锁定', deleted: '已删除' }
</script>

<template>
  <section v-if="session.identity === 'admin'" class="workspace surface">
    <h1>管理中心</h1>
    <nav class="tabs" aria-label="管理功能">
      <RouterLink to="/admin/users">用户管理</RouterLink>
      <RouterLink to="/admin/posts">帖子审查</RouterLink>
    </nav>
    <StatePanel v-if="!preview" title="管理服务尚未接入" />
    <StatePanel v-else-if="route.name === 'users'" title="暂无用户记录" detail="本地预览不显示真实账号信息。" />
    <template v-else>
      <div v-for="post in catalog.posts" :key="post.id" class="row">
        <RouterLink v-if="post.status !== 'deleted'" :to="'/posts/' + post.id">{{ post.title }}</RouterLink>
        <span v-else>帖子已删除</span>
        <small>{{ status[post.status] }}</small>
      </div>
    </template>
  </section>
</template>

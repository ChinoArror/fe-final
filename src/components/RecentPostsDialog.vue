<script setup lang="ts">
import { ref } from 'vue'
import { dateLabel, personalPosts } from '../api/forum'
import { useSession } from '../stores/session'
import { useLatestRequest } from '../composables/useLatestRequest'
import BaseDialog from './BaseDialog.vue'
import Pager from './Pager.vue'
import StatePanel from './StatePanel.vue'

defineEmits<{ close: [] }>()
const page = ref(1)
const session = useSession()
const { result, run } = useLatestRequest(signal => session.call(auth =>
  personalPosts('posts', page.value, auth), signal), () => session.version)
void run()
</script>

<template>
  <BaseDialog title="核对我的帖子" @close="$emit('close')">
    <p class="hint">按发布时间倒序展示。关闭后可继续编辑，若已提交成功，请勿重复发布。</p>
    <StatePanel v-if="result.status === 'error'" kind="error" :title="result.error.message">
      <button class="primary" @click="run()">重试</button>
    </StatePanel>
    <template v-else-if="result.status === 'success'">
      <div v-for="post in result.data.list" :key="post.id" class="row">
        <strong>{{ post.title }}</strong><small>{{ dateLabel(post.created_at) }}</small>
        <small>{{ post.status === 'deleted' ? '已删除' : post.summary }}</small>
      </div>
      <p v-if="!result.data.list.length">本页暂无帖子。</p>
      <Pager :page="page" :more="result.data.has_more" @change="page = $event; run()" />
      <button class="text-link" @click="run()">刷新记录</button>
    </template>
    <StatePanel v-else kind="loading" title="正在读取帖子…" />
  </BaseDialog>
</template>

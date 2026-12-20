<script setup lang="ts">
import { computed, ref } from 'vue'
import { UserRound } from '@lucide/vue'
import type { Notice } from '../api/community'
import { dateLabel } from '../api/forum'

const props = defineProps<{ row: Notice; busy: boolean; linked: boolean }>()
defineEmits<{ read: [] }>()
const broken = ref(new Set<string>())
const system = computed(() => props.row.type === 'system')
const heading = computed(() => {
  const { title, actors, actor_count, action } = props.row
  const names = system.value ? '管理员' : actors.map(a => a.nickname).join('、')
  const total = actor_count && actor_count > actors.length ? (names ? '等' : '') + '共 ' + actor_count + ' 人' : ''
  // A29 may return a complete sentence, while local events can contain just the action.
  if (!system.value) {
    if (names && title.startsWith(names)) return { name: names, text: title.slice(names.length) }
    if (/^(赞|点赞|收藏|回复|评论)/.test(title)) return { name: names, text: total + title }
    return { name: '', text: title }
  }
  const text = title.replace(/^管理员\s*/, '')
    .replace(/^你的(帖子|评论)已(删除|置顶|锁定)$/, '$2了你的$1')
    .replace(/^账号已封禁$/, '封禁了你的账号')
    .replace(/^账号已解除封禁$/, '已解除封禁，你的账号可正常使用')
  const verb = ({ delete_post: '删除', delete_comment: '删除', lock_post: '锁定', pin_post: '置顶',
    ban_user: '封禁', unban_user: '解除封禁' } as Record<string, string>)[action]
  if (!verb || typeof verb !== 'string') return { name: '', text: title }
  const at = text.indexOf(verb)
  return at < 0 ? { name: names, text } : {
    name: names, text: text.slice(0, at), verb, tail: text.slice(at + verb.length),
    danger: action === 'ban_user' || action.startsWith('delete_'),
  }
})
</script>

<template>
  <article class="message-row">
    <button type="button" :class="{ unread: !row.is_read }" :aria-disabled="busy || (row.is_read && !linked)"
      :disabled="row.is_read && !linked" @click="$emit('read')">
      <span class="notice-avatars" aria-hidden="true">
        <span v-for="(actor, i) in row.actors.length ? row.actors : [null]" :key="i">
          <img v-if="actor?.avatar_url && !broken.has(actor.avatar_url)" :src="actor.avatar_url" alt=""
            referrerpolicy="no-referrer" @error="broken.add(actor.avatar_url)" />
          <UserRound v-else :stroke-width="1.5" />
        </span>
      </span>
      <span class="notice-copy">
        <span v-if="!row.is_read" class="sr-only">未读</span>
        <strong v-if="heading.name" :class="{ moderator: system }">{{ heading.name }}</strong>{{ heading.text }}<span
          v-if="heading.verb" :class="heading.danger ? 'error' : 'moderator'">{{ heading.verb }}</span>{{ heading.tail }}
        <span v-if="row.type === 'reply' && row.excerpt" class="excerpt answer">{{ row.excerpt }}</span>
        <small>{{ dateLabel(row.created_at) }}{{ row.target?.is_deleted ? ' · 内容已删除' : '' }}</small>
      </span>
      <span v-if="row.type !== 'reply' && row.excerpt" class="excerpt original">
        {{ row.target?.type === 'post' ? '原帖：' : '' }}{{ row.excerpt }}
      </span>
    </button>
    <details v-if="row.reason">
      <summary>查看{{ row.action.startsWith('delete_') ? '删除' : row.action === 'ban_user' ? '封禁' : '' }}原因</summary>
      <p>{{ row.reason }}</p>
    </details>
  </article>
</template>

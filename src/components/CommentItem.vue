<script setup lang="ts">
import { ref } from 'vue'
import { Flag, Reply, ThumbsUp, Trash2, UserRound } from '@lucide/vue'
import ReportDialog from './ReportDialog.vue'
import RevealButton from './RevealButton.vue'
import visitor from '../assets/tenzor.png'
import { dateLabel, type CommentRow } from '../api/forum'
import { useSession } from '../stores/session'

defineProps<{ row: CommentRow; restricted: boolean; pending: boolean; writing: boolean; fresh: boolean }>()
defineEmits<{ reply: []; like: []; remove: [] }>()
const session = useSession()
const failed = ref(false)
const reporting = ref(false)
const bounce = ref(false)
function animateLike() {
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) bounce.value = true
}
</script>

<template>
  <article :id="'comment-' + row.id" class="comment" :class="{ fresh }" tabindex="-1">
    <span class="avatar" :class="{ anonymous: row.is_anonymous }">
      <UserRound v-if="row.is_anonymous" :size="18" />
      <img v-else :src="!failed && row.author.avatar_url || visitor" alt="" @error="failed = true" />
    </span>
    <div>
      <header>
        <strong>{{ row.author.nickname }}</strong>
        <small v-if="row.is_author" class="mine">我</small>
        <time :datetime="row.created_at">{{ dateLabel(row.created_at) }}</time>
      </header>
      <p><span v-if="row.reply_to" class="address">回复 @{{ row.reply_to.nickname }}　</span>{{ row.content }}</p>
      <footer>
        <button :disabled="restricted || writing" @click="$emit('reply')"><Reply />回复</button>
        <button :aria-pressed="row.is_liked" :disabled="restricted || pending || writing"
          @click="!row.is_liked && !session.guest && animateLike(); $emit('like')">
          <ThumbsUp :class="{ bounce: bounce && row.is_liked }" @animationend="bounce = false" />
          <span class="sr-only">{{ row.is_liked ? '取消点赞' : '点赞' }}</span>{{ row.like_count }}
        </button>
        <button v-if="!session.guest && !row.is_author && row.permissions?.can_report" class="report-comment"
          @click="reporting = true"><Flag />举报</button>
        <button v-if="!session.guest && session.identity !== 'banned' && row.permissions?.can_delete
          && (row.is_author || session.identity === 'admin')" class="delete-comment"
          :disabled="writing || pending" @click="$emit('remove')"><Trash2 />删除</button>
        <RevealButton v-if="session.identity === 'admin' && row.is_anonymous"
          :target="{ target_type: 'comment', target_id: row.id }" :excerpt="row.content" />
      </footer>
      <ReportDialog v-if="reporting" type="comment" :id="row.id" :excerpt="row.content" @close="reporting = false" />
    </div>
  </article>
</template>

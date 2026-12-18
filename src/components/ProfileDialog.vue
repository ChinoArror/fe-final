<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref } from 'vue'
import { Camera } from '@lucide/vue'
import { lengthOf, updateProfile, type ProfileChange } from '../api/forum'
import { asFailure } from '../api/client'
import { useUploadQueue } from '../composables/useUploadQueue'
import { useForum } from '../stores/forum'
import { useSession } from '../stores/session'
import visitor from '../assets/tenzor.png'
import BaseDialog from './BaseDialog.vue'

const emit = defineEmits<{ close: []; saved: [] }>()
const session = useSession()
const forum = useForum()
const original = session.user!
const dialog = ref<InstanceType<typeof BaseDialog>>()
const picker = ref<HTMLInputElement>()
const nameField = ref<HTMLInputElement>()
const bioField = ref<HTMLTextAreaElement>()
const nickname = ref(original.nickname)
const bio = ref(original.bio ?? '')
const reset = ref(false)
const failed = ref(false)
const nameError = ref('')
const bioError = ref('')
const error = ref('')
const busy = ref(false)
const controller = new AbortController()
onScopeDispose(() => controller.abort())
const { items, warning, add, remove, retry, blocked } = useUploadQueue('avatar')
const image = computed(() => items[0])
const changes = computed(() => {
  const data: ProfileChange = {}
  if (nickname.value.trim() !== original.nickname) data.nickname = nickname.value.trim()
  if (bio.value !== (original.bio ?? '')) data.bio = bio.value
  const avatar = reset.value ? '' : image.value?.picture?.url
  if (avatar !== undefined && avatar !== (original.avatar_url ?? '')) data.avatar_url = avatar
  return data
})
const changed = computed(() => Object.keys(changes.value).length > 0)
function canClose() {
  return (!changed.value && !image.value) || window.confirm('放弃未保存的资料修改？')
}
function clearImage(useDefault: boolean) {
  if (image.value) remove(0)
  reset.value = useDefault
  warning.value = error.value = ''
}
function select() {
  const file = picker.value?.files?.[0]
  if (!file || busy.value) return
  picker.value!.value = ''
  clearImage(false)
  add([file])
}
function validateName() {
  const n = lengthOf(nickname.value.trim())
  nameError.value = n < 2 || n > 20 ? '昵称需要 2–20 个字。' : ''
}
function validateBio() {
  bioError.value = lengthOf(bio.value) > 50 ? '签名最多 50 字。' : ''
}
async function save() {
  if (busy.value || blocked.value || !changed.value) return
  validateName()
  validateBio()
  error.value = ''
  if (!nameError.value && !bioError.value) {
    busy.value = true
    try {
      const user = await session.call(auth => updateProfile(changes.value, auth), controller.signal)
      if (controller.signal.aborted || user.id !== session.user?.id) return
      session.user = user
      forum.invalidate()
      forum.editing = undefined
      session.message = '资料已保存。'
      emit('saved')
      return
    } catch (err) {
      const f = asFailure(err)
      nameError.value = f.code === 40904 ? '这个昵称已被使用，请换一个。' : f.fields.get('nickname') ?? ''
      bioError.value = f.fields.get('bio') ?? ''
      if (!nameError.value && !bioError.value) error.value = f.fields.get('avatar_url') ?? f.message
    } finally { busy.value = false }
  }
  await nextTick()
  if (nameError.value) nameField.value?.focus()
  else if (bioError.value) bioField.value?.focus()
}
</script>

<template>
  <BaseDialog ref="dialog" title="编辑资料" :busy="busy" :can-close="canClose" @close="emit('close')">
    <form class="stack" @submit.prevent="save">
      <div class="avatar-controls">
        <input ref="picker" hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" @change="select" />
        <button type="button" class="avatar portrait" aria-label="上传新头像" :disabled="busy" @click="picker?.click()">
          <img v-if="image" :key="image.key + '-' + image.attempt" :src="image.src" alt=""
            @load="image.broken = false" @error="image.broken = true" />
          <img v-else :src="!reset && !failed && original.avatar_url || visitor" alt="" @error="failed = true" />
          <Camera :size="22" />
        </button>
        <button type="button" class="text-link" :disabled="busy" @click="picker?.click()">更换头像</button>
        <button v-if="original.avatar_url && !reset" type="button" class="text-link" :disabled="busy" @click="clearImage(true)">恢复默认</button>
        <button v-if="image || reset" type="button" class="text-link" :disabled="busy" @click="clearImage(false)">撤销更换</button>
      </div>
      <small aria-live="polite">
        <span v-if="warning" class="error">{{ warning }}</span>
        <template v-else-if="image?.error || image?.broken">
          <span class="error">{{ image.error || '头像无法显示。' }} 可撤销更换后单独保存文字。</span>
          <button type="button" class="text-link" @click="retry(0)">重试</button>
        </template>
        <template v-else-if="image && !image.picture">上传中 {{ image.progress }}%</template>
        <template v-else>支持 JPG、PNG、GIF、WebP，最多 5 MB。</template>
      </small>
      <label>昵称
        <input ref="nameField" v-model="nickname" autocomplete="nickname" :readonly="busy"
          aria-describedby="nickname-note" :aria-invalid="!!nameError" @blur="validateName" @input="nameError = error = ''" />
        <small id="nickname-note" :class="{ error: nameError }">{{ nameError || '2–20 个字' }}</small>
      </label>
      <label>个性签名
        <textarea ref="bioField" v-model="bio" rows="2" :readonly="busy" aria-describedby="bio-note"
          :aria-invalid="!!bioError" @blur="validateBio" @input="bioError = error = ''" />
        <small id="bio-note" :class="{ error: bioError }">{{ bioError || lengthOf(bio) + '/50' }}</small>
      </label>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">取消</button>
        <button class="primary" :disabled="busy || blocked || !changed">{{ busy ? '保存中…' : '保存' }}</button>
      </div>
    </form>
  </BaseDialog>
</template>

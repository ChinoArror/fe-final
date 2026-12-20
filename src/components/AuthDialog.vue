<script setup lang="ts">
import { nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Eye, EyeOff, Send } from '@lucide/vue'
import { preview } from '../app/catalog'
import { asFailure } from '../api/client'
import { lengthOf } from '../api/forum'
import { useSession } from '../stores/session'
import BaseDialog from './BaseDialog.vue'

const session = useSession()
const router = useRouter()
const register = ref(false)
const show = ref(false)
const busy = ref(false)
const host = location.host
const fields = reactive({ student_no: '', password: '', confirm: '' })
type Field = keyof typeof fields
const errors = reactive({ student_no: '', password: '', confirm: '', form: '' })
const form = ref<HTMLFormElement>()
const controller = new AbortController()
onBeforeUnmount(() => controller.abort())

function validate(key: Field) {
  if (key === 'student_no') errors.student_no = /^[0-9]{11}$/.test(fields.student_no) ? '' : '学号应为 11 位数字。'
  if (key === 'password') errors.password = lengthOf(fields.password) < 6 || lengthOf(fields.password) > 64
    ? '请使用 6 至 64 个字符的密码。' : ''
  if (key === 'confirm') errors.confirm = !register.value || fields.confirm === fields.password ? '' : '两次密码不一致。'
  return !errors[key]
}
function changeMode() {
  register.value = !register.value
  fields.password = fields.confirm = ''
  errors.student_no = errors.password = errors.confirm = errors.form = ''
  show.value = false
  void nextTick(() => form.value?.querySelector<HTMLInputElement>('[name=student_no]')?.focus())
}
async function submit() {
  if (busy.value) return
  const first = (['student_no', 'password', 'confirm'] as Field[]).filter(key => !validate(key))[0]
  if (first) {
    await nextTick()
    form.value?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
    return
  }
  const next = session.destination
  busy.value = true
  errors.form = ''
  try {
    await session.login(register.value ? 'register' : 'login',
      { student_no: fields.student_no, password: fields.password }, controller.signal)
    session.destination = ''
    if (next) {
      const target = router.resolve(next)
      const from = router.currentRoute.value.fullPath
      const source = router.resolve({ path: target.path, query: { ...target.query, inbox: undefined }, hash: target.hash })
      if (target.query.inbox && source.fullPath === from) {
        await router.push({ path: target.path, query: target.query, hash: target.hash, state: { inboxSource: from } })
      } else await router.push(next)
    }
    await nextTick()
    if (document.activeElement === document.body) document.getElementById('content')?.focus({ preventScroll: true })
  } catch (error) {
    const failure = asFailure(error)
    if (failure.kind === 'cancelled') return
    if (failure.code === 40101) errors.form = preview
      ? '本地账号或密码不匹配。请用注册时的浏览器和网址，远程账号需连接论坛服务器。'
      : '学号或密码错误。'
    else if (failure.code === 40901) errors.student_no = '该学号已注册，请切换到登录。'
    else {
      errors.student_no = failure.fields.get('student_no') ?? ''
      errors.password = failure.fields.get('password') ?? ''
      if (!errors.student_no && !errors.password) errors.form = failure.message
    }
    await nextTick()
    form.value?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus()
  } finally { busy.value = false; session.returning = false }
}

function demo(index: number) {
  if (register.value) changeMode()
  fields.student_no = String(index).padStart(11, '0')
  fields.password = 'sample'
  void submit()
}
function close() {
  controller.abort()
  session.loginOpen = false
  session.destination = ''
}
</script>

<template>
  <BaseDialog :title="register ? '注册 Tenzor 账号' : '登录解锁更多功能'" @close="close">
    <form ref="form" :key="String(register)" class="stack auth-form" novalidate @submit.prevent="submit">
      <Send class="auth-plane" :size="44" aria-hidden="true" />
      <p v-if="preview" class="hint">本地预览仅使用此浏览器在 {{ host }} 保存的账号。请使用虚构学号和测试密码。</p>
      <label>学号
        <input v-model="fields.student_no" name="student_no" inputmode="numeric" autocomplete="username"
          placeholder="请输入 11 位学号" :aria-invalid="!!errors.student_no" :aria-describedby="errors.student_no ? 'error-student_no' : undefined"
          @input="errors.student_no = errors.form = ''" @blur="validate('student_no')" />
        <small v-if="errors.student_no" id="error-student_no" class="error">{{ errors.student_no }}</small>
      </label>
      <label>密码
        <span class="password">
          <input v-model="fields.password" name="password" :type="show ? 'text' : 'password'"
            :autocomplete="register ? 'new-password' : 'current-password'" placeholder="请输入 6–64 位密码"
            :aria-invalid="!!errors.password" :aria-describedby="errors.password ? 'error-password' : undefined" @input="errors.password = errors.confirm = errors.form = ''"
            @blur="validate('password')" />
          <button type="button" class="icon-button" :aria-label="show ? '隐藏密码' : '显示密码'" @click="show = !show">
            <EyeOff v-if="show" /><Eye v-else />
          </button>
        </span>
        <small v-if="errors.password" id="error-password" class="error">{{ errors.password }}</small>
      </label>
      <label v-if="register">确认密码
        <input v-model="fields.confirm" name="confirm" :type="show ? 'text' : 'password'" autocomplete="new-password"
          :aria-invalid="!!errors.confirm" :aria-describedby="errors.confirm ? 'error-confirm' : undefined" placeholder="请再次输入密码" @input="errors.confirm = ''" @blur="validate('confirm')" />
        <small v-if="errors.confirm" id="error-confirm" class="error">{{ errors.confirm }}</small>
      </label>
      <p v-if="errors.form" class="error" role="alert">{{ errors.form }}</p>
      <button class="primary" :disabled="busy">{{ busy ? '请稍候…' : register ? '注册' : '登录' }}</button>
      <div class="auth-switch">
        {{ register ? '已有账号，' : '没有账号，' }}<button type="button" class="text-link" :disabled="busy"
          @click="changeMode">{{ register ? '去登录' : '去注册' }}</button>
      </div>
      <div v-if="preview" class="demo-logins">
        <button v-for="(label, i) in ['普通用户', '封禁用户', '管理员']" :key="label" type="button"
          :disabled="busy" @click="demo(i + 1)">{{ label }}</button>
      </div>
    </form>
  </BaseDialog>
</template>

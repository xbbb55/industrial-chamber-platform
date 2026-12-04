<template>
  <main class="login-page">
    <WindowControls />
    <div class="login-grid-mark" aria-hidden="true"></div>
    <section class="login-panel" aria-labelledby="login-title">
      <div class="login-brand">
        <img class="login-brand-logo" src="/assets/hardy-logo.png" alt="哈丁环境 Hardy Technology" />
      </div>
      <h1 id="login-title">环境试验箱控制中心</h1>
      <form class="login-form" @submit.prevent="submit">
        <div>
          <label for="login-username">账户名</label>
          <div class="login-input"><UserRound :size="18" aria-hidden="true" /><input id="login-username" v-model.trim="username" autocomplete="username" required /></div>
        </div>
        <div>
          <label for="login-password">密码</label>
          <div class="login-input"><LockKeyhole :size="18" aria-hidden="true" /><input id="login-password" v-model="password" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" required /><button type="button" :aria-label="showPassword ? '隐藏密码' : '显示密码'" @click="showPassword = !showPassword"><EyeOff v-if="showPassword" :size="17" aria-hidden="true" /><Eye v-else :size="17" aria-hidden="true" /></button></div>
        </div>
        <p v-if="error" class="login-error" role="alert">{{ error }}</p>
        <button class="login-submit" type="submit" :disabled="loading"><span>{{ loading ? '验证中…' : '登录' }}</span><ArrowRight :size="18" aria-hidden="true" /></button>
      </form>
    </section>
  </main>
</template>

<script setup>
import { ref } from "vue";
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from "lucide-vue-next";
import WindowControls from "./components/WindowControls.vue";

const emit = defineEmits(["authenticated"]);
const username = ref("");
const password = ref("");
const showPassword = ref(false);
const loading = ref(false);
const error = ref("");

async function submit() {
  error.value = "";
  loading.value = true;
  try {
    const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: username.value, password: password.value }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || "登录失败，请稍后重试");
    localStorage.setItem("industrial-auth-token", payload.access_token);
    localStorage.setItem("industrial-auth-user", JSON.stringify(payload.user));
    emit("authenticated", payload.user);
  } catch (cause) {
    error.value = cause.message || "网络连接失败，请检查服务状态";
  } finally {
    loading.value = false;
  }
}
</script>

<script setup>
import { computed } from 'vue'
import Skeleton from 'primevue/skeleton'
import { imageSrc } from '../utils/imageSrc'

const props = defineProps({
  src: { type: String, default: '' },
  alt: { type: String, default: '' },
  /** Настройки сайта ещё грузятся — рисуем скелетон вместо градиентной заглушки. */
  loading: { type: Boolean, default: false }
})

// Аватарка живёт в Supabase Storage, но её могли вставить и внешней ссылкой
const imageUrl = computed(() => imageSrc(props.src))
</script>

<template>
  <Skeleton
    v-if="loading"
    class="avatar--pending"
    width="var(--avatar-size, 40px)"
    height="var(--avatar-size, 40px)"
    border-radius="calc(var(--avatar-size, 40px) * 0.32)"
  />
  <span v-else class="avatar" :class="{ 'avatar--empty': !src }">
    <img v-if="src" :src="imageUrl" :alt="alt" class="avatar__image" />
    <span v-else class="avatar__initials">MC</span>
  </span>
</template>

<style scoped>
/* Размер задаётся из родителя: --avatar-size */
.avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--avatar-size, 40px);
  height: var(--avatar-size, 40px);
  overflow: hidden;
  border-radius: calc(var(--avatar-size, 40px) * 0.32);
  background: linear-gradient(135deg, var(--app-accent), var(--app-accent-2));
  color: #fff;
  font-weight: 800;
  font-size: calc(var(--avatar-size, 40px) * 0.3);
  letter-spacing: 0.04em;
  box-shadow: 0 8px 20px -12px color-mix(in srgb, var(--app-accent) 90%, transparent);
}

/* Скелетон: размер приходит инлайном от Skeleton, от аватара нужно только «не сжиматься» */
.avatar--pending {
  flex: 0 0 auto;
}

.avatar__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar__initials {
  user-select: none;
}
</style>

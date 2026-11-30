<script setup>
import { catalogList } from '../config/catalogs'

defineProps({
  active: { type: String, default: 'games' },
  disabledKeys: { type: Array, default: () => [] }
})
const emit = defineEmits(['select'])
</script>

<template>
  <nav class="admin-tabs" role="tablist" aria-label="Разделы панели админа">
    <button
      v-for="catalog in catalogList"
      :key="catalog.key"
      type="button"
      role="tab"
      class="admin-tab"
      :class="{
        'admin-tab--active': active === catalog.key,
        'admin-tab--disabled': disabledKeys.includes(catalog.key)
      }"
      :disabled="disabledKeys.includes(catalog.key)"
      :aria-selected="active === catalog.key"
      :aria-disabled="disabledKeys.includes(catalog.key)"
      :aria-controls="`admin-panel-${catalog.key}`"
      @click="emit('select', catalog.key)"
    >
      <i :class="catalog.hero.icon" class="admin-tab__icon" aria-hidden="true" />
      <span class="admin-tab__label">{{ catalog.admin.tabLabel }}</span>
      <span v-if="disabledKeys.includes(catalog.key)" class="admin-tab__soon">
        скоро
      </span>
      <span class="admin-tab__line" aria-hidden="true" />
    </button>
  </nav>
</template>

<style scoped>
.admin-tabs {
  display: flex;
  align-items: stretch;
  gap: 6px;
  border-bottom: 1px solid var(--app-border);
  overflow-x: auto;
  scrollbar-width: none;
}

.admin-tabs::-webkit-scrollbar {
  display: none;
}

.admin-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 13px 20px 15px;
  border: 0;
  border-radius: 12px 12px 0 0;
  background: transparent;
  color: var(--app-text-muted);
  font: inherit;
  font-size: 1.18rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}

.admin-tab:hover {
  background: var(--app-accent-soft);
  color: var(--app-text);
}

.admin-tab--active {
  color: var(--app-text);
}

.admin-tab--disabled {
  cursor: default;
  opacity: 0.55;
}

.admin-tab--disabled:hover {
  background: transparent;
  color: var(--app-text-muted);
}

.admin-tab__soon {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--app-surface-2);
  color: var(--app-text-muted);
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.35;
  text-transform: uppercase;
}

.admin-tab__icon {
  color: var(--app-accent);
  font-size: 1rem;
}

.admin-tab__line {
  position: absolute;
  right: 16px;
  bottom: -1px;
  left: 16px;
  height: 3px;
  border-radius: 3px 3px 0 0;
  background: transparent;
  transition: background 0.15s ease;
}

.admin-tab--active .admin-tab__line {
  background: var(--app-accent);
}

@media (max-width: 640px) {
  .admin-tab {
    flex: 1;
    justify-content: center;
    padding: 12px 14px 14px;
    font-size: 1.05rem;
  }

  .admin-tab__line {
    right: 10px;
    left: 10px;
  }
}
</style>

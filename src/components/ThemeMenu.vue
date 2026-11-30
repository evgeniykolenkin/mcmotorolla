<script setup>
import { computed, ref } from "vue";
import Button from "primevue/button";
import Menu from "primevue/menu";
import { useToast } from "primevue/usetoast";
import { getTheme, normalizeThemeId } from "../config/themes";
import { isLocalBackend } from "../config/site";
import { useSiteContent } from "../composables/useSiteContent";
import { applySiteTheme, useSiteTheme } from "../composables/useSiteTheme";

/**
 * Выбор цветового пресета сайта. Меню живёт в админке: тему меняет только
 * владелец, а сохраняется она в site_settings и действует для всех гостей.
 */
const toast = useToast();
const menu = ref(null);
const pending = ref(false);
const { save } = useSiteContent();
const { themeId, theme, themes } = useSiteTheme();

const items = computed(() =>
  themes.map((item) => ({
    ...item,
    command: () => selectTheme(item.id),
  })),
);

function toggle(event) {
  menu.value?.toggle(event);
}

async function selectTheme(value) {
  const next = normalizeThemeId(value);
  if (next === themeId.value || pending.value) return;

  const previous = themeId.value;
  pending.value = true;
  applySiteTheme(next);

  try {
    await save({ "appearance.theme": next });
    toast.add({
      severity: "success",
      summary: "Тема сохранена",
      detail: isLocalBackend
        ? `${getTheme(next).label} · только в этом браузере`
        : getTheme(next).label,
      life: 2800,
    });
  } catch (err) {
    applySiteTheme(previous);
    toast.add({
      severity: "error",
      summary: "Не удалось сохранить тему",
      detail: err?.message ?? "Попробуйте ещё раз",
      life: 4200,
    });
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <Button
    label="Оформление"
    icon="pi pi-palette"
    outlined
    :loading="pending"
    :aria-label="`Тема сайта: ${theme.label}`"
    aria-haspopup="true"
    @click="toggle"
  />
  <Menu ref="menu" :model="items" popup>
    <template #item="{ item, props }">
      <a
        v-bind="props.action"
        class="theme-menu__item"
        :class="{ 'theme-menu__item--active': item.id === themeId }"
      >
        <span
          class="theme-menu__swatch"
          :style="{ background: item.swatch }"
          aria-hidden="true"
        />
        <span class="theme-menu__label">{{ item.label }}</span>
        <i
          v-if="item.id === themeId"
          class="pi pi-check theme-menu__check"
          aria-hidden="true"
        />
      </a>
    </template>
  </Menu>
</template>

<style scoped>
.theme-menu__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  color: var(--app-text);
}

.theme-menu__item--active {
  font-weight: 700;
}

.theme-menu__swatch {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  border: 1px solid var(--app-border);
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18);
}

.theme-menu__label {
  flex: 1;
  white-space: nowrap;
}

.theme-menu__check {
  color: var(--app-accent);
  font-size: 0.8rem;
}
</style>

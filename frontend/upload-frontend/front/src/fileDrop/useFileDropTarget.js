import { computed, getCurrentInstance, onBeforeUnmount, onMounted, ref, unref } from 'vue'

import { ensureFileDropOverlay } from './ensureOverlay.js'
import { fileDropState, registerFileDropTarget } from './registry.js'

function labelFromElement(element) {
  if(!element) return ''
  const text = element.innerText || element.textContent || ''
  return text.replace(/\s+/g, ' ').trim().slice(0, 40)
}

export function useFileDropTarget(options) {
  const id = ref(null)
  let registration = null
  onMounted(() => {
    const instance = getCurrentInstance()
    ensureFileDropOverlay(instance && instance.appContext)
    registration = registerFileDropTarget({
      getElement: () => unref(options.element),
      getAccept: () => unref(options.accept) || '',
      getMultiple: () => !!unref(options.multiple),
      getDisabled: () => !!unref(options.disabled),
      getLabel: () => {
        const explicit = unref(options.dropLabel)
        if(explicit) return String(explicit).trim()
        return labelFromElement(unref(options.element))
      },
      onFiles: options.onFiles
    })
    id.value = registration.id
    if(options.onRegistered) options.onRegistered(registration.id)
  })
  onBeforeUnmount(() => {
    if(registration) registration.unregister()
    registration = null
    id.value = null
  })
  const isActive = computed(() => id.value != null && fileDropState.activeId === id.value)
  return { isActive }
}

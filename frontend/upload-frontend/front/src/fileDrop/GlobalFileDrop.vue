<template>
  <div
    v-if="fileDropState.visible"
    class="file-drop-overlay"
    data-testid="file-drop-overlay"
    :data-rejected="fileDropState.rejected ? 'true' : 'false'"
  >
    <div class="file-drop-card" data-testid="file-drop-target-label">
      {{ message }}
    </div>
  </div>
</template>

<script setup>
import { computed, getCurrentInstance, onBeforeUnmount, onMounted } from 'vue'

import { fileDropState } from './registry.js'
import { dragItemMayMatch, fileMatchesAccept } from './matchAccept.js'
import { isUsableRect, pickNearest } from './pickNearest.js'

const fallbacks = {
  'upload.dropFile': 'Drop file',
  'upload.dropOn': 'Drop on {label}',
  'upload.fileNotAccepted': 'This file is not accepted'
}

function format(template, values) {
  return String(template).replace(/\{(\w+)\}/g, (_, key) => {
    if(!values || values[key] == null) return ''
    return String(values[key])
  })
}

const instance = getCurrentInstance()
const translate = instance?.appContext?.config?.globalProperties?.$t

function text(key, values) {
  if(typeof translate === 'function') {
    const translated = translate(key, values || {})
    if(translated && translated !== key) return translated
  }
  return format(fallbacks[key] || key, values)
}

const message = computed(() => {
  if(fileDropState.rejected) return text('upload.fileNotAccepted')
  if(fileDropState.label) return text('upload.dropOn', { label: fileDropState.label })
  return text('upload.dropFile')
})

let rejectTimer = null
let holdUntil = 0

function hide() {
  holdUntil = 0
  if(rejectTimer) {
    clearTimeout(rejectTimer)
    rejectTimer = null
  }
  fileDropState.visible = false
  fileDropState.rejected = false
  fileDropState.activeId = null
  fileDropState.label = ''
}

function showRejected(hold) {
  fileDropState.visible = true
  fileDropState.rejected = true
  fileDropState.activeId = null
  fileDropState.label = ''
  if(!hold) {
    holdUntil = 0
    return
  }
  holdUntil = Date.now() + 900
  if(rejectTimer) clearTimeout(rejectTimer)
  rejectTimer = setTimeout(() => {
    rejectTimer = null
    if(Date.now() >= holdUntil) hide()
  }, 900)
}

function isFileDrag(dataTransfer) {
  const types = dataTransfer && dataTransfer.types
  if(!types) return false
  return Array.from(types).includes('Files')
}

function readFiles(dataTransfer) {
  const files = []
  const items = dataTransfer && dataTransfer.items
  if(items && items.length) {
    for(let i = 0; i < items.length; i++) {
      if(items[i].kind !== 'file') continue
      const file = items[i].getAsFile && items[i].getAsFile()
      if(file) files.push(file)
    }
  }
  if(files.length === 0 && dataTransfer && dataTransfer.files) {
    for(let i = 0; i < dataTransfer.files.length; i++) {
      files.push(dataTransfer.files[i])
    }
  }
  return files
}

function dragDescriptors(dataTransfer) {
  const items = dataTransfer && dataTransfer.items
  if(!items || !items.length) return [{ type: '' }]
  const descriptors = []
  for(let i = 0; i < items.length; i++) {
    if(items[i].kind === 'file') descriptors.push({ type: items[i].type || '' })
  }
  return descriptors.length ? descriptors : [{ type: '' }]
}

function placedTargets() {
  const placed = []
  for(const target of fileDropState.targets) {
    if(target.getDisabled()) continue
    const element = target.getElement()
    if(!element || !element.isConnected) continue
    const rect = element.getBoundingClientRect()
    if(!isUsableRect(rect)) continue
    placed.push({
      id: target.id,
      order: target.order,
      rect,
      accept: target.getAccept() || '',
      target
    })
  }
  return placed
}

function showTarget(picked) {
  fileDropState.visible = true
  fileDropState.rejected = false
  fileDropState.activeId = picked ? picked.id : null
  fileDropState.label = picked && picked.target ? (picked.target.getLabel() || '') : ''
}

function updateFromDrag(event) {
  if(Date.now() < holdUntil) return
  if(!isFileDrag(event.dataTransfer)) {
    hide()
    return
  }
  const placed = placedTargets()
  if(placed.length === 0) {
    hide()
    return
  }
  const peeked = readFiles(event.dataTransfer)
  let candidates = placed
  if(peeked.length) {
    candidates = placed.filter(entry => peeked.some(file => fileMatchesAccept(file, entry.accept)))
  } else {
    const descriptors = dragDescriptors(event.dataTransfer)
    candidates = placed.filter(entry => descriptors.some(item => dragItemMayMatch(item, entry.accept)))
  }
  if(candidates.length === 0) {
    event.preventDefault()
    showRejected(false)
    return
  }
  event.preventDefault()
  if(event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  showTarget(pickNearest(candidates, event.clientX, event.clientY))
}

function onDragLeave(event) {
  if(Date.now() < holdUntil) return
  if(event.relatedTarget == null) hide()
}

function toFileList(files) {
  const transfer = new DataTransfer()
  for(const file of files) transfer.items.add(file)
  return transfer.files
}

function deliver(target, files) {
  const accepted = files.filter(file => fileMatchesAccept(file, target.getAccept() || ''))
  if(accepted.length === 0) return false
  if(target.getMultiple()) target.onFiles(toFileList(accepted))
  else target.onFiles(accepted[0])
  return true
}

function onDrop(event) {
  if(!isFileDrag(event.dataTransfer)) {
    hide()
    return
  }
  const files = readFiles(event.dataTransfer)
  const placed = placedTargets()
  if(placed.length === 0) {
    hide()
    return
  }
  event.preventDefault()
  const candidates = placed.filter(entry => files.some(file => fileMatchesAccept(file, entry.accept)))
  const picked = pickNearest(candidates, event.clientX, event.clientY)
  if(!picked || !deliver(picked.target, files)) {
    showRejected(true)
    return
  }
  hide()
}

function onDragEnd() {
  if(Date.now() < holdUntil) return
  hide()
}

onMounted(() => {
  window.addEventListener('dragenter', updateFromDrag, true)
  window.addEventListener('dragover', updateFromDrag, true)
  window.addEventListener('dragleave', onDragLeave, true)
  window.addEventListener('drop', onDrop, true)
  window.addEventListener('dragend', onDragEnd, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('dragenter', updateFromDrag, true)
  window.removeEventListener('dragover', updateFromDrag, true)
  window.removeEventListener('dragleave', onDragLeave, true)
  window.removeEventListener('drop', onDrop, true)
  window.removeEventListener('dragend', onDragEnd, true)
  if(rejectTimer) clearTimeout(rejectTimer)
})
</script>

<style scoped>
.file-drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  background: rgba(143, 143, 252, 0.55);
  border: 11px dashed #9797ff;
  pointer-events: none;
}

.file-drop-overlay[data-rejected="true"] {
  background: rgba(251, 146, 60, 0.45);
  border-color: #ea580c;
}

.file-drop-card {
  max-width: 28rem;
  padding: 16px 28px;
  border-radius: 12px;
  background: #fff;
  color: #1e1b4b;
  font-size: 20px;
  font-weight: 600;
  text-align: center;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.18);
}
</style>

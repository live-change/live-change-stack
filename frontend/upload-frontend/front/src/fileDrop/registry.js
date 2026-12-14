import { reactive } from 'vue'

let nextId = 1

export const fileDropState = reactive({
  targets: [],
  activeId: null,
  visible: false,
  rejected: false,
  label: ''
})

export function registerFileDropTarget(target) {
  const id = nextId++
  const entry = {
    id,
    order: id,
    getElement: target.getElement,
    getAccept: target.getAccept,
    getMultiple: target.getMultiple,
    getDisabled: target.getDisabled,
    getLabel: target.getLabel,
    onFiles: target.onFiles
  }
  fileDropState.targets.push(entry)
  return {
    id,
    unregister() {
      const index = fileDropState.targets.findIndex(item => item.id === id)
      if(index >= 0) fileDropState.targets.splice(index, 1)
      if(fileDropState.activeId === id) fileDropState.activeId = null
    }
  }
}

export function resetFileDropState() {
  fileDropState.targets.splice(0, fileDropState.targets.length)
  fileDropState.activeId = null
  fileDropState.visible = false
  fileDropState.rejected = false
  fileDropState.label = ''
}

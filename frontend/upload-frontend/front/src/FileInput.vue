<template>
  <span
    ref="root"
    class="file-input relative"
    :data-file-drop-active="isDropActive ? 'true' : undefined"
  >
    <slot></slot>
    <input class="hidden-file" :name="name" type="file" :multiple="multiple" :accept="accept"
           :disabled="disabled"
           @change="handleInputChange" ref="fileInput">
  </span>
</template>

<script setup>
  import { computed, ref } from "vue"
  import { toRefs } from "@vueuse/core"

  import { useFileDropTarget } from "./fileDrop/useFileDropTarget.js"

  const props = defineProps({
    accept: {
      type: String
    },
    multiple: {
      type: Boolean,
      default: false
    },
    name: {
      type: String
    },
    disabled: {
      type: Boolean,
      default: false
    },
    dropLabel: {
      type: String
    }
  })

  const { multiple } = toRefs(props)

  const fileInput = ref()
  const root = ref(null)

  const emit = defineEmits(['input'])

  const { isActive: isDropActive } = useFileDropTarget({
    element: root,
    accept: computed(() => props.accept),
    multiple: computed(() => props.multiple),
    disabled: computed(() => props.disabled),
    dropLabel: computed(() => props.dropLabel),
    onFiles(file) {
      emit('input', file)
    }
  })

  function handleFileSelected(file) {
    emit('input', file)
  }

  function handleInputChange(e) {
    let files = e.target.files || e.dataTransfer.files
    if (!files.length) return
    if(multiple.value) {
      handleFileSelected(files)
    } else {
      handleFileSelected(files[0])
    }
    fileInput.value = null
  }

</script>

<style scoped>
  span.file-input {
    position: relative;
    display: flex;
    height: auto;
  }

  .file-input[data-file-drop-active="true"] {
    outline: 3px solid #5b5bd6;
    outline-offset: 4px;
  }

  input.hidden-file {
    border: none;
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    bottom: 0;
    width: 100%;
    height: 100%;
    pointer-events: all;
    cursor: pointer;
    opacity: 0;
  }
</style>

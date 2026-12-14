import { createVNode, render } from 'vue'

import GlobalFileDrop from './GlobalFileDrop.vue'

let mounted = false

export function ensureFileDropOverlay(appContext) {
  if(mounted || typeof document === 'undefined') return
  mounted = true
  const host = document.createElement('div')
  host.dataset.fileDropHost = ''
  document.body.appendChild(host)
  const vnode = createVNode(GlobalFileDrop)
  vnode.appContext = appContext || null
  render(vnode, host)
}

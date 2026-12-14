import FileInput from "./front/src/FileInput.vue"
import DropZone from "./front/src/DropZone.vue"
import UploadView from "./front/src/UploadView.vue"
import Upload from "./front/src/Upload.js"
import { useFileDropTarget } from "./front/src/fileDrop/useFileDropTarget.js"

export { FileInput, DropZone, UploadView, Upload, useFileDropTarget }

import en from "./front/locales/en.json"
import pl from "./front/locales/pl.json"
const locales = { en, pl }
export { locales }

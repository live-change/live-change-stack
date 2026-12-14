# @live-change/upload-frontend

Window-level file drop for file inputs. Dragging a file over the page opens one overlay and highlights the field that will receive it.

`FileInput` registers itself. Existing screens that already use it, including the family-tree GED upload and the profile photo in user-frontend, get the drop without any change in those apps. A raw `<input type="file">` registers with `useFileDropTarget`. Semgregate does that on the keyword import screen and on the "Choose CSV/TSV" button.

## FileInput

```vue
<FileInput accept=".ged" drop-label="GEDCOM" @input="onFile" />
```

`dropLabel` is the name shown on the overlay. Without it, the overlay uses the trimmed text inside the control, then the translation `upload.dropFile`.

`accept` is the same string as on a file input: `.ged`, `image/jpeg`, `image/*`, or several values separated by commas. An empty `accept` takes any file.

One file emits the first matching `File`, the same way a click does. `multiple` emits a `FileList` of the matching files.

While the pointer is over the chosen field, that element has `data-file-drop-active="true"` and an outline.

## useFileDropTarget

```javascript
useFileDropTarget({
  element: root,
  accept: '.ged',
  dropLabel: 'GEDCOM',
  onFiles(file) { /* same handler as change */ }
})
```

Call it from `setup`. `element` is the DOM node (or a ref) used for the rectangle. `onFiles` receives one `File`, or a `FileList` when `multiple` is true.

## Which field

On `dragover` the cursor is compared with every registered field that is mounted, connected, visible, and not disabled. Distance is 0 inside the rectangle and otherwise the distance to the nearest edge. The smallest distance wins. If several fields contain the cursor, the smaller one wins, and a later registration wins a tie.

Only fields that accept the file compete. A `.ged` file dragged over an `image/*` photo is offered to the GED field when that field is the one that accepts it. While the drag is in progress the browser often hides the file name, so a rule that is only an extension stays a candidate until drop. The drop decides again from the real `File`. If nothing accepts it, the overlay says the file is not accepted and no field receives it.

The overlay appears only when at least one field is registered, and only for a drag whose type includes `Files`. Dragging text does not open it. It hides when the pointer leaves the window, and after drop.

The overlay is mounted once, on the first registration, into `document.body`. Its look is scoped CSS in the component, so an application Tailwind scan does not have to see this package.

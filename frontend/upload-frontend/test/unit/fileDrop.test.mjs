import assert from 'node:assert/strict'
import test from 'node:test'

import { dragItemMayMatch, fileMatchesAccept } from '../../front/src/fileDrop/matchAccept.js'
import { chooseTarget, pickNearest } from '../../front/src/fileDrop/pickNearest.js'
import { fileDropState, registerFileDropTarget, resetFileDropState } from '../../front/src/fileDrop/registry.js'

const left = {
  id: 'left',
  order: 1,
  rect: { left: 0, right: 100, top: 0, bottom: 100, width: 100, height: 100 }
}

const right = {
  id: 'right',
  order: 2,
  rect: { left: 300, right: 400, top: 0, bottom: 100, width: 100, height: 100 }
}

test('extension accept matches a ged name even when mime is empty', () => {
  assert.equal(fileMatchesAccept({ name: 'tree.ged', type: '' }, '.ged'), true)
  assert.equal(fileMatchesAccept({ name: 'tree.ged', type: '' }, 'image/*'), false)
})

test('image wildcard matches png and not a ged file', () => {
  assert.equal(fileMatchesAccept({ name: 'photo.png', type: 'image/png' }, 'image/*'), true)
  assert.equal(fileMatchesAccept({ name: 'tree.ged', type: '' }, 'image/*'), false)
  assert.equal(fileMatchesAccept({ name: 'photo.png', type: 'image/png' }, '.ged'), false)
})

test('empty accept matches every file', () => {
  assert.equal(fileMatchesAccept({ name: 'notes.txt', type: 'text/plain' }, ''), true)
  assert.equal(fileMatchesAccept({ name: 'notes.txt', type: 'text/plain' }, '   '), true)
})

test('comma separated accept matches either rule', () => {
  const accept = 'image/png, .ged'
  assert.equal(fileMatchesAccept({ name: 'tree.ged', type: '' }, accept), true)
  assert.equal(fileMatchesAccept({ name: 'photo.png', type: 'image/png' }, accept), true)
  assert.equal(fileMatchesAccept({ name: 'doc.pdf', type: 'application/pdf' }, accept), false)
})

test('drag keeps an extension rule as a candidate when the name is still unknown', () => {
  assert.equal(dragItemMayMatch({ type: '' }, '.ged'), true)
  assert.equal(dragItemMayMatch({ type: 'image/png' }, '.ged'), true)
  assert.equal(dragItemMayMatch({ type: 'image/png' }, 'image/*'), true)
  assert.equal(dragItemMayMatch({ type: 'image/png' }, 'image/jpeg'), false)
})

test('cursor inside the left rect chooses left even if the right center is nearer the screen middle', () => {
  const picked = pickNearest([left, right], 40, 40)
  assert.equal(picked.id, 'left')
})

test('cursor between the fields chooses the nearer edge', () => {
  const picked = pickNearest([left, right], 150, 50)
  assert.equal(picked.id, 'left')
})

test('a nearer field that rejects the file loses to a farther field that accepts it', () => {
  const photo = { ...left, accept: 'image/*' }
  const ged = { ...right, accept: '.ged' }
  const picked = chooseTarget([photo, ged], 40, 40, { name: 'tree.ged', type: '' })
  assert.equal(picked.id, 'right')
})

test('disabled and zero size fields are not chosen', () => {
  const disabled = { ...left, disabled: true, accept: '' }
  const empty = {
    id: 'empty',
    order: 3,
    accept: '',
    rect: { left: 10, right: 10, top: 10, bottom: 10, width: 0, height: 0 }
  }
  const usable = { ...right, accept: '' }
  const picked = chooseTarget([disabled, empty, usable], 20, 20, { name: 'a.txt', type: 'text/plain' })
  assert.equal(picked.id, 'right')
})

test('two fields under the cursor: the smaller one wins', () => {
  const big = {
    id: 'big',
    order: 1,
    rect: { left: 0, right: 200, top: 0, bottom: 200, width: 200, height: 200 }
  }
  const small = {
    id: 'small',
    order: 2,
    rect: { left: 40, right: 90, top: 40, bottom: 90, width: 50, height: 50 }
  }
  const picked = pickNearest([big, small], 60, 60)
  assert.equal(picked.id, 'small')
})

test('equal overlap keeps the later registration', () => {
  const first = {
    id: 'first',
    order: 1,
    rect: { left: 0, right: 100, top: 0, bottom: 100, width: 100, height: 100 }
  }
  const second = {
    id: 'second',
    order: 2,
    rect: { left: 0, right: 100, top: 0, bottom: 100, width: 100, height: 100 }
  }
  const picked = pickNearest([first, second], 10, 10)
  assert.equal(picked.id, 'second')
})

test('register and unregister keep the target list', () => {
  resetFileDropState()
  const first = registerFileDropTarget({
    getElement: () => null,
    getAccept: () => '',
    getMultiple: () => false,
    getDisabled: () => false,
    getLabel: () => 'One',
    onFiles() {}
  })
  const second = registerFileDropTarget({
    getElement: () => null,
    getAccept: () => '.ged',
    getMultiple: () => false,
    getDisabled: () => false,
    getLabel: () => 'Two',
    onFiles() {}
  })
  assert.equal(fileDropState.targets.length, 2)
  assert.ok(second.id > first.id)
  fileDropState.activeId = second.id
  second.unregister()
  assert.equal(fileDropState.targets.length, 1)
  assert.equal(fileDropState.activeId, null)
  first.unregister()
  assert.equal(fileDropState.targets.length, 0)
})

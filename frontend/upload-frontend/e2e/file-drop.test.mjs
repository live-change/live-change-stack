import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const harnessRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), 'harness')

let server
let browser
let url

async function centerOf(page, testId) {
  return page.locator(`[data-testid="${testId}"]`).evaluate(element => {
    const rect = element.getBoundingClientRect()
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    }
  })
}

async function drag(page, point, file) {
  await page.evaluate(({ point, file }) => {
    const transfer = new DataTransfer()
    if(file) transfer.items.add(new File(['hello'], file.name, { type: file.type || '' }))
    else transfer.setData('text/plain', 'hello')
    const init = {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
      dataTransfer: transfer
    }
    window.dispatchEvent(new DragEvent('dragenter', init))
    window.dispatchEvent(new DragEvent('dragover', init))
  }, { point, file })
}

async function drop(page, point, file) {
  await page.evaluate(({ point, file }) => {
    const transfer = new DataTransfer()
    if(file) transfer.items.add(new File(['hello'], file.name, { type: file.type || '' }))
    else transfer.setData('text/plain', 'hello')
    const init = {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
      dataTransfer: transfer
    }
    window.dispatchEvent(new DragEvent('dragenter', init))
    window.dispatchEvent(new DragEvent('dragover', init))
    window.dispatchEvent(new DragEvent('drop', init))
    window.dispatchEvent(new DragEvent('dragend', init))
  }, { point, file })
}

async function openPage() {
  const page = await browser.newPage()
  await page.goto(url)
  await page.getByTestId('left-col').waitFor()
  return page
}

test.before(async () => {
  server = await createServer({
    root: harnessRoot,
    configFile: false,
    server: { host: '127.0.0.1', port: 0, watch: null },
    plugins: [vue()],
    logLevel: 'error'
  })
  await server.listen()
  const address = server.httpServer.address()
  url = `http://127.0.0.1:${address.port}/`
  browser = await chromium.launch()
})

test.after(async () => {
  await browser?.close()
  await server?.close()
})

test('one file field receives a drop and the overlay names it', async () => {
  const page = await openPage()
  try {
    await page.getByTestId('mode-single').click()
    await page.getByTestId('only-col').waitFor()
    const point = await centerOf(page, 'only-col')
    await drag(page, point, { name: 'notes.txt', type: 'text/plain' })
    await page.getByTestId('file-drop-overlay').waitFor()
    assert.match(await page.getByTestId('file-drop-target-label').innerText(), /Only/)
    await drop(page, point, { name: 'notes.txt', type: 'text/plain' })
    await page.getByTestId('file-drop-overlay').waitFor({ state: 'hidden' })
    assert.equal(await page.getByTestId('only-result').innerText(), 'notes.txt')
  } finally {
    await page.close()
  }
})

test('the overlay follows the pointer and the nearer field receives the drop', async () => {
  const page = await openPage()
  try {
    const left = await centerOf(page, 'left-col')
    const right = await centerOf(page, 'right-col')
    const file = { name: 'notes.txt', type: 'text/plain' }
    await drag(page, left, file)
    await page.getByTestId('file-drop-overlay').waitFor()
    assert.match(await page.getByTestId('file-drop-target-label').innerText(), /Left/)
    assert.equal(await page.locator('[data-file-drop-active="true"]').count(), 1)
    assert.equal(await page.getByTestId('left-col').locator('[data-file-drop-active="true"]').count(), 1)

    await drag(page, right, file)
    assert.match(await page.getByTestId('file-drop-target-label').innerText(), /Right/)
    assert.equal(await page.getByTestId('right-col').locator('[data-file-drop-active="true"]').count(), 1)
    assert.equal(await page.getByTestId('left-col').locator('[data-file-drop-active="true"]').count(), 0)
    await drop(page, right, file)
    assert.equal(await page.getByTestId('right-result').innerText(), 'notes.txt')
    assert.equal(await page.getByTestId('left-result').innerText(), '')
  } finally {
    await page.close()
  }
})

test('a ged file dropped on the photo is offered to the ged field', async () => {
  const page = await openPage()
  try {
    await page.getByTestId('mode-typed').click()
    await page.getByTestId('photo-col').waitFor()
    const photo = await centerOf(page, 'photo-col')
    await drag(page, photo, { name: 'tree.ged', type: '' })
    await page.getByTestId('file-drop-overlay').waitFor()
    assert.match(await page.getByTestId('file-drop-target-label').innerText(), /GED/)
    assert.equal(await page.getByTestId('ged-col').locator('[data-file-drop-active="true"]').count(), 1)
    await drop(page, photo, { name: 'tree.ged', type: '' })
    assert.equal(await page.getByTestId('ged-result').innerText(), 'tree.ged')
    assert.equal(await page.getByTestId('photo-result').innerText(), '')
  } finally {
    await page.close()
  }
})

test('a file that no field accepts is refused', async () => {
  const page = await openPage()
  try {
    await page.getByTestId('mode-typed').click()
    await page.getByTestId('photo-col').waitFor()
    const photo = await centerOf(page, 'photo-col')
    await drag(page, photo, { name: 'notes.pdf', type: 'application/pdf' })
    await page.getByTestId('file-drop-overlay').waitFor()
    assert.match(await page.getByTestId('file-drop-target-label').innerText(), /not accepted/i)
    await drop(page, photo, { name: 'notes.pdf', type: 'application/pdf' })
    assert.equal(await page.getByTestId('photo-result').innerText(), '')
    assert.equal(await page.getByTestId('ged-result').innerText(), '')
  } finally {
    await page.close()
  }
})

test('dragging text does not open the overlay', async () => {
  const page = await openPage()
  try {
    const left = await centerOf(page, 'left-col')
    await drag(page, left, null)
    assert.equal(await page.getByTestId('file-drop-overlay').count(), 0)
  } finally {
    await page.close()
  }
})

test('dragging does nothing after the file fields are gone', async () => {
  const page = await openPage()
  try {
    await page.getByTestId('mode-none').click()
    await page.getByTestId('left-col').waitFor({ state: 'detached' })
    await page.evaluate(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' }))
      const init = {
        bubbles: true,
        cancelable: true,
        clientX: 80,
        clientY: 80,
        dataTransfer: transfer
      }
      window.dispatchEvent(new DragEvent('dragenter', init))
      window.dispatchEvent(new DragEvent('dragover', init))
    })
    assert.equal(await page.getByTestId('file-drop-overlay').count(), 0)
  } finally {
    await page.close()
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  completeSitemapUrl,
  originFromHeaders,
  sitemapStreamHostname,
  withProtocol
} from './sitemapUrl.js'

test('originFromHeaders prefers x-forwarded-host over host', () => {
  assert.equal(
    originFromHeaders({
      host: '127.0.0.1:8001',
      'x-forwarded-host': 'www.laszczewski.pl'
    }),
    'https://www.laszczewski.pl'
  )
})

test('originFromHeaders uses Host when x-forwarded-host is missing', () => {
  assert.equal(
    originFromHeaders({ host: 'www.artisticleague.com' }),
    'https://www.artisticleague.com'
  )
  assert.equal(
    originFromHeaders({ Host: 'prerender.example' }),
    'https://prerender.example'
  )
})

test('originFromHeaders uses x-forwarded-proto when present', () => {
  assert.equal(
    originFromHeaders({
      host: 'www.laszczewski.pl',
      'x-forwarded-proto': 'https, http'
    }),
    'https://www.laszczewski.pl'
  )
})

test('originFromHeaders uses http for localhost and 127.0.0.1', () => {
  assert.equal(originFromHeaders({ host: 'localhost:8001' }), 'http://localhost:8001')
  assert.equal(originFromHeaders({ host: '127.0.0.1:8011' }), 'http://127.0.0.1:8011')
})

test('originFromHeaders falls back to baseHref then domain then example.com', () => {
  assert.equal(
    originFromHeaders({}, 'http://localhost:8001/'),
    'http://localhost:8001'
  )
  assert.equal(originFromHeaders({}, 'laszczewski.pl'), 'https://laszczewski.pl')
  assert.equal(originFromHeaders({}), 'https://example.com')
})

test('originFromHeaders does not use example.com when Host is present', () => {
  const origin = originFromHeaders({ host: '127.0.0.1:8001' })
  assert.equal(origin, 'http://127.0.0.1:8001')
  assert.equal(origin.includes('example.com'), false)
})

test('originFromHeaders ignores BASE_HREF', () => {
  const previous = process.env.BASE_HREF
  process.env.BASE_HREF = 'https://from-env.example'
  try {
    assert.equal(
      originFromHeaders({ host: 'www.laszczewski.pl' }),
      'https://www.laszczewski.pl'
    )
  } finally {
    if (previous === undefined) delete process.env.BASE_HREF
    else process.env.BASE_HREF = previous
  }
})

test('completeSitemapUrl fills only missing parts', () => {
  const origin = 'https://www.laszczewski.pl'
  assert.equal(completeSitemapUrl('https://inna/x', origin), 'https://inna/x')
  assert.equal(completeSitemapUrl('/kontakt', origin), 'https://www.laszczewski.pl/kontakt')
  assert.equal(completeSitemapUrl('//cdn.example/x', origin), 'https://cdn.example/x')
  assert.equal(
    completeSitemapUrl('/kontakt?ref=1#form', origin),
    'https://www.laszczewski.pl/kontakt?ref=1#form'
  )
})

test('withProtocol adds protocol from the default origin', () => {
  assert.equal(
    withProtocol('www.laszczewski.pl', 'http://127.0.0.1:8001'),
    'http://www.laszczewski.pl'
  )
  assert.equal(
    withProtocol('https://www.laszczewski.pl/', 'http://127.0.0.1:8001'),
    'https://www.laszczewski.pl'
  )
})

test('buffered ctx.origin wins for every collected href', () => {
  const defaultOrigin = originFromHeaders({ host: '127.0.0.1:8001' })
  const ctx = { origin: defaultOrigin }
  const hrefs = ['/kontakt', '/portfolio']
  ctx.origin = 'https://www.laszczewski.pl'
  const origin = withProtocol(ctx.origin, defaultOrigin)
  assert.deepEqual(
    hrefs.map(href => completeSitemapUrl(href, origin)),
    [
      'https://www.laszczewski.pl/kontakt',
      'https://www.laszczewski.pl/portfolio'
    ]
  )
})

test('sitemapStreamHostname appends a trailing slash', () => {
  assert.equal(
    sitemapStreamHostname('https://www.laszczewski.pl'),
    'https://www.laszczewski.pl/'
  )
})

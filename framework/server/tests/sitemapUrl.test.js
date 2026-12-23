import test from 'node:test'
import assert from 'node:assert/strict'
import {
  completeSitemapUrl,
  originFromHeaders,
  sitemapStreamHostname
} from '../lib/sitemapUrl.js'

test('sitemap hostname comes from request Host, not BASE_HREF', () => {
  const previous = process.env.BASE_HREF
  process.env.BASE_HREF = 'https://from-env.example'
  try {
    const origin = originFromHeaders({ host: 'www.laszczewski.pl' }, 'example.com')
    assert.equal(origin, 'https://www.laszczewski.pl')
    assert.equal(sitemapStreamHostname(origin), 'https://www.laszczewski.pl/')
    assert.equal(origin.includes('from-env.example'), false)
    assert.equal(origin.includes('example.com'), false)
  } finally {
    if (previous === undefined) delete process.env.BASE_HREF
    else process.env.BASE_HREF = previous
  }
})

test('write completes a relative url and leaves an absolute url', () => {
  const origin = originFromHeaders({ host: 'www.artisticleague.com' })
  function write(routeInfo) {
    const item = typeof routeInfo === 'string' ? { url: routeInfo } : { ...routeInfo }
    item.url = completeSitemapUrl(item.url, origin)
    return item
  }
  assert.equal(write({ url: '/legal/privacy-policy' }).url, 'https://www.artisticleague.com/legal/privacy-policy')
  assert.equal(write({ url: 'https://inna/x' }).url, 'https://inna/x')
})

test('prerender Host header is read in original case', () => {
  assert.equal(
    originFromHeaders({ Host: 'laszczewski.pl' }),
    'https://laszczewski.pl'
  )
})

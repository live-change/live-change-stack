// Keep in sync with @live-change/frontend-base/sitemapUrl.js

export function headerValue(value) {
  const raw = Array.isArray(value) ? value[0] : value
  return String(raw || '').split(',')[0].trim()
}

export function originFromHeaders(headers = {}, fallbackDomain) {
  const host = headerValue(headers['x-forwarded-host'] || headers['host'] || headers['Host'])
  if (host) {
    const hostname = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase()
    const forwardedProto = headerValue(headers['x-forwarded-proto'])
    const proto = forwardedProto
      || ((hostname === 'localhost' || hostname === '127.0.0.1') ? 'http' : 'https')
    return `${proto}://${host}`
  }
  if (fallbackDomain) {
    const raw = String(fallbackDomain).trim()
    if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, '')
    return `https://${raw}`
  }
  return 'https://example.com'
}

export function withProtocol(origin, fallbackOrigin) {
  if (!origin) return fallbackOrigin || ''
  const value = String(origin).trim()
  if (!value) return fallbackOrigin || ''
  if (/^https?:\/\//i.test(value)) return value.replace(/\/+$/, '')
  const protoMatch = String(fallbackOrigin || '').match(/^(https?):/i)
  const proto = protoMatch ? protoMatch[1] : 'https'
  return `${proto}://${value.replace(/^\/\//, '')}`.replace(/\/+$/, '')
}

export function completeSitemapUrl(url, origin) {
  if (url == null || url === '') {
    return origin ? withProtocol(origin) + '/' : ''
  }
  const base = withProtocol(origin)
  if (!base) return String(url)
  try {
    return new URL(String(url), base.endsWith('/') ? base : base + '/').href
  } catch {
    return String(url)
  }
}

export function sitemapStreamHostname(origin) {
  const base = withProtocol(origin) || 'https://example.com'
  return base.endsWith('/') ? base : base + '/'
}

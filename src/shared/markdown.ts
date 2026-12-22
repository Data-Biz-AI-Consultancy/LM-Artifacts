const ENTITY: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity[0] === '#') {
      const code = entity[1] === 'x' || entity[1] === 'X' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    return ENTITY[entity] ?? match
  })
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ''))
}

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  return decodeEntities(match?.[2] ?? match?.[3] ?? match?.[4] ?? '')
}

function fence(code: string): string {
  const text = decodeEntities(code.replace(/^\n+|\n+$/g, ''))
  return `\n\n\`\`\`\n${text}\n\`\`\`\n\n`
}

export function htmlToMarkdown(html: string): string {
  let source = html.replace(/\r\n/g, '\n')
  source = source.replace(/<!--[\s\S]*?-->/g, '')
  source = source.replace(/<script[\s\S]*?<\/script>/gi, '')
  source = source.replace(/<style[\s\S]*?<\/style>/gi, '')
  source = source.replace(/<head[\s\S]*?<\/head>/gi, '')

  source = source.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_match, inner: string) => fence(stripTags(inner)))
  source = source.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_match, inner: string) => `\`${stripTags(inner)}\``)

  source = source.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_match, level: string, inner: string) => {
    return `\n\n${'#'.repeat(Number(level))} ${stripTags(inner).trim()}\n\n`
  })
  source = source.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_match, inner: string) => {
    const text = htmlToMarkdown(inner).trim()
    return `\n\n${text
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n')}\n\n`
  })
  source = source.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_match, _tag: string, inner: string) => `**${stripTags(inner)}**`)
  source = source.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_match, _tag: string, inner: string) => `*${stripTags(inner)}*`)
  source = source.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_match, attrs: string, inner: string) => {
    const href = attr(attrs, 'href')
    const label = stripTags(inner).trim() || href
    return href ? `[${label}](${href})` : label
  })
  source = source.replace(/<img\b([^>]*)\/?>/gi, (_match, attrs: string) => {
    const src = attr(attrs, 'src')
    const alt = attr(attrs, 'alt')
    return src ? `![${alt}](${src})` : ''
  })
  source = source.replace(/<br\s*\/?>/gi, '  \n')
  source = source.replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
  source = source.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_match, inner: string) => `\n- ${stripTags(inner).trim()}`)
  source = source.replace(/<\/(ul|ol)>/gi, '\n\n')
  source = source.replace(/<\/(p|div|section|article|header|footer|main|tr)>/gi, '\n\n')
  source = source.replace(/<\/t[dh]>/gi, ' | ')
  source = source.replace(/<[^>]+>/g, '')
  source = decodeEntities(source)
  source = source.replace(/[ \t]+\n/g, '\n')
  source = source.replace(/\n{3,}/g, '\n\n')
  return `${source.trim()}\n`
}

export function markdownFilename(title: string | null | undefined): string {
  const base = (title || 'artifact')
    .trim()
    .replace(/[^\w.\- ]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 80)
  return `${base || 'artifact'}.md`
}

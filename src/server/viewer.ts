export function shareViewerHtml(opts: { title: string; rawUrl: string }): string {
  const title = escapeHtml(opts.title)
  const src = escapeHtml(opts.rawUrl)
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      html, body { margin: 0; height: 100%; background: #0f1419; color: #e8eef7; font-family: sans-serif; }
      header { padding: 12px 16px; border-bottom: 1px solid #243041; }
      iframe { border: 0; width: 100%; height: calc(100% - 49px); background: #fff; }
    </style>
  </head>
  <body>
    <header>${title}</header>
    <iframe
      title="${title}"
      src="${src}"
      sandbox="allow-scripts allow-forms allow-modals allow-popups"
      referrerpolicy="no-referrer"
    ></iframe>
  </body>
</html>`
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

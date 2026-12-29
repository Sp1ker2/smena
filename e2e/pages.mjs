// Serves the browser version the way GitHub Pages does: under /smena/, with 404.html for unknown addresses.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const root = new URL('../web/dist/page/browser/', import.meta.url).pathname
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/frame') return res.writeHead(200, { 'Content-Type': types['.html'] }).end('<iframe src="/smena/" style="width:100%;height:760px;border:0"></iframe>')
  const name = path.startsWith('/smena/') ? normalize(path.slice('/smena'.length)) : ''
  try {
    const file = join(root, name.endsWith('/') ? `${name}index.html` : name)
    const data = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Content-Length': data.length }).end(data)
  } catch {
    res.writeHead(404, { 'Content-Type': types['.html'] }).end(name ? await readFile(join(root, '404.html')) : 'nothing here')
  }
}).listen(Number(process.env.PORT ?? 8212), '127.0.0.1')

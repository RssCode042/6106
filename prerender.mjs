import puppeteer from 'puppeteer';
import http from 'http';
import fs from 'fs';
import path from 'path';

const distPath = path.join(process.cwd(), 'dist');
// Keep the unrendered app shell for fallback requests while generating routes.
const appShell = fs.readFileSync(path.join(distPath, 'index.html'));

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

const server = http.createServer((req, res) => {
  // Strip query parameters
  const urlPath = req.url.split('?')[0];
  const isAssetRequest = path.extname(urlPath) !== '';

  if (!isAssetRequest) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(appShell, 'utf-8');
    return;
  }

  let filePath = isAssetRequest
    ? path.join(distPath, urlPath)
    : path.join(distPath, 'index.html');
  
  // If file doesn't exist, fallback to index.html (SPA behavior)
  if (!fs.existsSync(filePath)) {
    filePath = path.join(distPath, 'index.html');
  } else {
    // If it's a directory, serve index.html inside it
    if (fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
  }

  const extname = String(path.extname(filePath)).toLowerCase();
  const contentType = MIME_TYPES[extname] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      // Final fallback to root index.html
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(appShell, 'utf-8');
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

server.listen(0, async () => {
  const port = server.address().port;
  console.log(`Server started on port ${port} for prerendering...`);
  
  try {
    const browser = await puppeteer.launch({
      headless: "new",
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    // The main routes to prerender
    const routes = ['/', '/application', '/services', '/contact', '/download-app', '/privacy', '/terms'];
    
    for (const route of routes) {
      console.log(`Prerendering ${route}...`);
      const page = await browser.newPage();
      
      // Navigate and wait until network is mostly idle
      await page.goto(`http://localhost:${port}${route}`, { waitUntil: 'networkidle0' });
      
      // Wait extra time for React Suspense/lazy loading to complete
      await new Promise(resolve => setTimeout(resolve, 2500));
      
      let html = await page.content();

      // Puppeteer adds localhost preload URLs for lazy chunks; they are invalid after deployment.
      html = html.replace(/<link[^>]+rel="modulepreload"[^>]+href="http:\/\/localhost:[^"]+"[^>]*>\s*/gi, '');

      // Keep the document title before third-party scripts in the head.
      const headMatch = html.match(/<head>[\s\S]*?<\/head>/i);
      const titleMatch = headMatch?.[0].match(/<title(?:\s[^>]*)?>[\s\S]*?<\/title>/i);
      if (headMatch && titleMatch) {
        const headWithoutTitle = headMatch[0].replace(titleMatch[0], '');
        const firstScriptIndex = headWithoutTitle.search(/<script\b/i);
        const titlePosition = firstScriptIndex >= 0 ? firstScriptIndex : headWithoutTitle.length;
        const reorderedHead = `${headWithoutTitle.slice(0, titlePosition)}${titleMatch[0]}${headWithoutTitle.slice(titlePosition)}`;
        html = html.replace(headMatch[0], reorderedHead);
      }
      
      // Define path for the output HTML file
      let dir = distPath;
      if (route !== '/') {
        dir = path.join(distPath, route);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      }
      
      fs.writeFileSync(path.join(dir, 'index.html'), html);
      console.log(`Saved ${route}`);
      
      await page.close();
    }
    
    await browser.close();

    console.log('Prerendering completed successfully.');

    // Fix sitemap.xml: ensure all non-root URLs have trailing slashes
    // The vite-plugin-sitemap strips trailing slashes via path.parse()/join(),
    // but IIS serves prerendered directories with trailing slashes, causing 301s.
    const sitemapPath = path.join(distPath, 'sitemap.xml');
    if (fs.existsSync(sitemapPath)) {
      let sitemap = fs.readFileSync(sitemapPath, 'utf-8');
      // Add trailing slash to <loc> URLs that don't already have one (skip root "/")
      sitemap = sitemap.replace(
        /<loc>(https?:\/\/[^<]+?)(?<!\/)(?=<\/loc>)/g,
        (match, url) => {
          // Don't double-slash the root URL (already ends with /)
          const urlObj = new URL(url);
          if (urlObj.pathname === '/') return match;
          return `<loc>${url}/`;
        }
      );
      fs.writeFileSync(sitemapPath, sitemap);
      console.log('Sitemap fixed: trailing slashes added to all page URLs.');
    }
  } catch (error) {
    console.error('Prerendering failed:', error);
    process.exit(1);
  } finally {
    server.close();
  }
});

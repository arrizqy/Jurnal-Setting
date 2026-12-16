import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  enhanceWithGeminiIfAvailable,
  extractFromDocxBuffer,
  extractTextFromPdfBuffer,
  structureManuscriptDeterministically,
} from './server/documentParser.ts';
import { generateManuscriptDocx } from './server/docxExporter.ts';
import { attachCollaborationWebSocket } from './server/collabServer.ts';
import type { FormattingStyle, ManuscriptDocument } from './src/types/manuscript.ts';

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '25mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max upload
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'File tidak ditemukan. Unggah file .pdf atau .docx.' });
    }

    const ext = path.extname(file.originalname).toLowerCase();
    const useSmartAi = req.body?.useSmartAi === 'true';
    const isPdfMagic = file.buffer.subarray(0, 5).toString('latin1') === '%PDF-';

    let rawText = '';
    let tables = [] as ReturnType<typeof structureManuscriptDeterministically>['tables'];

    if (ext === '.pdf' || (!ext && isPdfMagic)) {
      rawText = await extractTextFromPdfBuffer(file.buffer);
    } else if (ext === '.docx' || ext === '.doc' || ext === '.rtf' || ext === '.docm') {
      const docxData = await extractFromDocxBuffer(file.buffer, ext);
      rawText = docxData.text;
      tables = docxData.tables;
    } else {
      return res.status(400).json({ error: 'Format file tidak didukung. Gunakan file PDF (.pdf) atau Word (.docx / .doc / .rtf).' });
    }

    if (!rawText.trim()) {
      return res.status(422).json({ error: 'Teks tidak dapat diekstrak dari dokumen ini.' });
    }

    let structured = structureManuscriptDeterministically(rawText, file.originalname, tables);
    if (useSmartAi) {
      structured = await enhanceWithGeminiIfAvailable(rawText, structured);
    }

    return res.json({
      document: structured,
      stats: {
        characters: rawText.length,
        sections: structured.sections.length,
        references: structured.references.length,
        tables: structured.tables.length,
      },
    });
  } catch (err) {
    console.error('Upload parsing error:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal memproses file dokumen.',
    });
  }
});

app.post('/api/parse-sample-pdf', async (_req, res) => {
  try {
    const baseDir = path.resolve(process.cwd(), 'public/assets/aistudio');
    const targetPath = path.resolve(baseDir, '76659-286918-1-PB_d1985bc0.pdf');
    if (!targetPath.startsWith(baseDir + path.sep) || !fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'File PDF acuan JGI tidak ditemukan.' });
    }
    const buffer = fs.readFileSync(targetPath);
    const rawText = await extractTextFromPdfBuffer(buffer);
    const structured = structureManuscriptDeterministically(rawText, '76659-286918-1-PB_d1985bc0.pdf');
    return res.json({
      document: structured,
      rawExcerpt: rawText.slice(0, 1200),
      stats: {
        characters: rawText.length,
        sections: structured.sections.length,
        references: structured.references.length,
      },
    });
  } catch (err) {
    console.error('Sample PDF parse error:', err);
    return res.status(500).json({ error: 'Gagal mengekstrak PDF acuan.' });
  }
});

app.post('/api/export-docx', async (req, res) => {
  try {
    const { document, style } = req.body as { document?: ManuscriptDocument; style?: FormattingStyle };
    if (!document || !document.title) {
      return res.status(400).json({ error: 'Data naskah tidak valid untuk diekspor.' });
    }

    const validStyles: FormattingStyle[] = ['jgi-submission', 'jgi-published', 'apa7', 'ieee'];
    const targetStyle: FormattingStyle = validStyles.includes(style as FormattingStyle) ? (style as FormattingStyle) : 'jgi-submission';

    const buffer = await generateManuscriptDocx(document, targetStyle);
    const safeSlug = document.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'manuscript';

    const filename = `${safeSlug}-${targetStyle}.docx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  } catch (err) {
    console.error('DOCX export error:', err);
    return res.status(500).json({ error: 'Gagal menghasilkan file Word (.docx).' });
  }
});

// Ensure Multer / Express body-parser errors always return JSON instead of HTML
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!err) return next();
  if (req.path.startsWith('/api/')) {
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Ukuran file melebihi batas maksimal 20 MB.'
          : `Gagal mengunggah file: ${err.message}`;
      return res.status(400).json({ error: msg });
    }
    const status = typeof (err as { status?: number }).status === 'number' ? (err as { status: number }).status : 500;
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server.';
    return res.status(status).json({ error: message });
  }
  return next(err);
});

async function startServer() {
  const server = http.createServer(app);
  attachCollaborationWebSocket(server);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-hmr-websocket-connect',
          transform(code, id) {
            if (id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')) {
              return {
                code: code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR disabled: skip WebSocket connection */'
                ),
                map: null,
              };
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ScholarForm Studio listening on http://localhost:${PORT}`);
  });
}

startServer();

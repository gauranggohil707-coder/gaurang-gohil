import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import {
  BUNDLED_DATASET_PATH,
  ensureUserHasDataset,
  ingestDatasetForUser,
  listUserDatasets,
  setActiveDataset,
} from '../db/database';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    if (lower.endsWith('.csv') || lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV and Excel (.xlsx, .xls) files are supported.'));
    }
  },
});

router.get('/', (req, res) => {
  try {
    const userId = req.user!.uid;
    const { meta } = ensureUserHasDataset(userId);
    const history = listUserDatasets(userId);
    res.json({ activeDataset: meta, datasets: history });
  } catch (err) {
    console.error('GET /api/datasets error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load datasets.' });
  }
});

router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const userId = req.user!.uid;
    if (!req.file) {
      res.status(400).json({ error: 'Please select a CSV or Excel (.xlsx) file to upload.' });
      return;
    }

    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._\-\s]/g, '_').slice(0, 180);
    if (safeName.toLowerCase().endsWith('.xls')) {
      res.status(400).json({
        error: 'Legacy binary .xls files are not supported. Please save as .xlsx or .csv and re-upload.',
      });
      return;
    }
    const { meta } = await ingestDatasetForUser(userId, req.file.buffer, safeName, {
      reuseSavedModelIfMatching: false,
    });
    const datasets = listUserDatasets(userId);
    res.json({ activeDataset: meta, datasets });
  } catch (err) {
    console.error('POST /api/datasets/upload error:', err);
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to process uploaded dataset.',
    });
  }
});

router.post('/retrain-default', async (req, res) => {
  try {
    const userId = req.user!.uid;
    if (!fs.existsSync(BUNDLED_DATASET_PATH)) {
      res.status(404).json({ error: 'Uploaded baseline dataset file not found.' });
      return;
    }
    const buf = fs.readFileSync(BUNDLED_DATASET_PATH);
    const { meta } = await ingestDatasetForUser(userId, buf, 'dataset__1__3409441a.csv', {
      reuseSavedModelIfMatching: false,
    });
    const datasets = listUserDatasets(userId);
    res.json({ activeDataset: meta, datasets });
  } catch (err) {
    console.error('POST /api/datasets/retrain-default error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Retraining failed.' });
  }
});

router.post('/:datasetId/activate', (req, res) => {
  try {
    const userId = req.user!.uid;
    const { datasetId } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(datasetId)) {
      res.status(400).json({ error: 'Invalid dataset ID.' });
      return;
    }
    const active = setActiveDataset(userId, datasetId);
    if (!active) {
      res.status(404).json({ error: 'Dataset not found in your workspace.' });
      return;
    }
    const datasets = listUserDatasets(userId);
    res.json({ activeDataset: active, datasets });
  } catch (err) {
    console.error('POST /api/datasets/activate error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to switch dataset.' });
  }
});

export default router;

import fs from 'node:fs';
import path from 'node:path';
import { inspectAndCleanDataset, parseUploadedDatasetBuffer } from './preprocessing';
import { DEFAULT_MODEL_PATH, trainAndCompareModels } from './train';

const datasetPath = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'dataset__1__3409441a.csv'
);

if (!fs.existsSync(datasetPath)) {
  console.error('Dataset not found at', datasetPath);
  process.exit(1);
}

async function main() {
  console.log('Reading uploaded dataset:', datasetPath);
  const buffer = fs.readFileSync(datasetPath);
  const parsed = await parseUploadedDatasetBuffer(buffer, 'dataset__1__3409441a.csv');
  const { invoices, summary } = inspectAndCleanDataset(
    parsed.headers,
    parsed.rows,
    'dataset__1__3409441a.csv'
  );

  console.log(
    `Cleaned ${summary.cleanedRowCount}/${summary.rawRowCount} rows (${summary.duplicatesRemoved} duplicates removed, ${summary.closedInvoiceCount} closed, ${summary.openInvoiceCount} open).`
  );

  const artifact = trainAndCompareModels(invoices, 'dataset__1__3409441a.csv', DEFAULT_MODEL_PATH);
  console.log('Model Comparison Results:');
  for (const e of artifact.evaluations) {
    console.log(
      `  ${e.isBest ? '[BEST]' : '      '} ${e.modelName}: Acc=${(e.accuracy * 100).toFixed(2)}% Prec=${(e.precision * 100).toFixed(2)}% Rec=${(e.recall * 100).toFixed(2)}% F1=${(e.f1 * 100).toFixed(2)}% ROC-AUC=${(e.rocAuc * 100).toFixed(2)}% (${e.trainingTimeMs}ms)`
    );
  }
  console.log('Saved best model artifact to:', DEFAULT_MODEL_PATH);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

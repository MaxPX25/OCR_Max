const machineRail = document.querySelector('.rail-machine');
const documentRail = document.querySelector('.rail-doc');
const analysisRail = document.querySelector('.rail-analysis');

const ocrProgress = document.createElement('p');
ocrProgress.textContent = '';

const ocrConfidence = document.createElement('div');
ocrConfidence.textContent = '';

const ocrText = document.createElement('textarea');
ocrText.style.width = '100%';
ocrText.style.height = 'calc(100vh - 140px)';
ocrText.style.boxSizing = 'border-box';
ocrText.style.resize = 'none';
ocrText.style.background = '#fff';
ocrText.style.color = '#000';
ocrText.style.padding = '10px';
ocrText.style.marginTop = '10px';
ocrText.placeholder = 'Texte OCR';

const downloadButton = document.createElement('button');
downloadButton.type = 'button';
downloadButton.textContent = 'Télécharger le texte (.txt)';
downloadButton.style.width = '100%';
downloadButton.style.marginTop = '10px';
downloadButton.style.padding = '8px';
downloadButton.disabled = true;
analysisRail.append(ocrProgress, ocrConfidence, ocrText, downloadButton);

let currentPdfName = '';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';

let worker;

async function initTesseract(language) {
  worker = await Tesseract.createWorker(language);
  await worker.setParameters({ tessedit_pageseg_mode: '3' });
}

const languageLabel = document.createElement('label');
languageLabel.textContent = 'Langue';

const languageSelect = document.createElement('select');
[
  ['fra', 'Français'],
  ['eng', 'Anglais'],
  ['fra+eng', 'Les deux']
].forEach(([value, text]) => {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = text;
  languageSelect.appendChild(option);
});

languageLabel.style.width = '100%';
languageLabel.style.marginTop = '10px';
languageSelect.style.width = '100%';
languageLabel.appendChild(languageSelect);

let workerReady = initTesseract(languageSelect.value);

languageSelect.addEventListener('change', async () => {
  await workerReady;
  await worker.terminate();
  workerReady = initTesseract(languageSelect.value);
});

const fileInput = document.createElement('input');
fileInput.type = 'file';
fileInput.accept = '.pdf,.png,.jpg,.jpeg,.webp,.bmp,application/pdf,image/png,image/jpeg,image/webp,image/bmp';
fileInput.hidden = true;

const selectButton = document.createElement('button');
selectButton.type = 'button';
selectButton.textContent = 'Choisir un fichier';

const dropZone = document.createElement('div');
dropZone.textContent = 'Glisser-déposer un PDF ou une image ici';

const fileName = document.createElement('p');
fileName.textContent = 'Aucun fichier sélectionné';

const controlsStyle = {
  width: '100%',
  boxSizing: 'border-box',
  marginTop: '10px'
};

Object.assign(selectButton.style, controlsStyle, {
  padding: '10px',
  cursor: 'pointer'
});

Object.assign(dropZone.style, controlsStyle, {
  minHeight: '90px',
  padding: '15px',
  border: '2px dashed #888',
  borderRadius: '4px',
  textAlign: 'center',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center'
});

Object.assign(fileName.style, {
  width: '100%',
  marginTop: '10px',
  overflowWrap: 'anywhere'
});

function isPdf(file) {
  return file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
}

function isAcceptedImage(file) {
  return file && (
    ['image/png', 'image/jpeg', 'image/webp', 'image/bmp'].includes(file.type) ||
    /\.(png|jpe?g|webp|bmp)$/i.test(file.name)
  );
}

function processFile(file) {
  if (isPdf(file)) {
    renderPdf(file);
  } else if (isAcceptedImage(file)) {
    renderImage(file);
  } else {
    fileName.textContent = 'Veuillez sélectionner un PDF, PNG, JPG/JPEG, WEBP ou BMP.';
    ocrProgress.textContent = 'Erreur : format non accepté.';
    ocrText.value = '';
    ocrConfidence.textContent = '';
    downloadButton.disabled = true;
  }
}

async function renderImage(file) {
  fileName.textContent = file.name;
  currentPdfName = file.name;

  documentRail.querySelectorAll('canvas').forEach(canvas => canvas.remove());
  ocrText.value = '';
  downloadButton.disabled = true;
  ocrProgress.textContent = '';
  ocrConfidence.textContent = '';

  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const scale = bitmap.width < 1500 ? 2000 / bitmap.width : 1;

    canvas.width = bitmap.width < 1500 ? 2000 : bitmap.width;
    canvas.height = Math.round(bitmap.height * scale);
    canvas.style.display = 'block';
    canvas.style.margin = '0 auto 15px';
    canvas.style.maxWidth = '100%';
    documentRail.appendChild(canvas);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    await runImageOcr();
  } catch (error) {
    console.error(error);
    fileName.textContent = `${file.name} — image illisible`;
    ocrProgress.textContent = 'Erreur : impossible de lire cette image.';
  }
}

async function runImageOcr() {
  await workerReady;
  const canvases = documentRail.querySelectorAll('canvas');
  const pageCount = canvases.length;

  ocrText.value = '';
  ocrConfidence.textContent = '';

  for (let index = 0; index < canvases.length; index++) {
    ocrProgress.textContent = `Page ${index + 1} sur ${pageCount}`;
    const result = await recognizeCanvas(canvases[index]);
    ocrConfidence.append(document.createTextNode(
      `Page ${index + 1} : confiance ${result.data.confidence.toFixed(1)}%`
    ));
    ocrText.value += result.data.text;

    if (index < canvases.length - 1) {
      ocrConfidence.appendChild(document.createElement('br'));
      ocrText.value += '\n\n';
    }
  }

  ocrProgress.textContent = `OCR terminé — Page ${pageCount} sur ${pageCount}`;
  downloadButton.disabled = pageCount === 0;
}

async function renderPdf(file) {
  if (!isPdf(file)) {
    fileName.textContent = 'Veuillez sélectionner un PDF, PNG, JPG/JPEG, WEBP ou BMP.';
    ocrProgress.textContent = 'Erreur : format non accepté.';
    ocrText.value = '';
    ocrConfidence.textContent = '';
    downloadButton.disabled = true;
    documentRail.querySelectorAll('canvas').forEach(canvas => canvas.remove());
    return;
  }

  fileName.textContent = file.name;
  currentPdfName = file.name;

  documentRail.querySelectorAll('canvas').forEach(canvas => canvas.remove());
  ocrText.value = '';
  downloadButton.disabled = true;
  ocrProgress.textContent = '';
  ocrConfidence.textContent = '';

  let pdf;
  try {
    const fileData = await file.arrayBuffer();
    pdf = await pdfjsLib.getDocument({ data: fileData, isEvalSupported: false }).promise;
  } catch (error) {
    console.error(error);
    fileName.textContent = `${file.name} — PDF illisible`;
    ocrProgress.textContent = 'Erreur : impossible de lire ce PDF.';
    ocrText.value = '';
    ocrConfidence.textContent = '';
    downloadButton.disabled = true;
    documentRail.querySelectorAll('canvas').forEach(canvas => canvas.remove());
    return;
  }

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    try {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 3 });
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.display = 'block';
      canvas.style.margin = '0 auto 15px';
      canvas.style.maxWidth = '100%';
      documentRail.appendChild(canvas);

      await page.render({
        canvasContext: context,
        viewport: viewport
      }).promise;
    } catch (error) {
      console.error(error);
      ocrProgress.textContent = 'Erreur : impossible de lire ce PDF.';
      fileName.textContent = `${file.name} — PDF illisible`;
      return;
    }
  }

  await runOcr(pdf);
}

async function runOcr(pdf) {
  await workerReady;
  const canvases = documentRail.querySelectorAll('canvas');
  const pageCount = canvases.length;

  for (let index = 0; index < canvases.length; index++) {
    ocrProgress.textContent = `Page ${index + 1} sur ${pageCount}`;
    const page = await pdf.getPage(index + 1);
    const textContent = await page.getTextContent();
    let pageText = '';

    for (const item of textContent.items) {
      if (typeof item.str !== 'string') continue;
      pageText += item.str;
      if (item.hasEOL) {
        pageText += '\n';
      } else {
        pageText += ' ';
      }
    }

    pageText = pageText.trim();

    if (pageText) {
      ocrConfidence.append(document.createTextNode(
        `Page ${index + 1} : texte PDF`
      ));
    } else {
      const result = await recognizeCanvas(canvases[index]);
      const confidence = result.data.confidence;
      pageText = result.data.text;
      ocrConfidence.append(document.createTextNode(
        `Page ${index + 1} : confiance ${confidence.toFixed(1)}%`
      ));
    }

    if (index > 0) {
      ocrText.value += '\n\n';
    }
    ocrText.value += pageText;

    if (index < canvases.length - 1) {
      ocrConfidence.appendChild(document.createElement('br'));
    }
  }

  ocrProgress.textContent = `OCR terminé — Page ${pageCount} sur ${pageCount}`;
  downloadButton.disabled = pageCount === 0;
}

async function recognizeCanvas(canvas) {
  await workerReady;
  return Pretraitement.reconnaitre(worker, canvas);
}

downloadButton.addEventListener('click', () => {
  const blob = new Blob([ocrText.value], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const baseName = currentPdfName.replace(/\.(pdf|png|jpe?g|webp|bmp)$/i, '') || 'texte-ocr';

  link.href = url;
  link.download = `${baseName}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});

selectButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => processFile(fileInput.files[0]));

['dragenter', 'dragover'].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.style.borderColor = '#0f0';
  });
});

['dragleave', 'drop'].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.style.borderColor = '#888';
  });
});

dropZone.addEventListener('drop', event => {
  processFile(event.dataTransfer.files[0]);
});

machineRail.append(selectButton, fileInput, dropZone, fileName, languageLabel);

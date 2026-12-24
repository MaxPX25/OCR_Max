// Prétraitement OCR : travaille toujours sur une copie, l'aperçu n'est jamais modifié.
(function () {
  function nouveauCanvas(largeur, hauteur) {
    const c = document.createElement('canvas');
    c.width = largeur;
    c.height = hauteur;
    return c;
  }

  // Niveaux de gris + correction des ombres et du fond + étirement du contraste
  function ameliorer(source) {
    const w = source.width, h = source.height;
    const sortie = nouveauCanvas(w, h);
    const ctx = sortie.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0);
    const image = ctx.getImageData(0, 0, w, h);
    const d = image.data;

    const gris = new Uint8Array(w * h);
    for (let i = 0; i < gris.length; i++) {
      gris[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    }

    // Couleur du papier par blocs (valeur au 90e centile), puis lissage
    const bloc = Math.max(16, Math.round(Math.max(w, h) / 80));
    const nx = Math.ceil(w / bloc), ny = Math.ceil(h / bloc);
    const brut = new Float32Array(nx * ny);
    for (let by = 0; by < ny; by++) {
      for (let bx = 0; bx < nx; bx++) {
        const histo = new Uint32Array(256);
        let total = 0;
        for (let y = by * bloc; y < Math.min(h, (by + 1) * bloc); y += 2) {
          for (let x = bx * bloc; x < Math.min(w, (bx + 1) * bloc); x += 2) {
            histo[gris[y * w + x]]++;
            total++;
          }
        }
        let v = 255, cumul = 0;
        while (v > 0 && (cumul += histo[v]) < total * 0.1) v--;
        brut[by * nx + bx] = v;
      }
    }
    const fond = new Float32Array(nx * ny);
    for (let by = 0; by < ny; by++) {
      for (let bx = 0; bx < nx; bx++) {
        let somme = 0, n = 0;
        for (let j = Math.max(0, by - 1); j <= Math.min(ny - 1, by + 1); j++) {
          for (let i = Math.max(0, bx - 1); i <= Math.min(nx - 1, bx + 1); i++) {
            somme += brut[j * nx + i];
            n++;
          }
        }
        fond[by * nx + bx] = Math.max(40, somme / n);
      }
    }

    // Division par le fond interpolé
    const histo = new Uint32Array(256);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(ny - 1, Math.max(0, y / bloc - 0.5));
      const y0 = Math.floor(fy), y1 = Math.min(ny - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.min(nx - 1, Math.max(0, x / bloc - 0.5));
        const x0 = Math.floor(fx), x1 = Math.min(nx - 1, x0 + 1), tx = fx - x0;
        const f = (fond[y0 * nx + x0] * (1 - tx) + fond[y0 * nx + x1] * tx) * (1 - ty)
                + (fond[y1 * nx + x0] * (1 - tx) + fond[y1 * nx + x1] * tx) * ty;
        const v = Math.min(255, Math.round(gris[y * w + x] * 255 / f));
        gris[y * w + x] = v;
        histo[v]++;
      }
    }

    // Point noir : 1er centile (au moins 40 niveaux d'écart avec le blanc)
    let noir = 0, cumul = 0;
    while (noir < 195 && (cumul += histo[noir]) < w * h * 0.01) noir++;
    const blanc = 235;
    for (let i = 0; i < gris.length; i++) {
      const v = Math.max(0, Math.min(255, (gris[i] - noir) * 255 / (blanc - noir)));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
      d[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return sortie;
  }

  // Angle d'inclinaison (degrés) par profil de projection, entre -20 et +20
  function mesurerInclinaison(canvas) {
    const echelle = Math.min(1, 1000 / Math.max(canvas.width, canvas.height));
    const w = Math.round(canvas.width * echelle), h = Math.round(canvas.height * echelle);
    const petit = nouveauCanvas(w, h);
    const ctx = petit.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const points = [];
    for (let y = Math.round(h * 0.03); y < h * 0.97; y++) {
      for (let x = Math.round(w * 0.03); x < w * 0.97; x++) {
        if (d[(y * w + x) * 4] < 150) points.push(x, y);
      }
    }
    if (points.length < 400) return 0;

    const score = angle => {
      const r = angle * Math.PI / 180, s = Math.sin(r), c = Math.cos(r);
      const lignes = new Float64Array(2 * (w + h));
      for (let i = 0; i < points.length; i += 2) {
        lignes[Math.round(points[i + 1] * c - points[i] * s) + w]++;
      }
      let total = 0;
      for (let i = 0; i < lignes.length; i++) total += lignes[i] * lignes[i];
      return total;
    };

    let meilleur = 0, max = score(0);
    for (let a = -20; a <= 20; a += 1) {
      const v = score(a);
      if (v > max) { max = v; meilleur = a; }
    }
    const centre = meilleur;
    for (let a = centre - 0.9; a <= centre + 0.9; a += 0.1) {
      const v = score(a);
      if (v > max) { max = v; meilleur = a; }
    }
    return meilleur;
  }

  function redresser(canvas, angle) {
    const r = -angle * Math.PI / 180;
    const s = Math.abs(Math.sin(r)), c = Math.abs(Math.cos(r));
    const sortie = nouveauCanvas(
      Math.ceil(canvas.width * c + canvas.height * s),
      Math.ceil(canvas.width * s + canvas.height * c)
    );
    const ctx = sortie.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, sortie.width, sortie.height);
    ctx.translate(sortie.width / 2, sortie.height / 2);
    ctx.rotate(r);
    ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    return sortie;
  }

  // Noir et blanc par seuil d'Otsu (dernier recours pour les textes très pâles)
  function binariser(canvas) {
    const sortie = nouveauCanvas(canvas.width, canvas.height);
    const ctx = sortie.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0);
    const image = ctx.getImageData(0, 0, sortie.width, sortie.height);
    const d = image.data;
    const histo = new Float64Array(256);
    for (let i = 0; i < d.length; i += 4) histo[d[i]]++;
    const n = d.length / 4;
    let somme = 0;
    for (let v = 0; v < 256; v++) somme += v * histo[v];
    let poids = 0, partiel = 0, max = 0, seuil = 128;
    for (let v = 0; v < 256; v++) {
      poids += histo[v];
      partiel += v * histo[v];
      if (!poids || poids === n) continue;
      const ecart = partiel / poids - (somme - partiel) / (n - poids);
      const variance = poids * (n - poids) * ecart * ecart;
      if (variance > max) { max = variance; seuil = v; }
    }
    for (let i = 0; i < d.length; i += 4) {
      const v = d[i] > seuil ? 255 : 0;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(image, 0, 0);
    return sortie;
  }

  // Confiance pondérée par la quantité de texte lu
  function noter(resultat) {
    const lettres = (resultat.data.text.match(/[\p{L}\p{N}]/gu) || []).length;
    return resultat.data.confidence * Math.sqrt(lettres);
  }

  async function reconnaitre(worker, canvas) {
    let meilleur = await worker.recognize(canvas);
    const propre = ameliorer(canvas);
    const angle = mesurerInclinaison(propre);
    const incline = Math.abs(angle) >= 0.5;
    if (!incline && meilleur.data.confidence >= 85) return meilleur;

    const corrige = incline ? redresser(propre, angle) : propre;
    const essai = async image => {
      const resultat = await worker.recognize(image);
      if (noter(resultat) > noter(meilleur)) meilleur = resultat;
    };
    await essai(corrige);
    if (meilleur.data.confidence < 80) await essai(binariser(corrige));
    return meilleur;
  }

  window.Pretraitement = { reconnaitre, ameliorer, mesurerInclinaison, redresser, binariser };
})();

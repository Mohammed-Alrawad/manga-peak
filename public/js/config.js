/*
 * config.js: what the scripts work with: limits, fonts, and where the engines in the browser come from.
 * Nothing secret belongs here. The settings of the server are in config.php.
 */
(function (MP) {
  'use strict';

  MP.CONFIG = {
    maxFiles: 40, // pages in one chapter
    maxImageMB: 10,
    maxPdfMB: 100,
    maxPixels: 120e6, // a small file can unpack into a picture that fills the memory
  };

  /** The font a translation is lettered in, and the weights that are needed of it. */
  MP.fontFor = (lang) => ({ ar: 'Cairo', ja: 'Noto Sans JP', ko: 'Noto Sans KR', zh: 'Noto Sans SC' }[lang] || 'Comic Neue');
  MP.FONTS = { Cairo: '700;900', 'Comic Neue': '700', 'Noto Sans JP': '700', 'Noto Sans KR': '700', 'Noto Sans SC': '700' };

  /** PDF.js, for chapters that come as a PDF file: an exact version with its fingerprint, on two mirrors. "legacy" is the build for browsers that are not the newest. */
  MP.LIBS = {
    pdfjs: { file: 'pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs', sri: 'sha384-8Nzt4NtLKsO5Ksqwrdc+JzLh0297H8590bi0lcBPKcMRxReio/DNZsRsiBMZydqe', ready: () => window.pdfjsLib },
    pdfworker: { file: 'pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs', sri: 'sha384-h2OX4gf3I6e1sZFfB/7wpAKzqaygzUba1e7GWT5x1gZqWrNDRIrSERQHlEFPSfu+', ready: () => window.pdfjsWorker },
  };
  MP.MIRRORS = ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/'];

  /**
   * Engines that read and translate inside the browser: no key, no server, and
   * pages never leave the device. js/models.js downloads each file once, checks
   * its fingerprint (SHA-256, base64) and keeps it for the next visit.
   *
   * Licenses: ONNX Runtime MIT. PP-OCR by PaddlePaddle, and its manga edition by
   * fumetodev, Apache-2.0. Bergamot and the Firefox translation models MPL-2.0.
   */
  const npm = (path, size, sha) => ({ urls: MP.MIRRORS.map((m) => m + path), size, sha });
  const hub = (repo, commit, file, size, sha) => ({
    urls: [`https://huggingface.co/${repo}/resolve/${commit}/${file}`, repo.startsWith('PaddlePaddle/') ? `https://www.modelscope.cn/models/${repo}/resolve/master/${file}` : `https://hf-mirror.com/${repo}/resolve/${commit}/${file}`],
    size, sha,
  });
  const PP6 = ['PaddlePaddle/PP-OCRv6_small_rec_onnx', 'b8f84f0b80c529de40b4fbb3544b84fa7233a513'];
  const PP5 = ['PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx', '5c6f574b8e2230adf4287b33e736d71b9fabd28e'];
  const PPA = ['PaddlePaddle/arabic_PP-OCRv5_mobile_rec_onnx', '14aaedcd75825982689ecf5cd64ab33ee083215a'];
  const letters = hub(...PP6, 'inference.yml', 150579, 'qweGcbtJ8GIo6tzNNPG7UB4Vf3oEcJX/uUO6gVEsd9E=');
  MP.ENGINES = {
    /** Runs the networks below. */
    runtime: [
      npm('onnxruntime-web@1.23.2/dist/ort.wasm.min.js', 49926, 'xryfjh0OzDmDpXkQ5qMLIjClErzS4CB81kMGRZw957Q='),
      npm('onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.mjs', 20321, 'kKVX0VwCusRQTZW2f0MdhZRjXtKgpip/LNg9CQ/5HT4='),
      npm('onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.wasm', 11905541, 'ReruJ3Ya2IN0Ko1Lj84VONYM5DtRrfFyb6/MxZuMGhU='),
    ],
    /** Finds lines of lettering in any script. */
    finder: hub('PaddlePaddle/PP-OCRv6_tiny_det_onnx', '2ba1506c0380b8f0b03dd142459aac66d4421f6c', 'inference.onnx', 1780590, 'GTuregT8ppmmyC5qu1uBvbKBd/Cr1AYlUrBJCNr7Gfg='),
    /** Read one line: [network, its alphabet]. `manga` is Japanese only; `wide` reads Japanese, Chinese and English. */
    readers: {
      manga: [hub('fumetodev/PP-OCRv6_small_rec_manga_ONNX', '1ef01f78c59f6f66389c9722fd2d0ab761680ea9', 'ppocr-rec-v6-small-manga.onnx', 21143614, 'xcxQOKmMPfPi033lcW9gPisLzTU2x0B4/dkYdqSKJe8='), letters],
      wide: [hub(...PP6, 'inference.onnx', 21159378, 'VDX9dHyeDv4VqW0LN41b0VfpSS7Y/YDt8I8w0C+iRjQ='), letters],
      korean: [hub(...PP5, 'inference.onnx', 13418787, 'kvC3eF5k/JCQEGokHPTB65dHKCRVgnJ1G4iipEdtOgg='), hub(...PP5, 'inference.yml', 96039, '91f6HEDpntzyfpzOh5uT6ypR+kb17zkJVom4w33XWZg=')],
      arabic: [hub(...PPA, 'inference.onnx', 7998947, 'eZET6/Jn++dC3rmes26NQsndxSkc6s+SrdQbTVKlkRA='), hub(...PPA, 'inference.yml', 6165, 'ITaEGebAFsMdtV0xbVnhHBKOGRPm5v4QKHCEcQBD06Y=')],
    },
    /** Translates in browsers without a translator of their own. Its language models are listed in js/pairs.js. */
    bergamot: [
      npm('@browsermt/bergamot-translator@0.4.9/worker/bergamot-translator-worker.js', 80474, 'dIskGEGKL/xucHIa6xAJjY5vtYnqFWuR9K6Lw0kNj3o='),
      npm('@browsermt/bergamot-translator@0.4.9/worker/bergamot-translator-worker.wasm', 5174294, 'laK1jdZ3O/Gz80XXH5FJkoufdfTsnJBkwLPkLCmGcbI='),
    ],
  };
})((window.MP = window.MP || {}));

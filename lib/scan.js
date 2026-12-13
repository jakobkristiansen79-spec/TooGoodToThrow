// Client-side barcode reading with ZXing (WASM). Much stronger than html5-qrcode on EAN-13 wine bottles.
let readerP;
const FORMATS = ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'Code128', 'Code39', 'ITF'];
export async function loadReader() {
  if (!readerP) readerP = import('zxing-wasm/reader').then((m) => {
    m.setZXingModuleOverrides({ locateFile: (p, prefix) => (p.endsWith('.wasm') ? '/zxing_reader.wasm' : prefix + p) });
    return m;
  });
  return readerP;
}
export async function decode(imageData) {
  const { readBarcodes } = await loadReader();
  const r = await readBarcodes(imageData, { formats: FORMATS, tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 1 });
  const hit = r.find((x) => x.isValid && x.text);
  return hit ? hit.text : null;
}
export async function decodeFile(file) {
  const bmp = await createImageBitmap(file);
  // try the full image, then smaller versions (huge phone photos can defeat the decoder)
  for (const maxW of [bmp.width, 1600, 1000]) {
    const sc = Math.min(1, maxW / bmp.width);
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const code = await decode(c.getContext('2d').getImageData(0, 0, c.width, c.height));
    if (code) return code;
  }
  return null;
}
export async function startCamera(video, onCode, onError) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  const track = stream.getVideoTracks()[0];
  try { await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch {}
  video.srcObject = stream; video.setAttribute('playsinline', 'true'); video.muted = true; await video.play();
  const c = document.createElement('canvas'); const ctx = c.getContext('2d', { willReadFrequently: true });
  let stopped = false, busy = false;
  const timer = setInterval(async () => {
    if (stopped || busy || !video.videoWidth) return;
    busy = true;
    try {
      const sc = Math.min(1, 1280 / video.videoWidth);
      c.width = Math.round(video.videoWidth * sc); c.height = Math.round(video.videoHeight * sc);
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const code = await decode(ctx.getImageData(0, 0, c.width, c.height));
      if (code && !stopped) { stop(); onCode(code); }
    } catch (e) { onError?.(e); } finally { busy = false; }
  }, 150);
  function stop() { stopped = true; clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; }
  return stop;
}

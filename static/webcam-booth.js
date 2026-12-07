(function () {
  var FILTERS = [
    { name: "alan",   label: "Alan" },
    { name: "alston", label: "Alston" },
    { name: "cindy",  label: "Cindy" },
    { name: "hank",   label: "Hank" },
    { name: "jason",  label: "Jason" },
    { name: "jenny",  label: "Jenny" },
    { name: "joy",    label: "Joy" },
    { name: "june",   label: "Chun" },
    { name: "leo",    label: "Leo" },
    { name: "luna",   label: "Luna" },
    { name: "mella",  label: "Mella" },
    { name: "miklos", label: "Miklos" },
    { name: "ryan",   label: "Ryan" },
    { name: "simon",  label: "Simon" },
    { name: "vane",   label: "Vane" },
    { name: "will",   label: "Will" },
    { name: "willy",  label: "Willy" }
  ];

  var FRAME_BASE = "https://static.igem.wiki/teams/6379/wiki/photobooth/";

  var FRAME_RECT = { x: 0.02, y: 0.06, width: 0.46, height: 0.94 };

  function standing(x) {
    return { x: x, y: FRAME_RECT.y, width: FRAME_RECT.width, height: FRAME_RECT.height };
  }
  var RIGHT = 1 - FRAME_RECT.width - FRAME_RECT.x;
  var CENTRE = (1 - FRAME_RECT.width) / 2;

  var FRAME_RECT_BY_NAME = {
    alston: standing(RIGHT),
    jason:  standing(RIGHT),
    leo:    standing(RIGHT),
    mella:  standing(RIGHT),
    miklos: standing(RIGHT),
    simon:  standing(RIGHT),
    vane:   standing(RIGHT),
    ryan:   standing(CENTRE)
  };

  var stage, video, canvas, ctx, placeholder;
  var startBtn, shutterBtn, flipBtn, closeBtn, filterBtns;
  var ownBtn, ownInput;
  var zoomWrap, zoomRange, zoomValue;
  var review, reviewImg, reviewHint, retakeBtn, saveBtn, downloadBtn;
  var stream = null;
  var shotUrl = null;
  var shotFile = null;
  var activeFilter = 0;
  var frameImages = [];
  var rafId = null;

  /* A picture the visitor chose from their own device, standing in for one of
     us. It is read straight from the file, never uploaded, and the blob URL
     counts as same-origin, so the canvas stays clean and the shot still
     saves -- which is not true of an image fetched from another site. */
  var ownFrame = null;
  var ownUrl = null;

  function loadFrameImages() {
    FILTERS.forEach(function (f, i) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = FRAME_BASE + f.name + '.avif';
      frameImages[i] = img;
    });
  }

  function resizeCanvas() {
    var dpr = window.devicePixelRatio || 1;
    canvas.width = stage.clientWidth * dpr;
    canvas.height = stage.clientHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getFrameRect(index) {
    var f = FILTERS[index];
    return (f && FRAME_RECT_BY_NAME[f.name]) || FRAME_RECT;
  }

  function drawFrame(context, index, width, height) {
    var frame = ownFrame || frameImages[index];
    if (!frame || !frame.complete || !frame.naturalWidth) return;

    /* A chosen picture has no place of its own on the stage, so it takes the
       default one. Whatever its proportions, the fit below keeps it whole. */
    var rect = ownFrame ? FRAME_RECT : getFrameRect(index);
    var boxX = rect.x * width;
    var boxY = rect.y * height;
    var boxW = rect.width * width;
    var boxH = rect.height * height;

    var scale = Math.min(boxW / frame.naturalWidth, boxH / frame.naturalHeight);
    var drawW = frame.naturalWidth * scale;
    var drawH = frame.naturalHeight * scale;

    context.drawImage(
      frame,
      boxX + (boxW - drawW) / 2,
      boxY + (boxH - drawH),
      drawW,
      drawH
    );
  }

  var CAPTION = 'NCKU-Tainan 2026・Capture';

  function drawCaption(context, width, height) {
    var size = Math.max(10, Math.round(height * 0.032));
    context.save();
    context.font = '600 ' + size + 'px "Changa", sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.fillStyle = '#ffffff';
    context.shadowColor = 'rgba(0, 0, 0, 0.55)';
    context.shadowBlur = size * 0.35;
    context.fillText(CAPTION, width / 2, height * 0.03);
    context.restore();
  }

  function drawLoop() {
    if (!stream) return;
    var w = stage.clientWidth;
    var h = stage.clientHeight;
    ctx.clearRect(0, 0, w, h);
    drawFrame(ctx, activeFilter, w, h);
    drawCaption(ctx, w, h);
    rafId = requestAnimationFrame(drawLoop);
  }

  function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('browser does not support camera');
      return;
    }

    /* 1280x960 is the browser default (640x480) at twice the size and the
       same shape, so the framing should stay as it was, and a 2x zoom is
       about as sharp as the old 1x. "ideal" asks; it does not insist. */
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    })
      .then(function (s) {
        stream = s;
        video.srcObject = stream;
        placeholder.style.display = 'none';
        video.style.display = 'block';
        shutterBtn.disabled = false;
        startBtn.textContent = 'Stop Camera';
        video.classList.toggle('is-rear', facing === 'environment');
        if (zoomWrap) zoomWrap.hidden = false;
        showFlipIfTwoCameras();
        resizeCanvas();
        if (rafId) cancelAnimationFrame(rafId);
        drawLoop();
      })
      .catch(function (err) {
        alert('camera error' + err.message);
      });
  }

  function stopCamera() {
    hideReview();
    if (rafId) cancelAnimationFrame(rafId);
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    video.style.display = 'none';
    placeholder.style.display = 'flex';
    shutterBtn.disabled = true;
    startBtn.textContent = 'Start Camera';
    if (flipBtn) flipBtn.hidden = true;
    setZoom(1);
    if (zoomWrap) zoomWrap.hidden = true;
  }

  /* Front and back camera. The button only appears on a touch-first device
     with more than one camera -- phones and tablets. Counting cameras alone
     is not enough: a laptop often reports a second one (a phone used as a
     webcam, or a video-call app's virtual camera). */
  var facing = 'user';
  var touchFirst = false;
  try { touchFirst = window.matchMedia('(pointer: coarse)').matches; } catch (e) {}

  function showFlipIfTwoCameras() {
    if (!flipBtn || !touchFirst || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (list) {
      var cams = list.filter(function (d) { return d.kind === 'videoinput'; });
      flipBtn.hidden = cams.length < 2 || !stream;
    }).catch(function () {});
  }

  function flipCamera() {
    if (!stream) return;
    hideReview();
    stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    facing = facing === 'user' ? 'environment' : 'user';
    setZoom(1);
    startCamera();
  }

  function toggleCamera() {
    if (stream) {
      stopCamera();
    } else {
      startCamera();
    }
  }

  /* Digital zoom, 1x to 2x: the middle of the camera picture, scaled up. The
     preview (through --webcam-zoom in the CSS) and capturePhoto use the same
     factor, so the photo shows exactly what was on screen. Whoever stands
     beside you and the caption are drawn on top and keep their size. */
  var ZOOM_MAX = 2;
  var zoom = 1;

  function setZoom(value) {
    zoom = Math.min(ZOOM_MAX, Math.max(1, value || 1));
    video.style.setProperty('--webcam-zoom', String(zoom));
    if (zoomRange) zoomRange.value = zoom;
    if (zoomValue) zoomValue.textContent = zoom.toFixed(1) + '×';
  }

  function selectFilter(index) {
    clearOwnFrame();
    activeFilter = index;
    filterBtns.forEach(function (btn, i) {
      btn.classList.toggle('active', i === index);
    });
  }

  function clearOwnFrame() {
    if (ownUrl) {
      URL.revokeObjectURL(ownUrl);
      ownUrl = null;
    }
    ownFrame = null;
    if (ownBtn) ownBtn.classList.remove('active');
  }

  function useOwnImage(file) {
    if (!file) return;
    if (file.type.indexOf('image/') !== 0) {
      alert('Please choose an image file.');
      return;
    }

    var url = URL.createObjectURL(file);
    var img = new Image();

    /* Swap it in only once it has decoded, so a file that turns out not to be
       readable leaves whoever is on stage where they are. */
    img.onload = function () {
      clearOwnFrame();
      ownUrl = url;
      ownFrame = img;
      filterBtns.forEach(function (btn) { btn.classList.remove('active'); });
      if (ownBtn) ownBtn.classList.add('active');
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      alert('That file could not be read as an image.');
    };
    img.src = url;
  }

  function flashEffect() {
    stage.classList.add('webcam-flash');
    setTimeout(function () {
      stage.classList.remove('webcam-flash');
    }, 200);
  }

  function capturePhoto() {
    if (!stream) return;

    var shot = document.createElement('canvas');
    shot.width = canvas.width;
    shot.height = canvas.height;
    var shotCtx = shot.getContext('2d');

    var vw = video.videoWidth || shot.width;
    var vh = video.videoHeight || shot.height;
    /* "* zoom" crops the same middle part the preview shows. */
    var cover = Math.max(shot.width / vw, shot.height / vh) * zoom;
    var drawW = vw * cover;
    var drawH = vh * cover;

    shotCtx.save();
    if (facing === 'user') {
      shotCtx.translate(shot.width, 0);
      shotCtx.scale(-1, 1);
    }
    shotCtx.drawImage(video, (shot.width - drawW) / 2, (shot.height - drawH) / 2, drawW, drawH);
    shotCtx.restore();

    drawFrame(shotCtx, activeFilter, shot.width, shot.height);
    drawCaption(shotCtx, shot.width, shot.height);

    flashEffect();

    try {
      shot.toBlob(function (blob) {
        if (!blob) {
          alert('fail to save photo');
          return;
        }
        showReview(blob);
      }, 'image/png');
    } catch (err) {
      alert('fail to save photo ' + err.message);
    }
  }

  function photoName() {
    var d = new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return 'ncku-tainan-photobooth-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.png';
  }

  function showReview(blob) {
    if (shotUrl) URL.revokeObjectURL(shotUrl);
    shotUrl = URL.createObjectURL(blob);
    shotFile = new File([blob], photoName(), { type: 'image/png' });
    reviewImg.src = shotUrl;

    var touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    var canShare = !!(navigator.canShare && navigator.canShare({ files: [shotFile] }));
    saveBtn.hidden = !(touch && canShare);
    reviewHint.hidden = !(touch && !canShare);

    review.hidden = false;
    shutterBtn.disabled = true;
  }

  function hideReview() {
    if (!review) return;
    review.hidden = true;
    shutterBtn.disabled = !stream;
  }

  function downloadPhoto() {
    if (!shotUrl) return;
    var link = document.createElement('a');
    link.download = shotFile.name;
    link.href = shotUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function savePhoto() {
    if (!shotFile) return;
    navigator.share({ files: [shotFile] }).catch(function (err) {
      if (err.name !== 'AbortError') downloadPhoto();
    });
  }

  function init() {
    stage = document.querySelector('.webcam-stage');
    if (!stage) return;

    video = stage.querySelector('.webcam-video');
    canvas = stage.querySelector('.webcam-overlay-canvas');
    placeholder = stage.querySelector('.webcam-placeholder');
    startBtn = document.querySelector('.webcam-start');
    shutterBtn = document.querySelector('.webcam-shutter');
    flipBtn = document.querySelector('.webcam-flip');
    closeBtn = document.querySelector('.webcam-booth-close');
    ownBtn = document.querySelector('.webcam-own');
    ownInput = document.querySelector('.webcam-own-input');
    zoomWrap = stage.querySelector('.webcam-zoom');
    zoomRange = stage.querySelector('.webcam-zoom-range');
    zoomValue = stage.querySelector('.webcam-zoom-value');
    filterBtns = Array.prototype.slice.call(
      document.querySelectorAll('.webcam-filter-btn:not(.webcam-own)')
    );
    review = stage.querySelector('.webcam-review');
    reviewImg = review.querySelector('.webcam-review-img');
    reviewHint = review.querySelector('.webcam-review-hint');
    retakeBtn = review.querySelector('.webcam-retake');
    saveBtn = review.querySelector('.webcam-save');
    downloadBtn = review.querySelector('.webcam-download');

    ctx = canvas.getContext('2d');
    loadFrameImages();

    startBtn.addEventListener('click', toggleCamera);
    shutterBtn.addEventListener('click', capturePhoto);
    if (flipBtn) flipBtn.addEventListener('click', flipCamera);
    retakeBtn.addEventListener('click', hideReview);
    saveBtn.addEventListener('click', savePhoto);
    downloadBtn.addEventListener('click', downloadPhoto);
    window.addEventListener('resize', resizeCanvas);

    filterBtns.forEach(function (btn, i) {
      btn.addEventListener('click', function () { selectFilter(i); });
    });

    if (ownBtn && ownInput) {
      ownBtn.addEventListener('click', function () { ownInput.click(); });
      ownInput.addEventListener('change', function () {
        useOwnImage(ownInput.files && ownInput.files[0]);
        /* Cleared so that choosing the same file twice still fires change. */
        ownInput.value = '';
      });
    }

    if (zoomRange) {
      zoomRange.addEventListener('input', function () {
        setZoom(parseFloat(zoomRange.value));
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', stopCamera);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

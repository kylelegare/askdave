// Draws the certificate in the browser. Nothing typed here leaves the page.
{
  const $ = (id) => document.getElementById(id);
  const canvas = $('cert'), form = $('cert-form'), nameBox = $('cert-name'), forBox = $('cert-for'), error = $('cert-error');
  const c = canvas.getContext('2d');
  const INK = '#1B1D22';
  const portrait = new Image();

  // A short filter for the obvious. It matches whole words, so Scunthorpe and Dick van Dyke's dictionary are fine.
  const BLOCKED = /^(?:(?:mother)?fuck\w*|shit\w*|bullshit|cunts?|bitch\w*|bastards?|assholes?|arseholes?|dickheads?|cocks?|pricks?|pussy|wank\w*|twats?|sluts?|whores?|slags?|rap(?:e|es|ed|ist|ists)|nazis?|hitler|nigg\w*|fag|fags|faggots?|retard\w*|trann(?:y|ies)|kikes?|spics?|chinks?|pakis?|porn\w*|penis|vagina|paedo\w*|pedo\w*)$/;
  const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
  const allowed = (text) => {
    const flat = text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[013457@$!]/g, (x) => SWAPS[x]);
    const words = flat.split(/[^a-z]+/).filter(Boolean);
    // Also join runs of single letters, to catch "s h i t" and "s.h.i.t".
    const spelled = flat.match(/\b[a-z](?:[^a-z]+[a-z]\b)+/g)?.map((s) => s.replace(/[^a-z]/g, '')) ?? [];
    return ![...words, ...spelled].some((w) => BLOCKED.test(w));
  };

  const sign = (size) => `800 ${size}px Archivo, "Arial Narrow", Arial, sans-serif`;
  const memo = (size) => `400 ${size}px "Courier Prime", "Courier New", monospace`;

  // Breaks text into at most two lines, shrinking until it fits. Very long words just shrink.
  const fit = (text, font, size, width) => {
    for (; ; size -= 2) {
      c.font = font(size);
      const lines = [''];
      for (const word of text.split(' ')) {
        const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
        if (lines.at(-1) && c.measureText(next).width > width) lines.push(word);
        else lines[lines.length - 1] = next;
      }
      if (size <= 14 || (lines.length <= 2 && lines.every((l) => c.measureText(l).width <= width))) return { lines, size };
    }
  };

  const draw = (name, reason) => {
    c.fillStyle = '#FCFCFA'; c.fillRect(0, 0, 1200, 630);
    c.strokeStyle = INK;
    c.lineWidth = 10; c.strokeRect(24, 24, 1152, 582);
    c.lineWidth = 2; c.strokeRect(40, 40, 1120, 550);

    c.fillStyle = INK; c.fillRect(76, 92, 340, 410);
    if (portrait.complete && portrait.naturalWidth) c.drawImage(portrait, 0, 20, 400, 440, 90, 106, 312, 382);
    c.textAlign = 'center';
    c.fillStyle = '#FFE45C'; c.fillRect(126, 482, 240, 62);
    c.fillStyle = INK; c.fontStretch = 'condensed';
    c.font = sign(34); c.fillText('The Dave', 246, 525);

    c.textAlign = 'left';
    const x = 468, w = 650;
    c.font = sign(62); c.fillText('Employee of the Month', x, 146, w);
    c.fillRect(x, 170, w, 4);
    c.font = memo(28); c.fillText('This certifies that', x, 224);

    const who = fit(name, sign, 92, w);
    c.fillStyle = '#1F3FBF';
    let y = 224 + who.size * 0.98;
    for (const line of who.lines) { c.fillText(line, x, y); y += who.size * 0.95; }
    y -= who.size * 0.95;

    c.fillStyle = INK; c.font = memo(28);
    c.fillText('is this month’s Dave, for services to', x, y + 52, w);
    const what = fit(reason, sign, 44, w);
    y += 52 + what.size * 1.25;
    for (const line of what.lines) { c.fillText(line, x, y); y += what.size * 1.1; }

    c.font = memo(22);
    c.fillText(new Date().toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }), x, 562);
    c.textAlign = 'right';
    c.fillText(canvas.dataset.site, x + w, 562);
    canvas.setAttribute('aria-label', `Certificate: This certifies that ${name} is this month’s Dave, for services to ${reason}.`);
  };

  const update = () => {
    const name = nameBox.value.trim().replace(/\s+/g, ' ') || 'Dave';
    const reason = forBox.value.trim().replace(/\s+/g, ' ').replace(/\.$/, '') || 'knowing things';
    const ok = allowed(name) && allowed(reason);
    error.textContent = ok ? '' : 'That won’t go on a certificate. Try different words.';
    if (ok) draw(name, reason);
    return ok && name;
  };

  const save = (blob, filename) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  form.addEventListener('input', update);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = update();
    if (name) canvas.toBlob((blob) => save(blob, `${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'dave'}-is-the-dave.png`));
  });
  form.hidden = canvas.hidden = false;
  portrait.onload = update;
  portrait.src = document.querySelector('.frame img').src;
  update();
  // Canvas doesn't wait for web fonts, so draw again when they arrive.
  Promise.all([document.fonts.load(sign(40)), document.fonts.load(memo(28))]).then(update);
}

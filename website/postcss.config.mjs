// Fontsource 6 shares glyphs between subsets. Each script sample must select
// one embedded file and its matching local fallback, even after CSS minification.
const families = new Set(['Inter Variable', 'JetBrains Mono Variable']);
const hex = point => point.toString(16).toUpperCase();

function separateRanges(faces) {
  const owner = new Map();
  for (const face of faces) {
    for (const token of face.range.value.split(',')) {
      const match = /^U\+([\dA-F?]+)(?:-([\dA-F]+))?$/i.exec(token.trim());
      if (!match) throw new Error(`Invalid Fontsource range ${token}`);
      const low = parseInt(match[1].replaceAll('?', '0'), 16);
      const high = parseInt(match[2] ?? match[1].replaceAll('?', 'F'), 16);
      for (let point = low; point <= high; point++) {
        // Keep precomposed Vietnamese letters on their dedicated face. For
        // shared marks, spaces and other glyphs, preserve CSS's last-rule priority.
        if (point >= 0x1ea0 && point <= 0x1ef9 && owner.get(point)?.vietnamese) continue;
        owner.set(point, face);
      }
    }
  }

  for (const point of [...owner.keys()].sort((a, b) => a - b)) {
    const { spans } = owner.get(point);
    const last = spans.at(-1);
    if (last && last[1] + 1 === point) last[1] = point;
    else spans.push([point, point]);
  }
}

export default {
  plugins: [{
    postcssPlugin: 'kysera-stable-fonts',
    Once(root) {
      const groups = new Map();
      root.walkAtRules('font-face', face => {
        const declaration = prop => face.nodes.find(node => node.prop === prop);
        const family = declaration('font-family')?.value.replace(/["']/g, '');
        if (!families.has(family)) return;
        const source = declaration('src').value;
        // Leave uncommon symbols to the platform. A single arrow would
        // otherwise download the 106 kB supplement on every first visit.
        if (source.includes('-extra-wght-normal.woff2')) {
          face.remove();
          return;
        }
        const key = [family, declaration('font-style')?.value, declaration('font-weight')?.value].join(':');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({
          face, family, source, range: declaration('unicode-range'), spans: [],
          vietnamese: source.includes('-vietnamese-wght-normal.woff2'),
        });
      });

      for (const faces of groups.values()) {
        separateRanges(faces);
        for (const { face, family, source, range, spans } of faces) {
          if (!spans.length) {
            face.remove();
            continue;
          }
          range.value = spans.map(([low, high]) => low === high
            ? `U+${hex(low)}` : `U+${hex(low)}-${hex(high)}`).join(',');
          if (/-(latin(-ext)?|cyrillic|vietnamese)-wght-normal\.woff2/.test(source)) {
            const inline = face.cloneBefore();
            inline.walkDecls('src', src => { src.value = src.value.replace('.woff2', '.woff2?inline'); });
            inline.walkDecls('font-display', display => { display.value = 'fallback'; });
          }
          face.walkDecls('font-family', name => { name.value = '"' + family + ' Local"'; });
          face.walkDecls('font-display', display => { display.value = 'optional'; });
        }
      }
    },
  }],
};

// Fontsource supplies the exact ranges and weights. Ship the scripts used by
// the translations with the render-blocking, cacheable CSS. Separate, optional
// local files support hosts that disallow data: fonts via CSP.
const families = new Set(['Inter Variable', 'JetBrains Mono Variable']);

export default {
  plugins: [{
    postcssPlugin: 'kysera-stable-fonts',
    Once(root) {
      root.walkAtRules('font-face', face => {
        const family = face.nodes.find(node => node.prop === 'font-family')?.value.replace(/["']/g, '');
        if (!families.has(family)) return;
        const source = face.nodes.find(node => node.prop === 'src');
        // Leave uncommon symbols to the platform. A single arrow would
        // otherwise download the 106 kB supplement on every first visit.
        if (source.value.includes('-extra-wght-normal.woff2')) {
          face.remove();
          return;
        }
        // Space and NBSP are already part of both Latin ranges.
        face.walkDecls('unicode-range', range => {
          range.value = range.value.split(',').filter(token => !/^U\+(20|A0)$/i.test(token.trim())).join(',');
        });
        if (/-(latin(-ext)?|cyrillic|vietnamese)-wght-normal\.woff2/.test(source.value)) {
          const inline = face.cloneBefore();
          inline.walkDecls('src', src => { src.value = src.value.replace('.woff2', '.woff2?inline'); });
          inline.walkDecls('font-display', display => { display.value = 'fallback'; });
        }
        face.walkDecls('font-family', name => { name.value = '"' + family + ' Local"'; });
        face.walkDecls('font-display', display => { display.value = 'optional'; });
      });
    },
  }],
};

// Keep Fontsource's glyph coverage, variable weights and content-hashed
// assets. A face that misses first paint can be used on the next page,
// without replacing visible text on this one.
const families = new Set(['Inter Variable', 'JetBrains Mono Variable']);

export default {
  plugins: [{
    postcssPlugin: 'kysera-stable-fonts',
    Once(root) {
      root.walkAtRules('font-face', face => {
        const family = face.nodes.find(node => node.prop === 'font-family');
        if (!family || !families.has(family.value.replace(/["']/g, ''))) return;
        face.walkDecls('font-display', display => { display.value = 'optional'; });
        // Both Latin faces cover space and NBSP in larger ranges.
        // Repeated singletons otherwise make Chromium try unrelated writing
        // systems for every space when the Latin face misses first paint.
        face.walkDecls('unicode-range', range => {
          range.value = range.value.split(',').filter(token => !/^U\+(20|A0)$/i.test(token.trim())).join(',');
        });
      });
    },
  }],
};

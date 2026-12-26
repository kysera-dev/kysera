import assert from 'node:assert/strict';
import test from 'node:test';
import { alternateRoutes, translationGate } from '../src/site/translations.ts';
import { SUPPORTED_LOCALES } from '../src/site/i18n.ts';

function corpus(path = '/docs/example') {
  return SUPPORTED_LOCALES.map((locale) => {
    const prefix = locale === 'en' ? '' : '/' + locale;
    return {
      locale,
      id: locale === 'en' ? 'example' : `${locale}/example`,
      path: locale === 'en' ? 'docs/example.md' : `docs/${locale}/example.md`,
      routePath: prefix + path,
      hash: '1234567890abcdef',
      frontmatter: {
        description: 'Example ' + locale,
        ...(prefix && { canonicalId: 'example', canonicalSha256: '1234567890abcdef' }),
      },
    };
  });
}

test('all alternate routes belong to the current corpus', () => {
  for (const path of ['/docs/example', '/search', '/404.html']) {
    const documents = corpus(path);
    assert.deepEqual(translationGate.run({ documents }).diagnostics, []);
    for (const doc of documents) {
      const routes = alternateRoutes(doc, documents);
      assert.equal(routes.en, path);
      assert.equal(routes.ja, '/ja' + path);
      assert.equal(routes['pt-br'], '/pt-br' + path);
      assert.equal(routes['zh-tw'], '/zh-tw' + path);
    }
  }
});

for (const [issue, mutate] of Object.entries({
  'missing description': (docs) => { delete docs[2].frontmatter.description; },
  'copied description': (docs) => { docs[3].frontmatter.description = docs[0].frontmatter.description; },
  'absent translation': (docs) => { docs.pop(); },
  'unknown language': (docs) => { docs[2].locale = 'xx'; },
  'incorrect route': (docs) => { docs[3].routePath = '/es/other'; },
  'unknown source': (docs) => { docs[4].frontmatter.canonicalId = 'other'; },
  'stale source': (docs) => { docs[0].hash = 'abcdef1234567890'; },
  'omitted source hash': (docs) => { delete docs[1].frontmatter.canonicalSha256; },
})) {
  test('rejects ' + issue, () => {
    const documents = corpus();
    mutate(documents);
    const result = translationGate.run({ documents });
    assert.equal(result.passed, false);
    assert.ok(result.diagnostics.some((d) => d.code === 'KYSERA_TRANSLATION' && d.severity === 'error'));
  });
}

test('matching source hashes and localized titles cannot disguise copied article text', () => {
  const documents = corpus();
  const article = (value) => ({
    type: 'root',
    children: [
      { type: 'heading', children: [{ type: 'text', value: 'Title' }] },
      {
        type: 'paragraph',
        children: [
          { type: 'text', value },
          { type: 'link', url: '/docs/guide', children: [{ type: 'text', value: 'API' }] },
        ],
      },
      { type: 'codeBlock', value: 'const x = await createExecutor(db, [softDeletePlugin()])' },
    ],
  });
  const original = 'This article introduces the tools for building a type-safe application with Kysera and Kysely.';
  documents[0].ast = article(original);
  documents[1].ast = article(original.replace('introduces', '\nintroduces'));
  documents[1].ast.children[0].children[0].value = 'Заголовок';
  documents[1].ast.children[1].children[1].url = '/ru/docs/guide';
  assert.match(translationGate.run({ documents }).diagnostics[0].message, /identical/);
  documents[1].ast = article('В этой статье представлены инструменты для создания типобезопасного приложения с Kysera и Kysely.');
  assert.equal(translationGate.run({ documents }).passed, true);
  documents[0].ast = documents[1].ast = article('Kysera');
  assert.equal(translationGate.run({ documents }).passed, true);
});

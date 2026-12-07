import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { messages } from '../src/i18n/messages.ts';

test('About explains the real workflow, category contribution, data limits and licenses in PT/EN', () => {
  const cases = {
    'en-US': {
      aboutPurposeText: [/drivers/, /teams/, /seasons/, /charts/, /tables/, /filters/, /cumulative/, /CSV/, /SVG/, /PNG/],
      aboutStartText: [/Formula 1/, /Data/, /import a season/, /network/, /Events/, /Analyses/, /ready-made analysis/],
      aboutDataText: [/stored locally/, /network access/, /remote season catalog/, /gaps/, /not official classifications/],
      aboutContributeText: [/not installed automatically/, /independent SQLite storage/, /Sandbox data provider/, /app\/src\/categories/, /GitHub/],
      aboutLicensesText: [/PolyForm Noncommercial/, /COMMERCIAL\.md/, /Apache-2\.0/, /CC BY-NC-SA 4\.0/, /non-commercial/, /attribution/, /source terms/],
    },
    'pt-BR': {
      aboutPurposeText: [/pilotos/, /equipes/, /temporadas/, /gráficos/, /tabelas/, /filtros/, /acumulados/, /CSV/, /SVG/, /PNG/],
      aboutStartText: [/Fórmula 1/, /Dados/, /importe uma temporada/, /rede/, /Eventos/, /Análises/, /análise pronta/],
      aboutDataText: [/armazenados localmente/, /rede/, /catálogo remoto/, /lacunas/, /não classificações oficiais/],
      aboutContributeText: [/não são instaladas automaticamente/, /SQLite independentes/, /provider de dados/, /app\/src\/categories/, /GitHub/],
      aboutLicensesText: [/PolyForm Noncommercial/, /COMMERCIAL\.md/, /Apache-2\.0/, /CC BY-NC-SA 4\.0/, /sem fins comerciais/, /créditos/, /termos da fonte/],
    },
  };
  for (const [locale, sections] of Object.entries(cases)) {
    const copy = messages[locale];
    for (const [key, patterns] of Object.entries(sections)) {
      assert.ok(copy[key], `${locale} missing ${key}`);
      for (const pattern of patterns) assert.match(copy[key], pattern, `${locale} ${key} should mention ${pattern}`);
      const sentenceEndings = copy[key].match(/[.!?](?=\s+[A-ZÀ-Þ]|$)/g) ?? [];
      assert.ok(sentenceEndings.length <= 2, `${locale} ${key} should stay concise`);
    }
  }
});

test('F1 sections share one canvas; tabs are Home, Analyses, Events and Data', async () => {
  const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  const f1Screen = await readFile(new URL('../src/categories/f1/index.tsx', import.meta.url), 'utf8');
  const dataView = await readFile(new URL('../src/categories/f1/data-view.tsx', import.meta.url), 'utf8');
  assert.match(css, /\.content:has\(\.f1-screen\)\s*\{\s*width:calc\(100% - 64px\);\s*max-width:1800px;/);
  assert.match(css, /\.f1-screen \.f1-tab-scroll/);
  assert.match(css, /\.f1-screen \.f1-nav button/);
  assert.match(f1Screen, /<h1>\{t\('f1Heading'\)\}<\/h1>/);
  assert.match(f1Screen, /f1Sections: F1Section\[\] = \['home', 'analysis', 'events', 'data'\]/);
  assert.match(f1Screen, /hidden=\{section !== 'analysis'\}/, 'the analysis stays mounted while visiting other sections');
  assert.match(dataView, /snapshotError\?\.operation === 'delete'.*role="alert"/);
  assert.match(dataView, /className="snapshot-inline-error"[^>]*role="alert"/);
  for (const locale of ['en-US', 'pt-BR']) for (const key of ['f1Home', 'f1Analysis', 'f1Events', 'f1Data']) assert.ok(messages[locale][key], `${locale} ${key}`);
});

test('snapshot operation errors have localized inline copy in both supported languages', () => {
  for (const locale of ['en-US', 'pt-BR']) {
    const copy = messages[locale];
    for (const key of ['activeCannotDelete', 'pinnedCannotDelete', 'deleteCheckFailed', 'snapshotNameConflict', 'snapshotNameInvalid', 'snapshotNotFound']) {
      assert.ok(copy[key], `${locale} missing ${key}`);
    }
  }
});

test('short desktop windows use a conditional centered category title without cropping the workspace', async () => {
  const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  const shell = await readFile(new URL('../src/main.tsx', import.meta.url), 'utf8');
  assert.match(shell, /active \? ' app-shell--category'/);
  assert.match(shell, /active && <span className="masthead-category" aria-hidden="true">\{t\(active\.name\)\}/);
  assert.match(css, /\.masthead-category\s*\{\s*display:none;/);
  assert.match(shell, /active && compactLayout \? ' app-shell--compact'/);
  assert.match(css, /@media \(min-width:900px\)/);
  assert.doesNotMatch(css, /max-height:850px/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) auto minmax\(0,1fr\)/);
  assert.match(css, /\.app-shell--compact \.f1-screen>h1\s*\{[^}]*clip-path:inset\(50%\)/);
  assert.match(css, /\.f1-sandbox \.rds-sb-chart-surface\s*\{\s*height:clamp\(260px,calc\(100dvh - 380px\),560px\)/);
  assert.doesNotMatch(css, /\.f1-sandbox[^}]*overflow:hidden/);
});

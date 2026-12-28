'use strict';
// One-shot CLI scan: `npm run scan` prints the digest Markdown.
const scout = require('./scout');

(async () => {
  try {
    const digest = await scout.scan({ publish: process.env.SCOUT_PUBLISH !== '0' });
    console.log(scout.digestToMarkdown(digest));
    if (digest.errors && digest.errors.length) {
      console.error('Warnings:', JSON.stringify(digest.errors));
    }
    if (digest.publishedIssueUrl) console.error('Published issue:', digest.publishedIssueUrl);
  } catch (e) {
    console.error('Sleigh Scout scan failed:', e.message);
    process.exit(1);
  }
})();

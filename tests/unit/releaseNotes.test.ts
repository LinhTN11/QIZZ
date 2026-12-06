import {
  DEFAULT_UPDATE_HIGHLIGHTS,
  getDisplayReleaseNotes,
  isNewerVersion,
  parseReleaseNotes,
} from '../../src/utils/releaseNotes';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

function runTests() {
  console.log('Running releaseNotes unit tests...');

  // 1. Parses Vietnamese bullet list, skips headings & blank lines
  const raw = `
## 0.1.11

- Tính đầy đủ lượt làm bài cho các bộ đề trên mục Khám phá.
* Tính lượt làm bài cho từng người chơi khi kết thúc trận đấu PK.
• Tự động hiển thị thông báo ngay trong ứng dụng khi có bản mới.

1. Đồng bộ số lượt làm bài chính xác hơn.
`;
  const parsed = parseReleaseNotes(raw, '0.1.11');
  assert(parsed.length === 4, 'Parses 4 clean lines while skipping markdown headings and blank lines');
  assert(
    parsed[0] === 'Tính đầy đủ lượt làm bài cho các bộ đề trên mục Khám phá.',
    'Strips hyphen bullet prefix',
  );
  assert(
    parsed[1] === 'Tính lượt làm bài cho từng người chơi khi kết thúc trận đấu PK.',
    'Strips asterisk bullet prefix',
  );
  assert(
    parsed[2] === 'Tự động hiển thị thông báo ngay trong ứng dụng khi có bản mới.',
    'Strips dot bullet prefix',
  );
  assert(
    parsed[3] === 'Đồng bộ số lượt làm bài chính xác hơn.',
    'Strips numbered list prefix',
  );

  // 2. Rejects bare version placeholders and empty inputs
  assert(parseReleaseNotes('QIZZ 0.1.10', '0.1.10').length === 0, 'Rejects "QIZZ 0.1.10" placeholder');
  assert(parseReleaseNotes('v0.1.10', '0.1.10').length === 0, 'Rejects "v0.1.10" placeholder');
  assert(parseReleaseNotes('0.1.10', '0.1.10').length === 0, 'Rejects "0.1.10" placeholder');
  assert(parseReleaseNotes('   \n  ', '0.1.10').length === 0, 'Rejects whitespace-only notes');
  assert(parseReleaseNotes(undefined, '0.1.10').length === 0, 'Rejects undefined notes');

  // 3. Fallback highlights
  const fallback = getDisplayReleaseNotes('QIZZ 0.1.10', '0.1.10');
  assert(
    fallback.length === DEFAULT_UPDATE_HIGHLIGHTS.length &&
      fallback[0] === DEFAULT_UPDATE_HIGHLIGHTS[0],
    'Returns default user-friendly highlights when placeholder is given',
  );

  const realDisplay = getDisplayReleaseNotes('- Thêm tính năng mới.\n- Sửa lỗi PK.', '0.1.11');
  assert(realDisplay.length === 2 && realDisplay[0] === 'Thêm tính năng mới.', 'Returns parsed highlights');

  // 4. Semver comparison
  assert(isNewerVersion('0.1.14', '0.1.13') === true, '0.1.14 is newer than 0.1.13');
  assert(isNewerVersion('0.1.10', '0.1.9') === true, '0.1.10 is newer than 0.1.9');
  assert(isNewerVersion('v0.2.0', '0.1.99') === true, 'v0.2.0 is newer than 0.1.99');
  assert(isNewerVersion('0.1.13', '0.1.13') === false, '0.1.13 is not newer than 0.1.13');
  assert(isNewerVersion('0.1.12', '0.1.13') === false, '0.1.12 is not newer than 0.1.13');
  assert(isNewerVersion(undefined, '0.1.13') === false, 'undefined is not newer');

  console.log('All releaseNotes tests completed successfully!');
}

try {
  runTests();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

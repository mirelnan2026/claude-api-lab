import { describeError } from '../../lib.js';

// Run: npx tsx 4-tool-use/03-tool-functions/index.ts
// The first tool function of the reminder project, tested on its own. No API call yet:
// the schema that describes it to Claude comes in the next lesson.
//
// Call order:
//
//   getCurrentDatetime()               default format
//        │
//        ▼
//   getCurrentDatetime('%H:%M')        hour and minute only
//        │
//        ▼
//   getCurrentDatetime('')             throws: the error message is what Claude would see
//        │
//        ▼
//   describeError(error)               printed as the expected result

// Local time, like Python's datetime.now(). JavaScript has no strftime, so the six codes the
// lesson uses are replaced by hand. Months start at 0 in JavaScript, hence the + 1.
function getCurrentDatetime(dateFormat = '%Y-%m-%d %H:%M:%S'): string {
  // A clear message, because Claude reads tool errors and can retry with a corrected value.
  if (!dateFormat) throw new Error('date_format cannot be empty');

  const now = new Date();
  return dateFormat
    .replaceAll('%Y', String(now.getFullYear()))
    .replaceAll('%m', String(now.getMonth() + 1).padStart(2, '0'))
    .replaceAll('%d', String(now.getDate()).padStart(2, '0'))
    .replaceAll('%H', String(now.getHours()).padStart(2, '0'))
    .replaceAll('%M', String(now.getMinutes()).padStart(2, '0'))
    .replaceAll('%S', String(now.getSeconds()).padStart(2, '0'));
}

console.log(`default: ${getCurrentDatetime()}`);
console.log(`%H:%M:   ${getCurrentDatetime('%H:%M')}`);

try {
  getCurrentDatetime('');
} catch (error) {
  console.log(`empty:   ${describeError(error)}`);
}
